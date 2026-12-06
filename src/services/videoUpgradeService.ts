/**
 * videoUpgradeService.ts
 * Firestore side of switching a running voice call to video (rules in utils/videoUpgrade.ts, API.md 1.29).
 *
 *   calls/{callId}/videoUpgrade/current   { from, status, offer?, answer?, createdAt, expireAt }
 *
 * The document is created by whoever asks first. Creating it is the only step that can collide with the other person asking
 * at the same moment, and Firestore settles that: the second write finds the document already there and is refused, so
 * nothing is opened locally until the claim has worked. Each later step is one small update by the person whose turn it is.
 */

import { doc, onSnapshot, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { SessionDescriptionData } from '../types';
import { UpgradeRequest, UpgradeStatus } from '../utils/videoUpgrade';

const KEEP_FOR_MS = 24 * 60 * 60 * 1000;
const expireAt = () => Timestamp.fromMillis(Date.now() + KEEP_FOR_MS);

const upgradeRef = (callId: string) => doc(db, 'calls', callId, 'videoUpgrade', 'current');

const STATUSES: UpgradeStatus[] = ['requested', 'accepted', 'offered', 'answered', 'declined', 'cancelled', 'failed'];

const isSdp = (value: unknown, type: 'offer' | 'answer'): value is SessionDescriptionData =>
  !!value &&
  typeof value === 'object' &&
  (value as SessionDescriptionData).type === type &&
  typeof (value as SessionDescriptionData).sdp === 'string';

function toRequest(data: Record<string, unknown>): UpgradeRequest | null {
  if (typeof data.from !== 'string' || !STATUSES.includes(data.status as UpgradeStatus)) return null;
  const created = data.createdAt as { toMillis?: () => number } | null | undefined;
  return {
    from: data.from,
    status: data.status as UpgradeStatus,
    offer: isSdp(data.offer, 'offer') ? data.offer : undefined,
    answer: isSdp(data.answer, 'answer') ? data.answer : undefined,
    createdAtMs: typeof created?.toMillis === 'function' ? created.toMillis() : 0,
  };
}

/** Live view of the request; null while there is none. */
export function subscribeUpgrade(
  callId: string,
  onChange: (request: UpgradeRequest | null) => void,
  onError?: (error: Error) => void
): () => void {
  return onSnapshot(
    upgradeRef(callId),
    (snap) => onChange(snap.exists() ? toRequest(snap.data({ serverTimestamps: 'estimate' })) : null),
    (error) => onError?.(error)
  );
}

/**
 * Asks to switch. Succeeds for the first of two people asking at once; the other gets a refusal (the document exists and its
 * status is not one that lets a new request replace it), and the caller then shows that person's request instead.
 */
export async function requestUpgrade(callId: string, uid: string): Promise<void> {
  // A finished attempt (declined, cancelled, failed) may be replaced; the rules allow exactly that and nothing else. A `setDoc`
  // on a missing document is a create, on an existing one an update, and each is checked by its own rule.
  await setDoc(upgradeRef(callId), { from: uid, status: 'requested', createdAt: serverTimestamp(), expireAt: expireAt() });
}

/** The other person agrees (their camera is already open). */
export const acceptUpgrade = (callId: string) => updateDoc(upgradeRef(callId), { status: 'accepted' });

/** The other person says "Not now". */
export const declineUpgrade = (callId: string) => updateDoc(upgradeRef(callId), { status: 'declined' });

/** The person who asked gives up (or the wait ran out). */
export const cancelUpgrade = (callId: string) => updateDoc(upgradeRef(callId), { status: 'cancelled' });

/** Something broke; both phones go back to a voice call. */
export const failUpgrade = (callId: string) => updateDoc(upgradeRef(callId), { status: 'failed' });

/** The person who asked has opened their camera and sends the offer. */
export const sendUpgradeOffer = (callId: string, offer: SessionDescriptionData) =>
  updateDoc(upgradeRef(callId), { status: 'offered', offer });

/** The other person answers the offer. */
export const sendUpgradeAnswer = (callId: string, answer: SessionDescriptionData) =>
  updateDoc(upgradeRef(callId), { status: 'answered', answer });
