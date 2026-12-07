/**
 * videoUpgrade.ts
 * Pure rules for switching a voice call to video while it is running (1-to-1 calls only).
 *
 * The two phones agree through one small document, calls/{callId}/videoUpgrade/current, and only then negotiate the video:
 *
 *   requested   A asks to switch (nothing is opened or sent yet)
 *   accepted    B agreed and has opened its camera       | declined: B said "Not now"      | cancelled: A gave up
 *   offered     A opened its camera and sent the offer   | cancelled / failed
 *   answered    B answered: both cameras are now sending (the end of a good switch)
 *   failed      something broke on either side; the call carries on as a voice call
 *
 * Nothing is opened before the other person agrees, a second request made at the same moment is refused by Firestore (the
 * document already exists), and a refusal leaves nothing half-negotiated to undo. The security rules in firestore.rules
 * (validUpgradeMove) must say the same as allowedUpgradeStatuses() below.
 *
 * This file imports nothing by value, so the unit tests can load it directly.
 */

import type { CallType, SessionDescriptionData } from '../types';

export type UpgradeStatus = 'requested' | 'accepted' | 'offered' | 'answered' | 'declined' | 'cancelled' | 'failed';

/** Who is acting: the person who asked to switch, or the other one. */
export type UpgradeRole = 'requester' | 'responder';

export interface UpgradeRequest {
  /** uid of the person who asked. */
  from: string;
  status: UpgradeStatus;
  offer?: SessionDescriptionData;
  answer?: SessionDescriptionData;
  /** When it was asked, in milliseconds; 0 while the server's time is not known yet (it is brand new then). */
  createdAtMs: number;
}

/** How long the whole switch may take before the person who asked stops waiting and the call stays a voice call. */
export const UPGRADE_TIMEOUT_MS = 30_000;

/** After agreeing, how long to wait for the other phone's offer before giving up (it may have lost its connection). */
export const OFFER_WAIT_MS = 15_000;

/** A finished attempt that does not stop a new one. (`answered` does: the call is already video.) */
const RETRYABLE: UpgradeStatus[] = ['declined', 'cancelled', 'failed'];

/** A request left over from long ago (the person who asked went away) is not shown as a prompt. */
export const isFreshUpgrade = (createdAtMs: number, nowMs: number): boolean =>
  !createdAtMs || nowMs - createdAtMs <= UPGRADE_TIMEOUT_MS;

export const isFinishedUpgrade = (status: UpgradeStatus): boolean => status === 'answered' || RETRYABLE.includes(status);

/** Which statuses `role` may move the request to, from `from` (null = there is no request yet). */
export function allowedUpgradeStatuses(role: UpgradeRole, from: UpgradeStatus | null): UpgradeStatus[] {
  if (from === null || RETRYABLE.includes(from)) return ['requested']; // whoever asks becomes the requester
  if (role === 'responder') {
    if (from === 'requested') return ['accepted', 'declined'];
    if (from === 'accepted') return ['failed'];
    if (from === 'offered') return ['answered', 'failed'];
    return [];
  }
  if (from === 'requested') return ['cancelled'];
  if (from === 'accepted') return ['offered', 'cancelled'];
  if (from === 'offered') return ['cancelled'];
  return [];
}

export const canUpgradeMove = (role: UpgradeRole, from: UpgradeStatus | null, to: UpgradeStatus): boolean =>
  allowedUpgradeStatuses(role, from).includes(to);

export const upgradeRole = (request: Pick<UpgradeRequest, 'from'>, myUid: string): UpgradeRole =>
  request.from === myUid ? 'requester' : 'responder';

/** What this phone has to do next, given the document and what it is already busy with. */
export type UpgradeStep =
  | { kind: 'none' }
  /** The other person asked: show "wants to switch to video" with two buttons. */
  | { kind: 'ask' }
  /** I asked and they agreed: open my camera and send the offer. */
  | { kind: 'send-offer' }
  /** The offer is here: answer it. */
  | { kind: 'answer-offer'; sdp: string }
  /** I sent the offer and the answer is here: apply it. */
  | { kind: 'apply-answer'; sdp: string }
  /** My request ended without video. */
  | { kind: 'ended'; outcome: 'declined' | 'cancelled' | 'failed' };

