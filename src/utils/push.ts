/**
 * push.ts
 * Pure logic for client-triggered push notifications: who may be notified, what the notification says, and what is
 * mirrored to the shared `userPush/{uid}` document. No I/O and no framework imports, so it is unit tested in Node.
 *
 * Why the sender's phone does this at all: the app has no server (no paid hosting), so after a message or a call is
 * written, the sender's device asks Expo's free push service to wake the recipient's device. See API.md > Push.
 */

/** Android channels created by the app (src/services/pushService.ts). The optional relay in server/ uses the same ids. */
export const MESSAGES_CHANNEL_ID = 'messages';
export const CALLS_CHANNEL_ID = 'calls';

/** Channels an earlier build made for SYPH's own message tones ("messages_pop_buzz", ...). Removed from the phone on start. */
export const OLD_MESSAGE_CHANNEL_IDS: readonly string[] = ['syph', 'pop', 'drop', 'off'].flatMap((tone) =>
  ['buzz', 'quiet'].map((feel) => `messages_${tone}_${feel}`)
);

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Expo accepts at most 100 notifications per request. */
export const EXPO_PUSH_BATCH_SIZE = 100;

/** A call push that cannot be delivered within this long is dropped: ringing after the caller gave up is just noise. */
export const CALL_PUSH_TTL_SECONDS = 30;

/** A group call rings for 45 seconds (RING_WINDOW_MS in utils/groupCall.ts), so its push is worth that long. */
export const GROUP_CALL_PUSH_TTL_SECONDS = 45;

/** A missed-call notice stays useful for a day: the person may be asleep or out of coverage when it is sent. */
export const MISSED_CALL_PUSH_TTL_SECONDS = 24 * 60 * 60;

/** Most devices kept per account in the mirror. Newest win, which also ages out tokens of uninstalled apps. */
export const MAX_MIRROR_TOKENS = 5;
/** Most muted chats mirrored. The rules enforce the same limit. */
export const MAX_MIRROR_MUTED = 200;

/** Most recipients notified for one message, so a huge group cannot cost hundreds of reads per message. */
export const MAX_MESSAGE_RECIPIENTS = 30;

// ---------- Alerts while SYPH is closed ----------
//
// SYPH has no sounds of its own: a message uses the "messages" channel, whose sound is the phone's notification sound, and a call
// is rung by the app itself (native code, see API.md > Push) with the phone's ringtone. So nothing about the sound is stored on the
// account or chosen by the sender. The one thing a sender still needs to know is which of the recipient's devices run a build
// that can ring natively: only those are sent the silent "call-ended" push that stops the ring (`alertTokens`).

export type PushMode = 'client' | 'relay' | 'off';

/**
 * EXPO_PUBLIC_PUSH_MODE
 *   client  (default) the sender's device sends the push. Needs no server.
 *   relay   the Node relay in server/ sends pushes, so the app must not send them too (duplicates).
 *   off     no pushes from this build.
 */
export function parsePushMode(raw: string | undefined | null): PushMode {
  const value = (raw ?? '').trim().toLowerCase();
  return value === 'relay' || value === 'off' ? value : 'client';
}

/** What the sender may learn about a recipient: enough to decide whether and where to notify, nothing else. */
export interface PushTarget {
  uid: string;
  tokens: string[];
  notificationsEnabled: boolean;
  mutedChats: string[];
  /** The devices (a subset of `tokens`) whose build can ring and show the call screen while SYPH is closed. */
  alertTokens: string[];
}

/** Shape of `userPush/{uid}`. */
export interface PushMirror {
  tokens: string[];
  notificationsEnabled: boolean;
  mutedChats: string[];
  alertTokens: string[];
}

/** Subset of users/{uid}/private/settings the mirror is built from. */
export interface MirrorSource {
  notificationsEnabled?: boolean;
  mutedChats?: string[];
  expoPushTokens?: string[];
  closedAlertTokens?: string[];
}

