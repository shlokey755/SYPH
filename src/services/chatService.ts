/**
 * chatService.ts
 * All Firestore writes for conversations and messages live here so screens stay thin (NFR-08).
 *
 * Data model
 *   conversations/{id}
 *     participantIds[], isGroup, groupName?, createdBy, participant1/2 | participants[],
 *     lastMessage*, hiddenBy[], readState{uid:{deliveredAt,readAt}}, unread{uid:n}
 *   conversations/{id}/messages/{id}
 *     type, text, media?, senderId, senderUsername, replyTo?, forwarded?, deletedFor[], deletedForEveryone
 */

import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteField,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import {
  Conversation,
  ConversationParticipant,
  MessageLocation,
  MessageMedia,
  MessageType,
  ReplyPreview,
} from '../types';
import { appendReadLog } from '../utils/receipts';
import { notifyMessage } from './pushSender';

export interface Member {
  uid: string;
  username: string;
}

export interface OutgoingMessage {
  /** An id made earlier with newMessageId (a live location needs it before the message exists). */
  id?: string;
  type: MessageType;
  text?: string;
  media?: MessageMedia;
  location?: MessageLocation;
  replyTo?: ReplyPreview;
  forwarded?: boolean;
}

const toParticipant = (m: Member): ConversationParticipant => ({
  uid: m.uid,
  username: m.username,
});

/** Deterministic id so two people always share exactly one 1-on-1 conversation. */
export const directConversationId = (a: string, b: string) => [a, b].sort().join('_');

/** Short label for the chat list / reply bar / push body. */
export function messagePreview(type: MessageType, text?: string, location?: MessageLocation): string {
  switch (type) {
    case 'image':
      return 'Photo';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Voice message';
    case 'document':
      return 'Document';
    case 'gif':
      return 'GIF';
    case 'location':
      return location?.pin ? 'Location' : 'Live location';
    default:
      return (text ?? '').trim().substring(0, 50);
  }
}

// ---------- Conversations ----------