export interface UpgradeProgress {
  /** I have shown the prompt, or am working on this request. */
  seen: boolean;
  /** This phone has already acted on the offer (or the answer) carried by the document. */
  handledOffer: boolean;
  handledAnswer: boolean;
  /** I accepted and have my camera ready. */
  accepted: boolean;
  /** I sent my offer. */
  offerSent: boolean;
}

export const FRESH_PROGRESS: UpgradeProgress = { seen: false, handledOffer: false, handledAnswer: false, accepted: false, offerSent: false };

/** Decides this phone's next move for a document it just received. Pure: the hook does the work. */
export function nextUpgradeStep(
  request: UpgradeRequest | null,
  myUid: string,
  progress: UpgradeProgress,
  nowMs: number
): UpgradeStep {
  if (!request) return { kind: 'none' };
  const role = upgradeRole(request, myUid);
  const { status } = request;

  if (status === 'declined' || status === 'cancelled' || status === 'failed') {
    // Only someone who was part of this attempt hears how it ended (a stale document from an earlier attempt is ignored).
    return progress.seen ? { kind: 'ended', outcome: status } : { kind: 'none' };
  }
  if (status === 'requested') {
    return role === 'responder' && !progress.seen && isFreshUpgrade(request.createdAtMs, nowMs) ? { kind: 'ask' } : { kind: 'none' };
  }
  if (status === 'accepted') {
    return role === 'requester' && progress.seen && !progress.offerSent ? { kind: 'send-offer' } : { kind: 'none' };
  }
  if (status === 'offered') {
    if (role === 'responder' && progress.accepted && !progress.handledOffer && request.offer?.type === 'offer') {
      return { kind: 'answer-offer', sdp: request.offer.sdp };
    }
    return { kind: 'none' };
  }
  // answered
  if (role === 'requester' && progress.offerSent && !progress.handledAnswer && request.answer?.type === 'answer') {
    return { kind: 'apply-answer', sdp: request.answer.sdp };
  }
  return { kind: 'none' };
}

export interface CanRequestInput {
  /** The call is connected (not ringing, not ended). */
  connected: boolean;
  reconnecting: boolean;
  /** The call already carries video. */
  isVideo: boolean;
  /** A switch is already being asked, answered or negotiated. */
  busy: boolean;
  /** The phone can do it (the native WebRTC module is there). */
  supported: boolean;
}

/** Whether the "Switch to video" button is offered. */
export const canRequestVideo = (input: CanRequestInput): boolean =>
  input.supported && input.connected && !input.reconnecting && !input.isVideo && !input.busy;

/** The call's type once the switch is done: a call never goes back to voice by itself. */
export const callTypeAfterUpgrade = (current: CallType, upgraded: boolean): CallType => (upgraded ? 'video' : current);

export type UpgradeNoticeKind =
  | 'declined'
  | 'cancelled'
  | 'timeout'
  | 'failed'
  | 'camera-denied'
  | 'unsupported-peer'
  | 'switched';

/** The short line shown after a switch that did not happen (or did). `name` is the other person. */
export function upgradeNotice(kind: UpgradeNoticeKind, name: string): string {
  const who = name.trim() || 'The other person';
  switch (kind) {
    case 'declined':
      return `${who} stayed on audio`;
    case 'cancelled':
      return `${who} cancelled the switch to video`;
    case 'timeout':
      return `${who} did not answer the video request`;
    case 'camera-denied':
      return 'Allow the camera to switch to video';
    case 'unsupported-peer':
      return `${who} cannot switch to video on this device`;
    case 'switched':
      return 'Switched to video';
    default:
      return 'Could not switch to video';
  }
}

export const upgradePrompt = (name: string): string => `${name.trim() || 'The other person'} wants to switch to video`;

/** What the "Switch to video" button says, for the screen reader and the label. */
export const upgradeButtonLabel = (asking: boolean): string => (asking ? 'Asking to switch to video' : 'Switch to video');
