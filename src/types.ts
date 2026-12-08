import type { Timestamp } from 'firebase/firestore';
import type { ShapeSettings } from './utils/shapeSettings';

export type FirestoreTime = Timestamp | null | undefined;

// ---------- Users ----------
export interface UserProfile {
  uid: string;
  username: string;
  usernameLowercase?: string;
  displayName: string;
  /** Theme id saved to the profile (FR-15). */
  theme?: string;
  /** Hue (0 to 359) chosen on the colour wheel, `null` when the theme's own accent is used, missing on older accounts. */
  accentHue?: number | null;
  /** Outlines chosen in the Me tab (Silhouettes, Edges & angles), `null` for the plain look, missing on accounts that never used them. */
  shapes?: ShapeSettings | null;
  lastUsernameChange?: FirestoreTime | Date;
  createdAt: FirestoreTime | Date;
}

// ---------- Messages ----------
/**
 * The app sends 'text', 'gif' and 'location' (a live location share). 'sticker', 'image', 'video', 'audio' and
 * 'document' were removed (stickers were only bigger emoji; the rest needed file storage) and only appear in messages
 * sent before that; they render as a label (see utils/messageType.ts).
 */
export type MessageType = 'text' | 'gif' | 'location' | 'sticker' | 'image' | 'video' | 'audio' | 'document';

/**
 * A location message, one of two kinds:
 *   - a live share: the moving position lives in conversations/{id}/locations/{messageId}; the message only records when
 *     the share ends (epoch ms), so a bubble can say "Live" or "Ended" without its own listener;
 *   - a pin ("Send current location"): `pin` is true, `expiresAt` is 0 and the position is stored right here.
 */
export interface MessageLocation {
  expiresAt: number;
  pin?: boolean;
  lat?: number;
  lng?: number;
}

/** A GIF link (Giphy). Old file messages may carry extra fields; they are ignored. */
export interface MessageMedia {
  url: string;
  mimeType?: string;
  width?: number;
  height?: number;
}

/** Snapshot of the message being replied to, stored on the reply so it renders without a lookup. */
export interface ReplyPreview {
  messageId: string;
  senderId: string;
  senderUsername: string;
  type: MessageType;
  text: string;
}

export interface Message {
  id: string;
  type: MessageType;
  text: string;
  media?: MessageMedia;
  location?: MessageLocation;
  senderId: string;
  senderUsername: string;
  replyTo?: ReplyPreview;
  forwarded?: boolean;
  /** Emoji reactions: one per person, uid -> emoji (utils/reactions.ts). Absent when nobody reacted. */
  reactions?: Record<string, string>;
  /** uids that deleted the message "for me". */
  deletedFor: string[];
  /** Sender removed the message for everyone. */
  deletedForEveryone: boolean;
  /** null while the server timestamp is still pending (offline / just sent). */
  createdAt: FirestoreTime;
  /** True while the write has not been acknowledged by the server yet. */
  pending: boolean;
  /** Only on this phone: the server refused the message. It is shown with a red alert and can be retried or deleted. */
  failed?: boolean;
}

// ---------- Conversations ----------
export interface ConversationParticipant {
  uid: string;
  username: string;
}

export interface ReadReceipt {
  deliveredAt?: FirestoreTime;
  readAt?: FirestoreTime;
  /** The person's last few reads: when, and the send time of the newest message they had then (ms). utils/receipts.ts */
  log?: { at: number; upTo: number }[];
}

/** The latest change to a group, recorded so the push relay can announce it (FR-10). */
export interface GroupActivity {
  type: 'renamed' | 'removed' | 'left';
  /** Who did it. Set to the signed-in user and enforced by the rules. */
  by: string;
  byName: string;
  /** For 'removed': the people who were removed. */
  targets?: string[];
  at: FirestoreTime;
}

/**
 * Marks a group conversation while a group call is in progress. It lives on the conversation document, which every
 * member already listens to, so nobody needs another listener to see it. People in the call refresh `beat`; times are
 * epoch milliseconds from the phone that wrote them. See utils/groupCall.ts.
 */
export interface ActiveGroupCall {
  id: string;
  type: CallType;
  startedBy: string;
  startedByName: string;
  startedAt: number;
  beat: number;
}

export interface Conversation {
  id: string;
  isGroup: boolean;
  groupName?: string;
  createdBy?: string;
  /** Flat list of member uids - used for queries and security rules. */
  participantIds: string[];
  /** 1-on-1 display data. */
  participant1?: ConversationParticipant;
  participant2?: ConversationParticipant;
  /** Group display data. */
  participants?: ConversationParticipant[];
  lastMessage?: string;
  lastMessageType?: MessageType;
  lastMessageTime?: FirestoreTime;
  lastMessageSenderId?: string | null;
  lastMessageSenderName?: string;
  /** uids that removed this chat from their list (reset when a new message arrives). */
  hiddenBy?: string[];
  /** Per-user delivery/read watermarks, keyed by uid. */
  readState?: Record<string, ReadReceipt>;
  /** Per-user unread message counters, keyed by uid. */
  unread?: Record<string, number>;
  /** Latest rename / removal / leave in a group. */
  groupActivity?: GroupActivity;
  /** Ids of the pinned messages, oldest pin first, at most 3 (utils/pins.ts). */
  pinned?: string[];
  /** Present while a group call is in progress (groups only). */
  activeCall?: ActiveGroupCall;
  createdAt: FirestoreTime;
}

// ---------- Per-user private settings (users/{uid}/private/settings) ----------
export interface UserSettings {
  mutedChats: string[];
  notificationsEnabled: boolean;
  expoPushTokens: string[];
  /** The devices (a subset of expoPushTokens) whose build can ring and show the call screen while SYPH is closed. */
  closedAlertTokens?: string[];
}

// ---------- Calls (calls/{callId}) ----------
export type CallType = 'audio' | 'video';

export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'cancelled' | 'missed' | 'ended';

/** A WebRTC session description as stored in Firestore. */
export interface SessionDescriptionData {
  type: 'offer' | 'answer';
  sdp: string;
}

export interface Call {
  id: string;
  conversationId: string;
  callerId: string;
  callerName: string;
  calleeId: string;
  calleeName: string;
  /** [callerId, calleeId]; used by queries and security rules. */
  participantIds: string[];
  type: CallType;
  status: CallStatus;
  offer?: SessionDescriptionData;
  answer?: SessionDescriptionData;
  createdAt: FirestoreTime;
  answeredAt?: FirestoreTime;
  endedAt?: FirestoreTime;
  endedBy?: string;
  /** Set when the call ended because people were added: the group chat the call carried on in. */
  movedTo?: string;
}

/** One trickled ICE candidate (calls/{callId}/candidates/{id}). */
export interface CallCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
}
