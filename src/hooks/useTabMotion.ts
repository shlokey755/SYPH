/**
 * useTabMotion.ts
 * The options that make the tab navigator move from one tab to the next (app/(tabs)/_layout.tsx), for a swipe and for a tap on
 * the tab bar alike. The new tab fades in over the old one over TAB_FADE_MS, easing in and out, and the animation style chosen in
 * the Me tab adds its own movement on top: sliding, rising, zooming or flipping (utils/motionSettings.ts, tabSceneSpec).
 * Standard and Fade are the plain fade. The curve of the fade is in utils/tabFade.ts.
 * It runs on the phone's native animation thread (the navigator asks for it), so a busy screen does not make it stutter.
 * With Off chosen, or the phone's "remove animations" setting on, tabs switch instantly.
 * Phone only: the browser version has its own layout.
 */

import { Animated, Easing, ViewStyle } from 'react-native';
import { MOTION_STYLES, MotionStyle, TabSceneSpec, tabSceneSpec } from '../utils/motionSettings';
import { TAB_FADE_MS, tabFadeStops } from '../utils/tabFade';
import { useMotionStyle } from './useMotion';

const STOPS = tabFadeStops();
/** A tab is at -1 (completely away to one side), 0 (shown) or 1 (completely away to the other). */
const ENDS = [-1, 0, 1];
/** How far the camera is from the page while a flip turns it (points), so the turn looks like a turn and not a squash. */
const PERSPECTIVE = 900;

/** A tab's progress while the switch runs: its distance from the shown tab (-1 to 1, see utils/tabFade). */
type Progress = Animated.Value;

const between = (progress: Progress, outputRange: number[] | string[]) =>
  progress.interpolate({ inputRange: ENDS, outputRange, extrapolate: 'clamp' });

/** The animation library's own type for a list of animated transforms. */
type SceneTransform = NonNullable<Animated.WithAnimatedObject<ViewStyle>['transform']>;

/** The style of one tab while the switch runs: the fade, plus the movement of the chosen style. */
function sceneOf(spec: TabSceneSpec) {
  return ({ current }: { current: { progress: Progress } }) => {
    const { progress } = current;
    const transform: unknown[] = [];
    if (spec.rotateY) {
      transform.push({ perspective: PERSPECTIVE });
      transform.push({ rotateY: between(progress, [`${-spec.rotateY}deg`, '0deg', `${spec.rotateY}deg`]) });
    }
    if (spec.translateX) transform.push({ translateX: between(progress, [-spec.translateX, 0, spec.translateX]) });
    if (spec.translateY) transform.push({ translateY: between(progress, [spec.translateY, 0, spec.translateY]) });
    if (spec.scale !== 1) transform.push({ scale: between(progress, [spec.scale, 1, spec.scale]) });
    return {
      sceneStyle: {
        opacity: progress.interpolate({
          inputRange: STOPS.inputRange,
          outputRange: STOPS.outputRange,
          extrapolate: 'clamp',
        }),
        ...(transform.length > 0 ? { transform: transform as unknown as SceneTransform } : null),
      },
    };
  };
}

const TRANSITION = {
  animation: 'timing' as const,
  config: { duration: TAB_FADE_MS, easing: Easing.inOut(Easing.ease) },
};

const INSTANT = { animation: 'none' as const };

function optionsFor(spec: TabSceneSpec | null) {
  return spec
    ? { animation: 'fade' as const, transitionSpec: TRANSITION, sceneStyleInterpolator: sceneOf(spec) }
    : INSTANT;
}

/** One set of options per style, made once, so the navigator is handed the same object until the style changes. */
const OPTIONS = Object.fromEntries(MOTION_STYLES.map((style) => [style, optionsFor(tabSceneSpec(style))])) as Record<
  MotionStyle,
  ReturnType<typeof optionsFor>
>;

/** The tab options for the style that plays now. */
export function useTabMotion() {
  return OPTIONS[useMotionStyle()];
}
