/**
 * pushSender.ts
 * Wakes a recipient's phone when a message or call arrives while their app is closed, without any server.
 *
 * After the sender's write succeeds, this device asks Expo's free push service (which forwards to Google FCM) to
 * notify the recipient's registered devices. Everything here is best effort and never throws: a failed push must not
 * fail the message or the call. It does nothing when EXPO_PUBLIC_PUSH_MODE is "relay" (the Node relay in server/
 * sends instead) or "off".
 */

import {
  EXPO_PUSH_URL,
  ExpoPushMessage,
  MAX_MESSAGE_RECIPIENTS,
  allowsCallPush,
  allowsMessagePush,
  buildCallEndedPushes,
  buildCallPushes,
  buildGroupCallPushes,
  buildMessagePushes,
  buildMissedCallPushes,
  chunk,
  groupCallEndedTokens,
  parsePushMode,
} from '../utils/push';
import { getPushTarget } from './pushTargets';

// Read as a literal so Expo can inline it at build time.
const MODE = parsePushMode(process.env.EXPO_PUBLIC_PUSH_MODE);

const REQUEST_TIMEOUT_MS = 10_000;

const warn = (what: string) => (error: unknown) =>
  console.warn(`Push ${what} failed:`, (error as { message?: string })?.message ?? error);

async function postToExpo(messages: ExpoPushMessage[]): Promise<void> {
  for (const batch of chunk(messages)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(batch),
        signal: controller.signal,
      });
      if (!response.ok) {
        console.warn(`Push service answered ${response.status}`);
        continue;
      }
      // Per-device problems come back in the body (for example DeviceNotRegistered for an uninstalled app).
      const body = (await response.json().catch(() => null)) as { data?: { status?: string; message?: string }[] } | null;
      const failed = body?.data?.find((ticket) => ticket?.status === 'error');
      if (failed) console.warn('Push not delivered to a device:', failed.message ?? 'unknown error');
    } catch (error) {
      warn('request')(error);
    } finally {
      clearTimeout(timer);
    }
  }
}

export interface MessagePushRequest {
  conversation: { id: string; participantIds: string[]; isGroup?: boolean; groupName?: string };
  senderUid: string;
  senderName: string;
  /** Short preview (messagePreview in chatService): the text, or "Photo", "GIF" and so on. */
  preview: string;
}

/** Notifies everyone else in the conversation who has notifications on and has not muted it. */
export async function notifyMessage(request: MessagePushRequest): Promise<void> {
  if (MODE !== 'client') return;
  try {
    const { conversation, senderUid } = request;
    const recipients = conversation.participantIds.filter((uid) => uid !== senderUid).slice(0, MAX_MESSAGE_RECIPIENTS);
    if (recipients.length === 0) return;

    const targets = await Promise.all(recipients.map(getPushTarget));
    const tokens = targets.flatMap((target) =>
      target && target.tokens.length > 0 && allowsMessagePush(target, conversation.id) ? target.tokens : []
    );
    if (tokens.length === 0) return;

    await postToExpo(
      buildMessagePushes({
        conversationId: conversation.id,
        isGroup: conversation.isGroup === true,
        groupName: conversation.groupName,
        senderName: request.senderName,
        preview: request.preview,
        tokens,
      })
    );
  } catch (error) {
    warn('message')(error);
  }
}

export interface CallPushRequest {
  callId: string;
  conversationId: string;
  callerName: string;
  type: 'audio' | 'video';
  calleeUid: string;
}

/** Rings the callee's phone. Honours the account-wide switch only, not the chat mute. */
export async function notifyCall(request: CallPushRequest): Promise<void> {
  if (MODE !== 'client') return;
  try {
    const target = await getPushTarget(request.calleeUid);
    if (!target || target.tokens.length === 0 || !allowsCallPush(target)) return;
    await postToExpo(
      buildCallPushes({
        callId: request.callId,
        conversationId: request.conversationId,
        callerName: request.callerName,
        type: request.type,
        tokens: target.tokens,
      })
    );
  } catch (error) {
    warn('call')(error);
  }
}

