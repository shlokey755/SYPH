/**
 * screenShare.ts
 * The rules of screen sharing and "take control" on SYPH web. Pure logic, unit tested in Node, no browser in here.
 *
 * Two people (or a group) in a call can share a screen. While one person shares, another can ask to control it. Control is
 * only ever a remote pointer inside the sharer's own SYPH tab (move, click, scroll): a web page cannot press keys or move the
 * mouse in other apps, and this feature never sends keystrokes. The sharer must say yes, sees who is controlling, and can end it
 * at any time.
 *
 * The messages travel over a data channel next to the call's own connection (services/rtcShareLink.ts), so every message from
 * the other side is untrusted input: `parseShareMessage` rebuilds each one from known fields and refuses anything else.
 */

/** Longest message accepted, in characters. A session description is a few thousand; this leaves room and stops floods. */
export const MAX_MESSAGE_CHARS = 60_000;

/** How long a request for control waits for an answer before it is dropped, on both sides. */
export const ASK_TIMEOUT_MS = 30_000;

/** The most pointer messages one controller may send per second; the rest are dropped. A mouse moves much slower than this. */
export const MAX_POINTER_PER_SECOND = 90;

/** The most clicks per second a controller may make. */
export const MAX_CLICKS_PER_SECOND = 8;

/** Most keys a controller can send in a second (fast typing is about 15; this leaves room for key repeat). */
export const MAX_KEYS_PER_SECOND = 40;

/** The keys that are not a character but do something. Anything else must be one character. */
export const NAMED_KEYS = [
  'Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End',
] as const;

/** Whether `key` (a KeyboardEvent's `key`) is one the controller may send: a single typed character or a named key. */
export function isSendableKey(key: unknown): key is string {
  if (typeof key !== 'string') return false;
  if ((NAMED_KEYS as readonly string[]).includes(key)) return true;
  // one character (a surrogate pair, such as an emoji, counts as one), and not a control character
  return [...key].length === 1 && !/[\u0000-\u001f\u007f]/.test(key);
}

export interface SdpDescription {
  type: 'offer' | 'answer';
  sdp: string;
}

export type DenyReason = 'declined' | 'busy' | 'unavailable';

export type PointerKind = 'move' | 'click' | 'wheel';

export type ShareMessage =
  /**
   * "This SYPH can share screens." Both sides say it when the channel opens. A negotiated channel reports itself open as soon as the
   * connection is up, even when the other person's page has none of this code (an older version, a stale cached copy), so the
   * channel being open proves nothing: the share button waits for this.
   */
  | { t: 'hi' }
  /** "Your screen with this id is now showing here." Without it the sharer is told that it did not arrive. */
  | { t: 'seen'; id: string }
  /** Renegotiation of the call connection while it is running (a screen track added or removed). */
  | { t: 'sdp'; d: SdpDescription }
  /** "I am sharing the stream with this id" (`controllable`: it is this SYPH tab, so control can be allowed). */
  | { t: 'share'; on: true; id: string; controllable: boolean }
  | { t: 'share'; on: false; id: string }
  /** Viewer asks to control. Sharer answers with `allow` or `deny`. Either side can `end` control. */
  | { t: 'ask' }
  | { t: 'allow' }
  | { t: 'deny'; why: DenyReason }
  | { t: 'end' }
  /** Pointer position as a fraction (0 to 1) of the shared picture; `dx` / `dy` are scroll amounts for `wheel`. */
  | { t: 'ptr'; k: PointerKind; x: number; y: number; dx: number; dy: number }
  /** A key the controller pressed: one typed character, or one of NAMED_KEYS. No shortcuts (Ctrl, Alt, Meta) are ever sent. */
  | { t: 'key'; key: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFraction = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

/** Scroll amounts are clamped, not refused, so a fast wheel still scrolls. */
const WHEEL_LIMIT = 2000;
const clampWheel = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(-WHEEL_LIMIT, Math.min(WHEEL_LIMIT, value)) : 0;

/**
 * Reads one message from the other side. Returns a fresh object holding only the known fields, or null for anything that is
 * not exactly one of the messages above (bad JSON, unknown type, wrong field types, numbers out of range, too long).
 */
export function parseShareMessage(raw: unknown): ShareMessage | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_MESSAGE_CHARS) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) || typeof value.t !== 'string') return null;

  switch (value.t) {
    case 'sdp': {
      const d = value.d;
      if (!isRecord(d) || (d.type !== 'offer' && d.type !== 'answer')) return null;
      if (typeof d.sdp !== 'string' || d.sdp.length === 0) return null;
      return { t: 'sdp', d: { type: d.type, sdp: d.sdp } };
    }
    case 'share': {
      if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 128) return null;
      if (value.on === true) return { t: 'share', on: true, id: value.id, controllable: value.controllable === true };
      if (value.on === false) return { t: 'share', on: false, id: value.id };
      return null;
    }
    case 'hi':
      return { t: 'hi' };
    case 'seen':
      return typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 128 ? { t: 'seen', id: value.id } : null;
    case 'ask':
      return { t: 'ask' };
    case 'allow':
      return { t: 'allow' };
    case 'end':
      return { t: 'end' };
    case 'deny': {
      const why: DenyReason = value.why === 'busy' || value.why === 'unavailable' ? value.why : 'declined';
      return { t: 'deny', why };
    }
    case 'ptr': {
      if (value.k !== 'move' && value.k !== 'click' && value.k !== 'wheel') return null;
      if (!isFraction(value.x) || !isFraction(value.y)) return null;
      return { t: 'ptr', k: value.k, x: value.x, y: value.y, dx: clampWheel(value.dx), dy: clampWheel(value.dy) };
    }
    case 'key':
      return isSendableKey(value.key) ? { t: 'key', key: value.key } : null;
    default:
      return null;
  }
}