const EXPO_TOKEN = /^(?:Expo|Exponent)PushToken\[[^\]\s]+\]$/;

export const isExpoPushToken = (value: unknown): value is string =>
  typeof value === 'string' && EXPO_TOKEN.test(value);

const unique = <T>(items: T[]): T[] => [...new Set(items)];

/**
 * Builds the mirror from the owner's private settings. Keeps the newest few tokens (arrayUnion appends, so the end of
 * the list is the newest) and drops anything that is not a push token.
 */
export function mirrorFromSettings(settings: MirrorSource): PushMirror {
  const tokens = unique((settings.expoPushTokens ?? []).filter(isExpoPushToken)).slice(-MAX_MIRROR_TOKENS);
  const mutedChats = unique((settings.mutedChats ?? []).filter((id) => typeof id === 'string' && id.length > 0)).slice(
    -MAX_MIRROR_MUTED
  );
  // Only devices that are also in the list above count, so a removed device cannot keep its alert routing.
  const alertTokens = unique((settings.closedAlertTokens ?? []).filter((token) => tokens.includes(token)));
  return {
    tokens,
    notificationsEnabled: settings.notificationsEnabled !== false,
    mutedChats,
    alertTokens,
  };
}

/** Stable text form, used to skip a write when nothing changed. */
export const mirrorKey = (mirror: PushMirror): string =>
  JSON.stringify([
    mirror.notificationsEnabled,
    [...mirror.tokens].sort(),
    [...mirror.mutedChats].sort(),
    [...mirror.alertTokens].sort(),
  ]);

/** Messages respect the account switch and the per-chat mute. A person with no mirror yet counts as "on". */
export function allowsMessagePush(target: Pick<PushTarget, 'notificationsEnabled' | 'mutedChats'>, conversationId: string) {
  return target.notificationsEnabled && !target.mutedChats.includes(conversationId);
}

/** Calls ignore the chat mute: the caller is trying to reach you right now and muting is about message noise. */
export function allowsCallPush(target: Pick<PushTarget, 'notificationsEnabled'>) {
  return target.notificationsEnabled;
}

/**
 * The devices to send the silent "call ended" push to when a group call is hung up while it may still be ringing: the devices that
 * can ring while SYPH is closed (`alertTokens`) of everyone `notifyGroupCall` would have rung (account switch on, chat not muted).
 * A person who was never rung simply gets a push the phone ignores.
 */
export function groupCallEndedTokens(targets: readonly (PushTarget | null | undefined)[], conversationId: string): string[] {
  return unique(targets.flatMap((target) => (target && allowsMessagePush(target, conversationId) ? target.alertTokens : [])));
}

/**
 * Keeps only tokens the registry says belong to this user right now. A phone that moved to another account is
 * registered to the new owner, so the old owner's leftover token is dropped here and never gets their messages.
 * `owners` maps token -> uid from `pushTokens/{token}`; a token with no entry is unverified and is skipped.
 */
export function verifiedTokens(uid: string, tokens: string[], owners: Map<string, string | undefined>): string[] {
  return unique(tokens.filter((token) => isExpoPushToken(token) && owners.get(token) === uid));
}

export interface ExpoPushMessage {
  to: string;
  /** Missing on a silent message for the app's own handler (see buildCallEndedPushes). */
  title?: string;
  body?: string;
  sound?: 'default';
  priority: 'high';
  channelId?: string;
  ttl?: number;
  data: Record<string, string>;
}

export interface MessagePushInput {
  conversationId: string;
  isGroup: boolean;
  groupName?: string;
  senderName: string;
  /** Short preview of the message (see messagePreview in chatService). */
  preview: string;
  tokens: string[];
}

