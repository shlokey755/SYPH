/**
 * reactions.ts
 * Emoji reactions on messages: the choices, the rules and the grouping. No React, no Firebase, so plain Node can test it.
 *
 * Each person can leave one reaction on a message. They are stored on the message as a map from the person's uid to their
 * emoji (`reactions: { uid: '👍' }`), so a person's reaction can be set, changed or removed with one small write that touches
 * nobody else's. firestore.rules lets a member change only their own key.
 */

/** The six on the panel that opens when a message is held. */
export const QUICK_REACTIONS: readonly string[] = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

/** The rest, shown when the panel's "+" is tapped. */
export const MORE_REACTIONS: readonly string[] = [
  '😀', '😁', '🤣', '😊', '😍', '😘', '😎', '🤔',
  '😅', '😉', '🙂', '🥹', '🥰', '😭', '😡', '🤯',
  '🔥', '🎉', '👏', '🙌', '💯', '👀', '💔', '✨',
  '👎', '🤝', '💪', '🤷', '😴', '🤮', '🥳', '😬',
];

/** The longest an emoji may be (some are several characters joined together). firestore.rules uses the same limit. */
export const MAX_REACTION_LENGTH = 16;

/** uid -> emoji. */
export type Reactions = Record<string, string>;

/** Whether this can be stored as a reaction: some text, no longer than the limit, and no spaces or line breaks. */
export function isValidReaction(emoji: unknown): emoji is string {
  return typeof emoji === 'string' && emoji.length > 0 && emoji.length <= MAX_REACTION_LENGTH && !/\s/.test(emoji);
}

/** The reactions a message document holds, keeping only well-formed entries (anything else is ignored). */
export function cleanReactions(raw: unknown): Reactions | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Reactions = {};
  for (const [uid, emoji] of Object.entries(raw as Record<string, unknown>)) {
    if (uid && isValidReaction(emoji)) out[uid] = emoji;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** True when two reaction maps hold the same entries (the order of keys does not matter). */
export function sameReactions(a: Reactions | undefined, b: Reactions | undefined): boolean {
  const ka = Object.keys(a ?? {});
  const kb = Object.keys(b ?? {});
  if (ka.length !== kb.length) return false;
  return ka.every((uid) => a![uid] === b?.[uid]);
}

/** What happens to a person's reaction when they pick `picked` and they had `current`: the same one again removes it (null). */
export function nextReaction(current: string | undefined, picked: string): string | null {
  if (!isValidReaction(picked)) return current ?? null;
  return current === picked ? null : picked;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  /** I reacted with this one. */
  mine: boolean;
  /** Who, in a stable order. */
  uids: string[];
}

const ORDER = [...QUICK_REACTIONS, ...MORE_REACTIONS];

/** The chips under a message: one per emoji with how many people used it, most used first, ties in panel order. */
export function summarizeReactions(reactions: Reactions | undefined, myUid?: string): ReactionSummary[] {
  const byEmoji = new Map<string, string[]>();
  for (const uid of Object.keys(reactions ?? {}).sort()) {
    const emoji = reactions![uid];
    const list = byEmoji.get(emoji);
    if (list) list.push(uid);
    else byEmoji.set(emoji, [uid]);
  }
  const rank = (emoji: string) => {
    const i = ORDER.indexOf(emoji);
    return i < 0 ? ORDER.length : i;
  };
  return [...byEmoji.entries()]
    .map(([emoji, uids]) => ({ emoji, count: uids.length, mine: !!myUid && uids.includes(myUid), uids }))
    .sort((a, b) => b.count - a.count || rank(a.emoji) - rank(b.emoji) || a.emoji.localeCompare(b.emoji));
}

/** What a screen reader says for a chip, for example "👍 from 2 people, including you. Tap to remove yours". */
export function reactionLabel(summary: ReactionSummary): string {
  const people = summary.count === 1 ? '1 person' : `${summary.count} people`;
  return `${summary.emoji} from ${people}${summary.mine ? ', including you' : ''}. Tap to ${summary.mine ? 'remove yours' : 'react the same'}`;
}