export async function getOrCreateDirectConversation(me: Member, other: Member): Promise<string> {
  const id = directConversationId(me.uid, other.uid);
  const ref = doc(db, 'conversations', id);

  const existing = await getDoc(ref);
  if (existing.exists()) {
    const data = existing.data() as Conversation;
    if (data.hiddenBy?.includes(me.uid)) {
      await updateDoc(ref, { hiddenBy: arrayRemove(me.uid) });
    }
    return id;
  }

  try {
    await setDoc(ref, {
      isGroup: false,
      createdBy: me.uid,
      participantIds: [me.uid, other.uid],
      participant1: toParticipant(me),
      participant2: toParticipant(other),
      lastMessage: '',
      lastMessageType: 'text',
      lastMessageTime: null,
      lastMessageSenderId: null,
      hiddenBy: [],
      readState: {},
      unread: {},
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // The other person created it at the same moment - that is fine, reuse it.
    const again = await getDoc(ref);
    if (!again.exists()) throw error;
  }
  return id;
}

export async function createGroupConversation(
  me: Member,
  others: Member[],
  groupName?: string
): Promise<string> {
  const members = [me, ...others.filter((m) => m.uid !== me.uid)];
  const ref = doc(collection(db, 'conversations'));
  await setDoc(ref, {
    isGroup: true,
    groupName: groupName?.trim() || `Group (${members.length})`,
    createdBy: me.uid,
    participantIds: members.map((m) => m.uid),
    participants: members.map(toParticipant),
    lastMessage: '',
    lastMessageType: 'text',
    lastMessageTime: null,
    lastMessageSenderId: null,
    hiddenBy: [],
    readState: {},
    unread: {},
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

/** Who performed a group change; shown in the notification ("Sam renamed the group..."). */
export interface Actor {
  uid: string;
  username: string;
}

export async function renameGroup(conversationId: string, groupName: string, actor: Actor) {
  const name = groupName.trim();
  await updateDoc(doc(db, 'conversations', conversationId), {
    groupName: name,
    groupActivity: { type: 'renamed', by: actor.uid, byName: actor.username, at: serverTimestamp() },
  });
}

export async function addGroupMembers(conversationId: string, newMembers: Member[]) {
  if (newMembers.length === 0) return;
  await updateDoc(doc(db, 'conversations', conversationId), {
    participantIds: arrayUnion(...newMembers.map((m) => m.uid)),
    participants: arrayUnion(...newMembers.map(toParticipant)),
  });
}

/** Removes a member (creator removing someone) or lets a member leave (`uid` is the actor's own id). */
export async function removeGroupMember(conversationId: string, uid: string, actor: Actor) {
  const ref = doc(db, 'conversations', conversationId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const data = snap.data() as Conversation;
  const leaving = uid === actor.uid;
  await updateDoc(ref, {
    participantIds: (data.participantIds ?? []).filter((id) => id !== uid),
    participants: (data.participants ?? []).filter((p) => p.uid !== uid),
    groupActivity: leaving
      ? { type: 'left', by: actor.uid, byName: actor.username, at: serverTimestamp() }
      : { type: 'removed', by: actor.uid, byName: actor.username, targets: [uid], at: serverTimestamp() },
  });
}

/** Per-user "delete chat": hides it from this user's list only. A new message brings it back. */
export async function hideConversation(conversationId: string, uid: string) {
  await updateDoc(doc(db, 'conversations', conversationId), { hiddenBy: arrayUnion(uid) });
}

// ---------- Messages ----------

/**
 * Writes the message and updates the conversation summary atomically.
 * Resolves when the server acknowledges; while offline the write is queued and the UI shows it as pending.
 * After that it sends the closed-app push notification (see pushSender.ts).
 */
export function sendMessage(
  conversation: Pick<Conversation, 'id' | 'participantIds'> & Partial<Pick<Conversation, 'isGroup' | 'groupName'>>,
  sender: Member,
  message: OutgoingMessage
): Promise<void> {
  const convRef = doc(db, 'conversations', conversation.id);
  const messages = collection(db, 'conversations', conversation.id, 'messages');
  const msgRef = message.id ? doc(messages, message.id) : doc(messages);

  const text = (message.text ?? '').trim();
  const batch = writeBatch(db);

  const data: Record<string, unknown> = {
    type: message.type,
    text,
    senderId: sender.uid,
    senderUsername: sender.username,
    deletedFor: [],
    deletedForEveryone: false,
    createdAt: serverTimestamp(),
  };
  if (message.media) data.media = message.media;
  if (message.location) data.location = message.location;
  if (message.replyTo) data.replyTo = message.replyTo;
  if (message.forwarded) data.forwarded = true;
  batch.set(msgRef, data);

  const summary: Record<string, unknown> = {
    lastMessage: messagePreview(message.type, text, message.location),
    lastMessageType: message.type,
    lastMessageTime: serverTimestamp(),
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: sender.username,
    hiddenBy: [],
  };
  for (const uid of conversation.participantIds) {
    if (uid !== sender.uid) summary[`unread.${uid}`] = increment(1);
  }
  batch.update(convRef, summary);

  // Once the server has the message, wake the recipients' phones in case their app is closed (best effort, never fails the send).
  return batch.commit().then(() => {
    void notifyMessage({
      conversation,
      senderUid: sender.uid,
      senderName: sender.username,
      preview: messagePreview(message.type, text, message.location),
    });
  });
}

/** An id for a message that will be written later, so something else (a live location) can refer to it first. */
export const newMessageId = (conversationId: string): string =>
  doc(collection(db, 'conversations', conversationId, 'messages')).id;

/** The sender stops a live location: the bubble flips to "ended" for everyone. The end time can only move earlier. */
export function endLocationMessage(conversationId: string, messageId: string, endedAtMs: number) {
  return updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
    location: { expiresAt: endedAtMs },
  });
}

/** Re-sends an existing message into another conversation (FR-08 forward). */
export function forwardMessage(
  target: Pick<Conversation, 'id' | 'participantIds'> & Partial<Pick<Conversation, 'isGroup' | 'groupName'>>,
  sender: Member,
  original: { type: MessageType; text: string; media?: MessageMedia }
) {
  return sendMessage(target, sender, {
    // Old stickers were just an emoji in the text, so they are forwarded as plain text (stickers can no longer be sent).
    type: original.type === 'sticker' ? 'text' : original.type,
    text: original.text,
    media: original.media,
    forwarded: true,
  });
}

/** "Delete for me": hides the message for this user only. */
export function deleteMessageForMe(conversationId: string, messageId: string, uid: string) {
  return updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
    deletedFor: arrayUnion(uid),
  });
}

/**
 * "Delete for everyone": sender only (enforced by security rules). A pinned message is unpinned in the same write, so the
 * pinned strip never shows a message that is gone (`wasPinned` tells it there is a pin to remove).
 */
export function deleteMessageForEveryone(conversationId: string, messageId: string, wasPinned = false) {
  const messageRef = doc(db, 'conversations', conversationId, 'messages', messageId);
  const removal = {
    deletedForEveryone: true,
    text: '',
    media: deleteField(),
    location: deleteField(),
  };
  if (!wasPinned) return updateDoc(messageRef, removal);
  const batch = writeBatch(db);
  batch.update(messageRef, removal);
  batch.update(doc(db, 'conversations', conversationId), { pinned: arrayRemove(messageId) });
  return batch.commit();
}

// ---------- Reactions and pins ----------

/**
 * Sets, changes or removes (`null`) the signed-in person's emoji reaction on a message. It writes only their own entry of
 * `reactions`, which is all the rules allow a member to touch.
 */
export function setReaction(conversationId: string, messageId: string, uid: string, emoji: string | null) {
  return updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
    [`reactions.${uid}`]: emoji ?? deleteField(),
  });
}

/** Pins a message for everyone in the chat. The rules refuse a fourth pin (utils/pins.ts MAX_PINS). */
export function pinMessage(conversationId: string, messageId: string) {
  return updateDoc(doc(db, 'conversations', conversationId), { pinned: arrayUnion(messageId) });
}

/** Removes a pin for everyone in the chat. */
export function unpinMessage(conversationId: string, messageId: string) {
  return updateDoc(doc(db, 'conversations', conversationId), { pinned: arrayRemove(messageId) });
}

// ---------- Delivery / read receipts (FR-07) ----------

/** The recipient's device has received the latest messages (app open, chat not necessarily open). */
export function markDelivered(conversationId: string, uid: string) {
  return updateDoc(doc(db, 'conversations', conversationId), {
    [`readState.${uid}.deliveredAt`]: serverTimestamp(),
  });
}

/**
 * The recipient is looking at the chat. Also clears their unread counter. `read` adds this read to their log (when it
 * happened and which message it reached) so "Read by" can show the time each message was seen.
 */
export function markRead(conversationId: string, uid: string, read?: { previousLog: unknown; upTo: number }) {
  const update: Record<string, unknown> = {
    [`readState.${uid}.deliveredAt`]: serverTimestamp(),
    [`readState.${uid}.readAt`]: serverTimestamp(),
    [`unread.${uid}`]: 0,
  };
  if (read) update[`readState.${uid}.log`] = appendReadLog(read.previousLog, read.upTo, Date.now());
  return updateDoc(doc(db, 'conversations', conversationId), update);
}
