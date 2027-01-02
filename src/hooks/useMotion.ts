/**
 * useMotion.ts
 * How the app reads the animation style (Me tab > Animations). `useMotion()` gives the current state and the setter; the other
 * hooks turn the style into what one kind of part needs: how a screen opens, how a pop-up opens. The numbers and names are in
 * utils/motionSettings.ts, the stored choice in services/motionStore.ts.
 *
 * Nothing plays ('none') while the phone's "remove animations" setting is on. Phone only: useMotion.web.ts has the same exports for
 * the browser version, where nothing moves any differently than it always did.
 */

import { useSyncExternalStore } from 'react';
import { MotionState, getMotion, setMotionStyle, subscribeMotion } from '../services/motionStore';
import {
  DEFAULT_MOTION,
  MotionStyle,
  ModalAnimation,
  PlayedMotion,
  StackAnimation,
  callScreenAnimation,
  modalAnimation,
  screenAnimation,
} from '../utils/motionSettings';

const DEFAULT_STATE: MotionState = { chosen: DEFAULT_MOTION, reduced: false, style: DEFAULT_MOTION };

/** The current style and the setter. `style` is what plays; `chosen` is what the person picked (they differ while the phone removes animations). */
export function useMotion(): MotionState & { setStyle: (style: MotionStyle) => void } {
  const state = useSyncExternalStore(subscribeMotion, getMotion, () => DEFAULT_STATE);
  return { ...state, setStyle: setMotionStyle };
}

/** Just the style that plays, for parts that only need to know how to move. */
export function useMotionStyle(): PlayedMotion {
  return useSyncExternalStore(subscribeMotion, () => getMotion().style, () => DEFAULT_MOTION);
}

/** How a screen opens (a chat, a profile). */
export function useScreenAnimation(): StackAnimation {
  return screenAnimation(useMotionStyle());
}

/** How the call screens open. */
export function useCallScreenAnimation(): StackAnimation {
  return callScreenAnimation(useMotionStyle());
}

/** How a pop-up opens: `original` is what that pop-up did before animation styles existed, and what Standard keeps. */
export function useModalAnimation(original: 'fade' | 'slide'): ModalAnimation {
  return modalAnimation(useMotionStyle(), original);
}
