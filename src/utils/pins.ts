/**
 * pins.ts
 * Pinned messages: the rules and the wording. No React, no Firebase, so plain Node can test it.
 *
 * A chat keeps at most MAX_PINS pinned messages, shared by everyone in it. They are stored as a list of message ids on the
 * conversation document (`pinned`), oldest pin first; the messages themselves are read from the chat. Anyone in the chat can
 * pin or unpin. firestore.rules also refuses a list longer than MAX_PINS, so two people pinning at the same moment can never
 * leave a fourth one behind.
 */

import type { MessageType } from '../types';

/** The most messages a chat can have pinned at once. */
export const MAX_PINS = 3;

/** How many characters of a pinned message the strip shows. */
export const PIN_PREVIEW_CHARS = 90;

/** The ids of the pinned messages, from whatever the conversation document holds: strings only, no repeats, at most MAX_PINS. */
export function cleanPins(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === 'string' && id.length > 0 && !out.includes(id)) out.push(id);
    if (out.length === MAX_PINS) break;
  }
  return out;
}

/** What a message needs to have for the pin rules. */
export interface PinCandidate {
  id: string;
  type: MessageType;
  deletedForEveryone: boolean;
}

/** Old photos, voice notes, videos and documents have no file behind them any more, so there is nothing to show in a pin. */
const NOT_PINNABLE: readonly MessageType[] = ['image', 'video', 'audio', 'document', 'sticker'];

/** Text (with its links), GIFs and locations can be pinned; a message that was deleted for everyone cannot. */
export function canPinMessage(message: Pick<PinCandidate, 'type' | 'deletedForEveryone'>): boolean {
  return !message.deletedForEveryone && !NOT_PINNABLE.includes(message.type);
}

export type PinCheck = { ok: true } | { ok: false; reason: 'unsupported' | 'already' | 'full' };

/** Whether this message can be pinned now, given what is pinned already. */
export function checkPin(current: readonly string[], message: PinCandidate): PinCheck {
  if (!canPinMessage(message)) return { ok: false, reason: 'unsupported' };
  if (current.includes(message.id)) return { ok: false, reason: 'already' };
  if (current.length >= MAX_PINS) return { ok: false, reason: 'full' };
  return { ok: true };
}

/** What to tell the person when a pin is refused. */
export function pinRefusal(reason: 'unsupported' | 'already' | 'full'): string {
  switch (reason) {
    case 'full':
      return `You can pin up to ${MAX_PINS} messages. Unpin one first.`;
    case 'already':
      return 'That message is already pinned.';
    default:
      return 'This message cannot be pinned.';
  }
}

/** The pinned ids that are still worth showing, in pin order (a pinned message that was deleted, or hidden by you, is skipped). */
export function visiblePins<T extends { id: string; deletedForEveryone: boolean }>(
  ids: readonly string[],
  loaded: ReadonlyMap<string, T>
): T[] {
  const out: T[] = [];
  for (const id of ids) {
    const message = loaded.get(id);
    if (message && !message.deletedForEveryone) out.push(message);
  }
  return out;
}

export type PinKind = 'text' | 'link' | 'gif' | 'location';

export interface PinPreview {
  kind: PinKind;
  /** One line for the strip. */
  label: string;
}

const LINK = /(https?:\/\/|www\.)\S+/i;

/** One line that says what a pinned message is: its text, "GIF", "Location" or "Live location". */
export function pinPreview(message: { type: MessageType; text: string; location?: { expiresAt: number; pin?: boolean } }): PinPreview {
  if (message.type === 'gif') return { kind: 'gif', label: 'GIF' };
  if (message.type === 'location') {
    const live = !!message.location && message.location.pin !== true && message.location.expiresAt > 0;
    return { kind: 'location', label: live ? 'Live location' : 'Location' };
  }
  const flat = message.text.replace(/\s+/g, ' ').trim();
  const label = flat.length > PIN_PREVIEW_CHARS ? `${flat.slice(0, PIN_PREVIEW_CHARS - 1).trimEnd()}…` : flat;
  return { kind: LINK.test(flat) ? 'link' : 'text', label: label || 'Message' };
}

/** After tapping the strip, which pinned message it shows next: the next one, and back to the first after the last. */
export function nextPinIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return (Math.max(0, Math.floor(index)) + 1) % count;
}

/** The index to show, kept inside the list when pins come and go. */
export function clampPinIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(Math.max(0, Math.floor(index)), count - 1);
}

/** How the strip names the pin it shows: "Pinned message" for one, "Pinned message 2 of 3" for several. */
export function pinHeading(index: number, count: number): string {
  return count > 1 ? `Pinned message ${clampPinIndex(index, count) + 1} of ${count}` : 'Pinned message';
}
