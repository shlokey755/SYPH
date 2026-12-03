/**
 * tabSwipe.ts
 * The numbers and rules behind "swipe left or right to switch tabs". No React, no gesture code, so plain Node can test it.
 *
 *   - `shouldClaimTabSwipe`  when a finger movement is a clear sideways swipe (and not scrolling a list up or down)
 *   - `tabSwipeTriggers`     whether letting go here switches tab (a long enough drag, or a short quick flick)
 *   - `adjacentTab`          which tab a swipe leads to: swiping left goes to the next tab, right to the previous one
 *
 * The tabs are in the order they sit in the tab bar. There is no wrap-around: swiping right on the first tab or left on the
 * last one does nothing.
 */

/** The tabs, left to right as in the tab bar (these are the route names in app/(tabs)). */
export const TAB_ORDER = ['index', 'me', 'add'] as const;
export type TabName = (typeof TAB_ORDER)[number];

/** Sideways movement (px) before a swipe is claimed, so a tap or a long-press is never taken for one. */
export const TAB_SWIPE_START = 16;
/** A swipe must be this many times more sideways than up or down, so scrolling a list is left alone. */
export const TAB_SWIPE_DOMINANCE = 2;
/** Letting go after dragging this far (px) switches tab. */
export const TAB_SWIPE_TRIGGER = 56;
/** A quick flick needs only this far (px)... */
export const TAB_SWIPE_FLICK_DISTANCE = 28;
/** ...at this speed or more (px per millisecond). */
export const TAB_SWIPE_FLICK_SPEED = 0.5;

/** A swipe to either side that is clearly more sideways than up or down. */
export const shouldClaimTabSwipe = (dx: number, dy: number): boolean =>
  Math.abs(dx) > TAB_SWIPE_START && Math.abs(dx) > Math.abs(dy) * TAB_SWIPE_DOMINANCE;

/**
 * Whether letting go switches tab. `dx` and `dy` are how far the finger moved in total, `vx` its sideways speed (px per
 * millisecond, either sign). The finger must also have ended up more sideways than up or down.
 */
export function tabSwipeTriggers(dx: number, dy: number, vx: number): boolean {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(vx)) return false;
  const far = Math.abs(dx);
  if (far <= Math.abs(dy)) return false;
  return far >= TAB_SWIPE_TRIGGER || (far >= TAB_SWIPE_FLICK_DISTANCE && Math.abs(vx) >= TAB_SWIPE_FLICK_SPEED);
}

/**
 * The tab a swipe leads to from `current`, or null when there is none (an end of the row, a tab not in the list, or no movement).
 * A finger moving left (negative `dx`) brings in the tab on the right, like turning a page.
 */
export function adjacentTab(current: string, dx: number): TabName | null {
  const index = (TAB_ORDER as readonly string[]).indexOf(current);
  if (index < 0 || !Number.isFinite(dx) || dx === 0) return null;
  return TAB_ORDER[index + (dx < 0 ? 1 : -1)] ?? null;
}
