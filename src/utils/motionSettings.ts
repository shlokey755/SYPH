/**
 * motionSettings.ts
 * v4.0 animations: the person's choice of animation style (Me tab > Animations) and what each style means for each kind of
 * movement in the app. No React, no storage, no native code, so plain Node can test it. The stored choice and the phone's own
 * "remove animations" setting are in services/motionStore.ts (read with hooks/useMotion.ts); the fade of a tab switch is in
 * utils/tabFade.ts and is set up in hooks/useTabMotion.ts.
 *
 * Kinds of movement ("channels"):
 *   screens    A screen opening or closing (a chat, a profile, the call screens): the navigator's own animations.
 *   modals     A pop-up or sheet opening: Android's Modal only knows none, fade and slide.
 *   tabs       Switching between Chat, Me and Add (utils/tabFade.ts).
 *   entrances  Something appearing on a screen: search results, profile rows, new messages, the preview in the Me tab.
 *   focus      A text box being tapped (the keyboard opening).
 *   press      A button being pressed.
 * A style that the platform cannot do for a channel falls back to the nearest one it can (for example Zoom has no native
 * screen animation, so a screen fades). Standard changes nothing: every part keeps the animation it had before v4.0.
 */

export const MOTION_STYLES = ['default', 'fade', 'slide', 'slide_up', 'rise', 'push', 'zoom', 'flip'] as const;
/** A style the person can pick. */
export type MotionStyle = (typeof MOTION_STYLES)[number];
/** What can play: a picked style, or nothing ('none': the phone's "remove animations" setting, or a browser). Not a choice in the app. */
export type PlayedMotion = MotionStyle | 'none';
export const PLAYED_MOTIONS: readonly PlayedMotion[] = [...MOTION_STYLES, 'none'];

export const DEFAULT_MOTION: MotionStyle = 'default';

export interface MotionStyleInfo {
  id: MotionStyle;
  label: string;
  description: string;
}

/** The styles as the Me tab lists them, in order. */
export const MOTION_STYLE_INFO: readonly MotionStyleInfo[] = [
  { id: 'default', label: 'Standard', description: "Your phone's usual transitions" },
  { id: 'fade', label: 'Fade', description: 'Screens and tabs cross-fade' },
  { id: 'slide', label: 'Slide', description: 'New screens slide in from the right' },
  { id: 'slide_up', label: 'Slide up', description: 'New screens slide up from the bottom' },
  { id: 'rise', label: 'Rise', description: 'New screens fade in while rising' },
  { id: 'push', label: 'Push', description: 'A short slide with a fade' },
  { id: 'zoom', label: 'Zoom', description: 'Tabs, lists and buttons grow in; screens fade' },
  { id: 'flip', label: 'Flip', description: 'Screens flip over' },
];

/** Reads a saved choice. Anything missing or not one of the styles (a damaged save, or the "Off" of v4.0) is Standard. */
export function normalizeMotion(raw: unknown): MotionStyle {
  return typeof raw === 'string' && (MOTION_STYLES as readonly string[]).includes(raw) ? (raw as MotionStyle) : DEFAULT_MOTION;
}

/** What actually plays: nothing at all while the phone's "remove animations" setting is on, whatever was chosen. */
export function effectiveMotion(style: MotionStyle, phoneReducesMotion: boolean): PlayedMotion {
  return phoneReducesMotion ? 'none' : style;
}

// --- Screens --------------------------------------------------------------------------------------------------------------

/** The names the phone's native stack navigator knows (react-native-screens). */
export type StackAnimation =
  | 'default'
  | 'fade'
  | 'fade_from_bottom'
  | 'flip'
  | 'none'
  | 'simple_push'
  | 'slide_from_bottom'
  | 'slide_from_right'
  | 'slide_from_left'
  | 'ios_from_right'
  | 'ios_from_left';

const SCREEN: Record<PlayedMotion, StackAnimation> = {
  default: 'default',
  fade: 'fade',
  slide: 'slide_from_right',
  slide_up: 'slide_from_bottom',
  rise: 'fade_from_bottom',
  push: 'simple_push',
  zoom: 'fade', // no native zoom for a whole screen
  flip: 'flip',
  none: 'none',
};

/** How a screen opens (a chat, a contact's profile, and so on). */
export function screenAnimation(style: PlayedMotion): StackAnimation {
  return SCREEN[style];
}

/** How the call screens open: from the bottom as before, unless another style was chosen. */
export function callScreenAnimation(style: PlayedMotion): StackAnimation {
  return style === 'default' ? 'slide_from_bottom' : SCREEN[style];
}

// --- Pop-ups and sheets ---------------------------------------------------------------------------------------------------

export type ModalAnimation = 'none' | 'fade' | 'slide';

const MODAL: Record<Exclude<PlayedMotion, 'default'>, ModalAnimation> = {
  fade: 'fade',
  slide: 'slide',
  slide_up: 'slide',
  rise: 'slide',
  push: 'slide',
  zoom: 'fade',
  flip: 'fade',
  none: 'none',
};

