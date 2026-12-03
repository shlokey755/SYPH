/**
 * useTabSwipe.ts
 * Swipe sideways anywhere on a tab screen to move to the next or previous tab (the tab bar still works as before).
 * Gives back `panHandlers` for the screen's wrapping view.
 *
 * Uses React Native's own PanResponder, so it needs no extra package and ships as an update. A swipe is claimed only when it
 * is clearly sideways (utils/tabSwipe.ts), so scrolling up and down, tapping and long-pressing work as before. It is claimed in
 * the capture phase, ahead of whatever is under the finger (as the swipe-to-reply does): a button or list row touched at the
 * start of a swipe is cancelled and the swipe goes ahead, while a part that is handling a drag (the colour wheel, a slider)
 * keeps it, because those refuse to give a touch up.
 */

import { useRef } from 'react';
import { Keyboard, PanResponder } from 'react-native';
import { adjacentTab, shouldClaimTabSwipe, tabSwipeTriggers } from '../utils/tabSwipe';

/** `current` is this screen's tab name; `go` switches to another tab by name. */
export function useTabSwipe(current: string, go: (tab: string) => void) {
  // The responder is created once; these refs let it see the latest values.
  const currentRef = useRef(current);
  currentRef.current = current;
  const goRef = useRef(go);
  goRef.current = go;
  // PanResponder counts a gesture's distance from the moment it is claimed, so the few pixels travelled before the claim are
  // kept here and added back: the thresholds then mean how far the finger really moved.
  const claimed = useRef({ dx: 0, dy: 0 });

  return useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, g) => {
        if (!shouldClaimTabSwipe(g.dx, g.dy)) return false;
        claimed.current = { dx: g.dx, dy: g.dy };
        return true;
      },
      onPanResponderRelease: (_, g) => {
        const dx = g.dx + claimed.current.dx;
        const dy = g.dy + claimed.current.dy;
        if (!tabSwipeTriggers(dx, dy, g.vx)) return;
        const next = adjacentTab(currentRef.current, dx);
        if (!next) return;
        Keyboard.dismiss();
        goRef.current(next);
      },
      // Once it is a swipe, a list underneath does not get to take it over.
      onPanResponderTerminationRequest: () => false,
    })
  ).current.panHandlers;
}
