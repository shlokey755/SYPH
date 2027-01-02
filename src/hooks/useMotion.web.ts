/**
 * useMotion.web.ts
 * Animation styles in a browser: none. Nothing is chosen, stored or read, and every part moves exactly as it always did there
 * (the browser version has its own look and its own layouts, docs/PARCHMENT.md). `style` is 'none', so the shared parts that fade
 * or slide things in (utils/motionSettings.ts) simply show them, and the stack and the pop-ups keep their usual animation.
 * It exports what useMotion.ts exports (tests/unit/motionSettings.test.ts checks it). A phone never loads this file.
 */

import type { MotionState } from '../services/motionStore';
import type { ModalAnimation, MotionStyle, PlayedMotion, StackAnimation } from '../utils/motionSettings';

const NO_MOTION: MotionState & { setStyle: (style: MotionStyle) => void } = {
  chosen: 'default',
  reduced: false,
  style: 'none',
  setStyle: () => {},
};

export function useMotion() {
  return NO_MOTION;
}

export function useMotionStyle(): PlayedMotion {
  return 'none';
}

export function useScreenAnimation(): StackAnimation {
  return 'default';
}

export function useCallScreenAnimation(): StackAnimation {
  return 'slide_from_bottom';
}

export function useModalAnimation(original: 'fade' | 'slide'): ModalAnimation {
  return original;
}