/**
 * Tells the callee's phone that a call it was rung for ended unanswered, so a closed app still shows "Missed call".
 * Same rules as the ring: the account-wide switch ("Mute all messages") applies, the chat mute does not.
 */
export async function notifyMissedCall(request: CallPushRequest): Promise<void> {
  if (MODE !== 'client') return;
  try {
    const target = await getPushTarget(request.calleeUid);
    if (!target || target.tokens.length === 0 || !allowsCallPush(target)) return;
    await postToExpo(
      buildMissedCallPushes({
        callId: request.callId,
        conversationId: request.conversationId,
        callerName: request.callerName,
        type: request.type,
        tokens: target.tokens,
      })
    );
    // A phone that is ringing natively because SYPH is closed has no other way to learn the caller gave up: tell it, so
    // the ring and the call screen stop at once instead of running to their time limit.
    if (target.alertTokens.length > 0) {
      await postToExpo(buildCallEndedPushes({ callId: request.callId, tokens: target.alertTokens }));
    }
  } catch (error) {
    warn('missed call')(error);
  }
}

export interface GroupCallPushRequest {
  callId: string;
  conversation: { id: string; participantIds: string[]; groupName?: string };
  callerUid: string;
  callerName: string;
  type: 'audio' | 'video';
}

/**
 * Rings everyone else in the group whose app may be closed. Unlike a 1-to-1 call this honours the chat mute as well
 * as the account switch: a muted group should not ring the whole phone, though its "Join" bar still shows in the chat.
 */
export async function notifyGroupCall(request: GroupCallPushRequest): Promise<void> {
  if (MODE !== 'client') return;
  try {
    const { conversation, callerUid } = request;
    const recipients = conversation.participantIds.filter((uid) => uid !== callerUid).slice(0, MAX_MESSAGE_RECIPIENTS);
    if (recipients.length === 0) return;

    const targets = await Promise.all(recipients.map(getPushTarget));
    const tokens = targets.flatMap((target) =>
      target && target.tokens.length > 0 && allowsMessagePush(target, conversation.id) ? target.tokens : []
    );
    if (tokens.length === 0) return;

    await postToExpo(
      buildGroupCallPushes({
        callId: request.callId,
        conversationId: conversation.id,
        groupName: conversation.groupName,
        callerName: request.callerName,
        type: request.type,
        tokens,
      })
    );
  } catch (error) {
    warn('group call')(error);
  }
}

export interface GroupCallEndedRequest {
  callId: string;
  conversation: { id: string; participantIds: string[] };
  /** The person hanging up: their own phone is not told. */
  callerUid: string;
}

/**
 * The last person left a group call that is young enough to still be ringing on phones where SYPH is closed: tells those phones to
 * stop. A 1-to-1 call already does this when it ends unanswered (`notifyMissedCall`); a group call had nothing, so a call hung up
 * after a second kept ringing every closed phone in the group for the rest of its 45 seconds. Silent, and only the devices whose
 * build rings natively are sent it. Same recipients as `notifyGroupCall`: the account switch and the chat mute apply.
 */
export async function notifyGroupCallEnded(request: GroupCallEndedRequest): Promise<void> {
  if (MODE !== 'client') return;
  try {
    const { conversation, callerUid } = request;
    const recipients = conversation.participantIds.filter((uid) => uid !== callerUid).slice(0, MAX_MESSAGE_RECIPIENTS);
    if (recipients.length === 0) return;

    const targets = await Promise.all(recipients.map(getPushTarget));
    const tokens = groupCallEndedTokens(targets, conversation.id);
    if (tokens.length === 0) return;

    await postToExpo(buildCallEndedPushes({ callId: request.callId, tokens }));
  } catch (error) {
    warn('group call ended')(error);
  }
}
