/**
 * useTabFade.ts
 * The options that make the tab navigator fade from one tab to the next (app/(tabs)/_layout.tsx), for a swipe and for a tap on
 * the tab bar alike: the new tab fades in over the old one over TAB_FADE_MS, easing in and out. The curve is in utils/tabFade.ts.
 * The fade runs on the phone's native animation thread (the navigator asks for it), so a busy screen does not make it stutter.
 * With the phone's "remove animations" setting on, tabs switch instantly as before.
 * Phone only: the browser version has its own layout.
 */

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { TAB_FADE_MS, tabFadeStops } from '../utils/tabFade';

const STOPS = tabFadeStops();

/** The style of one tab while the switch runs. `progress` is that tab's distance from the shown one (-1 to 1, see utils/tabFade). */
const fadeScene = ({ current }: { current: { progress: Animated.Value } }) => ({
  sceneStyle: {
    opacity: current.progress.interpolate({
      inputRange: STOPS.inputRange,
      outputRange: STOPS.outputRange,
      extrapolate: 'clamp',
    }),
  },
});

const FADE = {
  animation: 'fade' as const,
  transitionSpec: {
    animation: 'timing' as const,
    config: { duration: TAB_FADE_MS, easing: Easing.inOut(Easing.ease) },
  },
  sceneStyleInterpolator: fadeScene,
};

const INSTANT = { animation: 'none' as const };

export function useTabFade() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => {
        if (alive) setReduced(on);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      subscription?.remove?.();
    };
  }, []);

  return reduced ? INSTANT : FADE;
}