export const encodeShareMessage = (message: ShareMessage): string => JSON.stringify(message);

// ---------- who controls whom ----------

/** One person's view of control. Everything but `none` names the other person (`peer` is their id in this call). */
export type ControlState =
  | { kind: 'none' }
  /** I asked to control their screen and am waiting. */
  | { kind: 'asking'; peer: string }
  /** I may control their screen. */
  | { kind: 'controlling'; peer: string }
  /** They asked to control my screen and I have not answered. */
  | { kind: 'incoming'; peer: string }
  /** They control my screen. */
  | { kind: 'controlled'; peer: string };

export const NO_CONTROL: ControlState = { kind: 'none' };

/** The person on the other end of the current control, if any. */
export const controlPeer = (state: ControlState): string | null => (state.kind === 'none' ? null : state.peer);

/**
 * What the sharer does with a request. Control is offered only while sharing this tab, and to one person at a time.
 * Returns the new state, or the reason to refuse.
 */
export function onAsk(
  state: ControlState,
  from: string,
  mine: { sharing: boolean; controllable: boolean }
): { state: ControlState } | { deny: DenyReason } {
  if (!mine.sharing || !mine.controllable) return { deny: 'unavailable' };
  if (state.kind !== 'none') return { deny: 'busy' };
  return { state: { kind: 'incoming', peer: from } };
}

/** A pointer message is acted on only from the one person the sharer let in, while they are in. */
export const mayPoint = (state: ControlState, from: string): boolean => state.kind === 'controlled' && state.peer === from;

/** The answer to my request arrived. Anything from someone I did not ask, or when I did not ask, is ignored. */
export function onAnswer(state: ControlState, from: string, allowed: boolean): ControlState {
  if (state.kind !== 'asking' || state.peer !== from) return state;
  return allowed ? { kind: 'controlling', peer: from } : NO_CONTROL;
}

/** Either side ended it, or the person is gone: control with that person is over, control with others is not touched. */
export function onEnd(state: ControlState, from: string): ControlState {
  return controlPeer(state) === from ? NO_CONTROL : state;
}

// ---------- the picture ----------

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where the picture sits inside a box when it is scaled to fit and centred (`object-fit: contain`): bars on the sides or on
 * top and bottom. A picture or box with no size gives an empty box.
 */
export function containedPicture(boxWidth: number, boxHeight: number, pictureWidth: number, pictureHeight: number): Box {
  if (!(boxWidth > 0) || !(boxHeight > 0) || !(pictureWidth > 0) || !(pictureHeight > 0)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const scale = Math.min(boxWidth / pictureWidth, boxHeight / pictureHeight);
  const width = pictureWidth * scale;
  const height = pictureHeight * scale;
  return { x: (boxWidth - width) / 2, y: (boxHeight - height) / 2, width, height };
}

/** A point in the box as a fraction of the picture, or null when it falls on the bars (or the picture has no size). */
export function pictureFraction(picture: Box, x: number, y: number): { x: number; y: number } | null {
  if (!(picture.width > 0) || !(picture.height > 0)) return null;
  const fx = (x - picture.x) / picture.width;
  const fy = (y - picture.y) / picture.height;
  return fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1 ? { x: fx, y: fy } : null;
}

/** A fraction of the shared picture as a pixel position in a window `width` by `height`, kept inside it. */
export function windowPoint(fraction: { x: number; y: number }, width: number, height: number): { x: number; y: number } {
  const clamp = (value: number, size: number) => Math.min(Math.max(0, size - 1), Math.max(0, value));
  return { x: clamp(fraction.x * width, width), y: clamp(fraction.y * height, height) };
}

// ---------- limits ----------

/** Allows at most `limit` events in any one second; the clock is passed in so it can be tested. */
export function createRateLimiter(limit: number, now: () => number = Date.now) {
  let windowStart = 0;
  let count = 0;
  return (): boolean => {
    const t = now();
    if (t - windowStart >= 1000) {
      windowStart = t;
      count = 0;
    }
    count += 1;
    return count <= limit;
  };
}