/** How a pop-up opens. `original` is what that pop-up used before v4.0 and what Standard keeps. */
export function modalAnimation(style: PlayedMotion, original: 'fade' | 'slide'): ModalAnimation {
  return style === 'default' ? original : MODAL[style];
}

// --- Things appearing on a screen -----------------------------------------------------------------------------------------

/** Where something starts, before it settles into place while it fades in. Distances are in points, the turn in degrees. */
export interface EntranceSpec {
  fromX: number;
  fromY: number;
  fromScale: number;
  fromRotateX: number;
}

const ENTRANCE: Record<MotionStyle, EntranceSpec> = {
  default: { fromX: 0, fromY: 14, fromScale: 1, fromRotateX: 0 },
  fade: { fromX: 0, fromY: 0, fromScale: 1, fromRotateX: 0 },
  slide: { fromX: 32, fromY: 0, fromScale: 1, fromRotateX: 0 },
  slide_up: { fromX: 0, fromY: 36, fromScale: 1, fromRotateX: 0 },
  rise: { fromX: 0, fromY: 18, fromScale: 0.98, fromRotateX: 0 },
  push: { fromX: 18, fromY: 0, fromScale: 1, fromRotateX: 0 },
  zoom: { fromX: 0, fromY: 0, fromScale: 0.88, fromRotateX: 0 },
  flip: { fromX: 0, fromY: 0, fromScale: 1, fromRotateX: 70 },
};

/** How something appears; null when it should simply be there (nothing plays). */
export function entranceSpec(style: PlayedMotion): EntranceSpec | null {
  return style === 'none' ? null : ENTRANCE[style];
}

/** How long something takes to appear (ms). */
export const ENTRANCE_MS = 260;
/** The gap between one item and the next in a list (ms), for the first few items. */
export const ENTRANCE_STAGGER_MS = 45;
/** After this many items the rest appear together with the last one, so a long list never makes anyone wait. */
export const ENTRANCE_STAGGER_ITEMS = 8;

/** How long the item at this position of a list waits before it appears (ms). */
export function entranceDelay(index: number): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  return Math.min(Math.floor(index), ENTRANCE_STAGGER_ITEMS) * ENTRANCE_STAGGER_MS;
}

// --- Text boxes and buttons -----------------------------------------------------------------------------------------------

/** How long the highlight of a tapped text box takes (ms). */
export const FOCUS_MS = 180;

/**
 * What a text box does when it is tapped: it grows a little for as long as it has the keyboard (`scale`), or, for Fade, it
 * lights up with a quick fade-in (`flash`). 1 and false is nothing.
 */
export interface FocusSpec {
  scale: number;
  flash: boolean;
}

export function focusSpec(style: PlayedMotion): FocusSpec {
  switch (style) {
    case 'none':
      return { scale: 1, flash: false };
    case 'fade':
      return { scale: 1, flash: true };
    case 'zoom':
      return { scale: 1.03, flash: false };
    case 'default':
      return { scale: 1.01, flash: false };
    default:
      return { scale: 1.015, flash: false };
  }
}

/** How faint a text box starts when it flashes (Fade). */
export const FOCUS_FLASH_FROM = 0.55;

/** How small a button gets while pressed. 1 is not at all (it only changes its opacity then). */
export function pressScale(style: PlayedMotion): number {
  switch (style) {
    case 'none':
    case 'fade':
      return 1;
    case 'zoom':
      return 0.94;
    case 'flip':
      return 0.96;
    default:
      return 0.97;
  }
}

// --- Switching tabs -------------------------------------------------------------------------------------------------------

/**
 * What a tab does besides fading (utils/tabFade.ts has the fade), at a distance of one full step away from the shown tab.
 * `translateX` is per signed distance (a tab on the right starts on the right), `translateY` and the others are the same for a tab
 * on either side. Zero and 1 mean "none".
 */
export interface TabSceneSpec {
  translateX: number;
  translateY: number;
  /** The size of a tab that is completely away. */
  scale: number;
  /** Degrees of turn around the vertical axis, per signed distance. */
  rotateY: number;
}

const TAB_PLAIN: TabSceneSpec = { translateX: 0, translateY: 0, scale: 1, rotateY: 0 };

const TAB: Record<MotionStyle, TabSceneSpec> = {
  default: TAB_PLAIN, // the cross-fade of v3.x
  fade: TAB_PLAIN,
  slide: { ...TAB_PLAIN, translateX: 64 },
  slide_up: { ...TAB_PLAIN, translateY: 48 },
  rise: { ...TAB_PLAIN, translateY: 18, scale: 0.98 },
  push: { ...TAB_PLAIN, translateX: 28 },
  zoom: { ...TAB_PLAIN, scale: 0.92 },
  flip: { ...TAB_PLAIN, rotateY: 55 },
};

/** The movement of a tab switch; null when nothing plays (the tabs just switch). */
export function tabSceneSpec(style: PlayedMotion): TabSceneSpec | null {
  return style === 'none' ? null : TAB[style];
}
