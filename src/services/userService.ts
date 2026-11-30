/**
 * userService.ts
 * Profile and private-settings writes (FR-02, FR-12, FR-13, FR-15).
 *
 *   users/{uid}                     public profile (username, display name, theme)
 *   users/{uid}/private/settings    only the owner (and the server) can read: muted chats, push tokens
 *   userPush/{uid}                  the part of those settings a sender needs to notify this user (see syncPushMirror)
 */

import {
  arrayRemove,
  arrayUnion,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import type { ShapeSettings } from '../utils/shapeSettings';
import { PushMirror } from '../utils/push';

const settingsRef = (uid: string) => doc(db, 'users', uid, 'private', 'settings');

/**
 * pushTokens/{token} names the account currently signed in on a device. The push relay only sends to a token
 * whose entry names the recipient, so a phone never receives the previous user's messages if logout could not
 * clean up (offline, app killed).
 */
const tokenRef = (token: string) => doc(db, 'pushTokens', token);

export function setChatMuted(uid: string, conversationId: string, muted: boolean) {
  return setDoc(
    settingsRef(uid),
    { mutedChats: muted ? arrayUnion(conversationId) : arrayRemove(conversationId) },
    { merge: true }
  );
}

export function setNotificationsEnabled(uid: string, enabled: boolean) {
  return setDoc(settingsRef(uid), { notificationsEnabled: enabled }, { merge: true });
}

/**
 * Saves this device's token to the user's settings and claims it in the registry (one atomic write). `closedAlerts` says the
 * build on this device can ring and show the call screen while SYPH is closed, so senders also tell it when a call ended.
 */
export function addPushToken(uid: string, token: string, platform: string, closedAlerts = false) {
  const batch = writeBatch(db);
  batch.set(
    settingsRef(uid),
    { expoPushTokens: arrayUnion(token), ...(closedAlerts ? { closedAlertTokens: arrayUnion(token) } : {}) },
    { merge: true }
  );
  batch.set(tokenRef(token), { uid, platform, updatedAt: serverTimestamp() });
  return batch.commit();
}

/** Removes this device's token. The registry delete is best effort: another account may have claimed it already. */
export async function removePushToken(uid: string, token: string) {
  await setDoc(
    settingsRef(uid),
    { expoPushTokens: arrayRemove(token), closedAlertTokens: arrayRemove(token) },
    { merge: true }
  );
  await deleteDoc(tokenRef(token)).catch(() => {});
}

/**
 * Copies the push-relevant settings (devices, master switch, muted chats, ring-capable devices) to userPush/{uid}, which other signed-in
 * users may read one document at a time. A sender's phone needs them to wake this user's phone, and the private
 * settings document is owner-only. Written in full each time, so removed devices and unmuted chats disappear.
 *
 * If the published rules do not know the `alertTokens` field yet (firestore.rules not re-published), the write is refused as
 * a whole; it is then repeated without it, so push keeps working exactly as before until the rules are published.
 */
export async function syncPushMirror(uid: string, mirror: PushMirror) {
  const ref = doc(db, 'userPush', uid);
  try {
    await setDoc(ref, { ...mirror, updatedAt: serverTimestamp() });
  } catch (error) {
    if ((error as { code?: string } | null)?.code !== 'permission-denied') throw error;
    const { alertTokens: _alertTokens, ...basic } = mirror;
    await setDoc(ref, { ...basic, updatedAt: serverTimestamp() });
  }
}

/** Saves the theme. Choosing a theme also goes back to its own accent colour, so `accentHue` is cleared with it. */
export function saveTheme(uid: string, theme: string) {
  return setDoc(doc(db, 'users', uid), { theme, accentHue: null }, { merge: true });
}

/** Saves the hue picked on the colour wheel, or `null` to use the theme's own accent colour. */
export function saveAccentHue(uid: string, accentHue: number | null) {
  return setDoc(doc(db, 'users', uid), { accentHue }, { merge: true });
}

/** Saves the outlines chosen in the Me tab, or `null` for the plain look (every part a sharp square). */
export function saveShapes(uid: string, shapes: ShapeSettings | null) {
  return setDoc(doc(db, 'users', uid), { shapes }, { merge: true });
}

export function updateProfileFields(uid: string, fields: { displayName?: string }) {
  return updateDoc(doc(db, 'users', uid), fields);
}
