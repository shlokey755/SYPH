/**
 * motionStore.ts
 * The animation style the person chose (Me tab > Animations, utils/motionSettings.ts) and whether the phone's own "remove
 * animations" setting is on, kept on this phone.
 *
 * A module-level store (not React state) so every part of the app (the stack, the tabs, pop-ups, lists, text boxes) reads the
 * same value without a provider, and non-React code can read it too. Screens subscribe with `useMotion` (hooks/useMotion.ts).
 * The choice is not on the profile: how things move is a matter of the phone in the hand, like the sounds.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { AccessibilityInfo } from 'react-native';
import { DEFAULT_MOTION, MotionStyle, PlayedMotion, effectiveMotion, normalizeMotion } from '../utils/motionSettings';

const STORAGE_KEY = 'syph.motion';

export interface MotionState {
  /** What the person picked in the Me tab. */
  chosen: MotionStyle;
  /** The phone's "remove animations" setting. */
  reduced: boolean;
  /** What actually plays: nothing ('none') while the phone removes animations, otherwise what was picked. */
  style: PlayedMotion;
}

const stateOf = (chosen: MotionStyle, reduced: boolean): MotionState => ({
  chosen,
  reduced,
  style: effectiveMotion(chosen, reduced),
});

let state: MotionState = stateOf(DEFAULT_MOTION, false);
/** True once the person changed something, so a slow load of the saved copy can never overwrite their change. */
let touched = false;
const listeners = new Set<() => void>();

const publish = (next: MotionState) => {
  state = next;
  listeners.forEach((listener) => listener());
};

export const subscribeMotion = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The current state, for code that is not a component. The same object is returned until something changes. */
export const getMotion = (): MotionState => state;

/** Picks a style and saves it. */
export function setMotionStyle(style: MotionStyle): void {
  touched = true;
  const chosen = normalizeMotion(style);
  if (chosen !== state.chosen) publish(stateOf(chosen, state.reduced));
  AsyncStorage.setItem(STORAGE_KEY, chosen).catch((error: unknown) =>
    console.warn('Could not save the animation style:', error instanceof Error ? error.message : error)
  );
}

const setReduced = (reduced: boolean) => {
  if (reduced !== state.reduced) publish(stateOf(state.chosen, reduced));
};

// Load the saved copy and the phone's setting as soon as anything imports this file; until then (a moment) the defaults apply.
AsyncStorage.getItem(STORAGE_KEY)
  .then((saved) => {
    if (touched || !saved) return;
    const chosen = normalizeMotion(saved);
    if (chosen !== state.chosen) publish(stateOf(chosen, state.reduced));
  })
  .catch((error: unknown) => console.warn('Could not read the animation style:', error instanceof Error ? error.message : error));

AccessibilityInfo.isReduceMotionEnabled()
  .then(setReduced)
  .catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