/** Direct chat: "Alice: hi". Group chat: title is the group, body is "Alice: hi". */
export function buildMessagePushes(input: MessagePushInput): ExpoPushMessage[] {
  const sender = input.senderName.trim() || 'New message';
  const preview = input.preview.trim() || 'New message';
  const title = input.isGroup ? input.groupName?.trim() || 'Group' : sender;
  const body = input.isGroup ? `${sender}: ${preview}` : preview;
  return input.tokens.map((to) => ({
    to,
    title,
    body,
    sound: 'default',
    priority: 'high',
    channelId: MESSAGES_CHANNEL_ID,
    data: { type: 'message', conversationId: input.conversationId },
  }));
}

export interface CallPushInput {
  callId: string;
  conversationId: string;
  callerName: string;
  type: 'audio' | 'video';
  tokens: string[];
}

export function buildCallPushes(input: CallPushInput): ExpoPushMessage[] {
  const caller = input.callerName.trim() || 'Someone';
  const kind = input.type === 'video' ? 'video' : 'voice';
  return input.tokens.map((to) => ({
    to,
    title: caller,
    body: `Incoming ${kind} call`,
    sound: 'default',
    priority: 'high',
    ttl: CALL_PUSH_TTL_SECONDS,
    channelId: CALLS_CHANNEL_ID,
    data: { type: 'call', conversationId: input.conversationId, callId: input.callId },
  }));
}

/**
 * Tells a phone that is ringing natively (SYPH closed) that the call is over, so it stops. Silent: no title or text, only
 * a type for the app's own push handler. Only devices whose build can ring natively are sent this.
 */
export function buildCallEndedPushes(input: { callId: string; tokens: string[] }): ExpoPushMessage[] {
  return input.tokens.map((to) => ({
    to,
    priority: 'high',
    ttl: CALL_PUSH_TTL_SECONDS,
    data: { type: 'call-ended', callId: input.callId },
  }));
}

/** What a missed call says, in the notification and in the in-app alert. */
export const missedCallText = (type: 'audio' | 'video'): string => `Missed ${type === 'video' ? 'video' : 'voice'} call`;

/**
 * "Missed voice call" / "Missed video call", sent by the caller's phone when a ring ends unanswered (timed out, or the
 * caller hung up first). It uses the messages channel, so it makes the normal message sound, not the ringtone, and
 * tapping it opens the chat.
 */
export function buildMissedCallPushes(input: CallPushInput): ExpoPushMessage[] {
  const caller = input.callerName.trim() || 'Someone';
  return input.tokens.map((to) => ({
    to,
    title: caller,
    body: missedCallText(input.type),
    sound: 'default',
    priority: 'high',
    ttl: MISSED_CALL_PUSH_TTL_SECONDS,
    channelId: MESSAGES_CHANNEL_ID,
    data: { type: 'missed-call', conversationId: input.conversationId, callId: input.callId },
  }));
}

export interface GroupCallPushInput {
  callId: string;
  conversationId: string;
  groupName?: string;
  callerName: string;
  type: 'audio' | 'video';
  tokens: string[];
}

/**
 * "Alice started a video call" in the group's name. Rings on the calls channel and expires quickly. `group` tells a phone that
 * rings natively (SYPH closed) that the call's key is the group one, the same key the app itself uses.
 */
export function buildGroupCallPushes(input: GroupCallPushInput): ExpoPushMessage[] {
  const caller = input.callerName.trim() || 'Someone';
  const kind = input.type === 'video' ? 'video' : 'voice';
  return input.tokens.map((to) => ({
    to,
    title: input.groupName?.trim() || 'Group',
    body: `${caller} started a ${kind} call`,
    sound: 'default',
    priority: 'high',
    ttl: GROUP_CALL_PUSH_TTL_SECONDS,
    channelId: CALLS_CHANNEL_ID,
    data: { type: 'call', conversationId: input.conversationId, callId: input.callId, group: '1' },
  }));
}

/** Splits a list into groups of at most `size` (Expo's per-request limit). */
export function chunk<T>(items: T[], size: number = EXPO_PUSH_BATCH_SIZE): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  return groups;
}
