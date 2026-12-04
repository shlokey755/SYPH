/**
 * tabFade.ts
 * The numbers behind how a tab switch looks: the new tab fades in over the old one, easing in and out. No React and no
 * animation code, so plain Node can test it. The animation itself is set up in hooks/useTabFade.ts.
 *
 * The tab navigator gives every tab a "distance from the shown tab" while it animates: 0 for the tab on screen, and 1 (or -1,
 * for a tab to the left) for one that is completely away. It moves the old tab from 0 to 1 and the new one from 1 to 0 at the
 * same time, over the same eased curve. A plain cross-fade (opacity = 1 - distance) would show both tabs half see-through in
 * the middle and let the background shine through, which looks like a flash. Here the new tab rises quickly while the old one
 * holds on to its opacity for longer, so the two together always cover the background.
 */

/** How long a tab switch takes (ms). Long enough to read as a fade, short enough that a swipe never feels slow. */
export const TAB_FADE_MS = 280;

/** How many straight pieces the curve is cut into for the animation library (it only draws straight pieces). */
const FADE_STEPS = 10;

/** Opacity of a tab at this distance from the shown one: 1 when it is the shown tab, 0 when it is completely away. */
export function tabFadeOpacity(distance: number): number {
  if (!Number.isFinite(distance)) return 0;
  const away = Math.min(1, Math.abs(distance));
  return 1 - away * away;
}

/** The curve as the two lists the animation library's interpolation takes, from distance -1 to 1 in equal steps. */
export function tabFadeStops(): { inputRange: number[]; outputRange: number[] } {
  const inputRange: number[] = [];
  const outputRange: number[] = [];
  for (let step = -FADE_STEPS; step <= FADE_STEPS; step += 1) {
    const distance = step / FADE_STEPS;
    inputRange.push(distance);
    outputRange.push(tabFadeOpacity(distance));
  }
  return { inputRange, outputRange };
}
