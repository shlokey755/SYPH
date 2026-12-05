/**
 * Entrance.tsx
 * Makes what it holds appear when it is first shown: it fades in while moving into place, the way the animation style chosen in the
 * Me tab says (utils/motionSettings.ts, entranceSpec): rising, sliding, zooming or flipping in. Give each item of a list its
 * `index` and the first few follow one another a moment apart.
 *
 * It plays once, when the item is first shown, with the style that plays at that moment; changing the style later does not replay
 * what is already on screen (give it a new `key` to play it again). With a `seenKey` it plays once per SYPH session. With Off, or the phone's "remove animations" setting on, or in a
 * browser, the item is simply there.
 */

import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleProp, ViewStyle } from 'react-native';
import { useMotionStyle } from '../hooks/useMotion';
import { ENTRANCE_MS, entranceDelay, entranceSpec } from '../utils/motionSettings';

/** How far the camera is from the item while a flip turns it, so the turn looks like a turn. */
const PERSPECTIVE = 700;

/** Items that have already appeared since SYPH opened, so one that scrolls out of a list and back in does not play again. */
const entered = new Set<string>();
const ENTERED_LIMIT = 2000;

/** Marks items as already shown, so they just appear (for example the messages a chat opens with: only new ones move in). */
export function markEntered(keys: string[]): void {
  if (entered.size + keys.length > ENTERED_LIMIT) entered.clear();
  keys.forEach((key) => entered.add(key));
}

interface Props {
  children: React.ReactNode;
  /** The item's place in a list (0 for the first), so a list appears one item after another. */
  index?: number;
  /** Names the item (its id, say): once it has appeared it never plays again, however often it is shown. Leave it out to play every time. */
  seenKey?: string;
  style?: StyleProp<ViewStyle>;
}

export function Entrance({ children, index = 0, seenKey, style }: Props) {
  const motion = useMotionStyle();
  const spec = entranceSpec(motion);
  // The style is read once, when the item is first shown; the item then settles whatever happens to the style.
  const first = useRef<{ spec: typeof spec } | null>(null);
  if (first.current === null) {
    const already = seenKey !== undefined && entered.has(seenKey);
    if (seenKey !== undefined) markEntered([seenKey]);
    first.current = { spec: already ? null : spec };
  }
  const played = first.current.spec;
  const progress = useRef(new Animated.Value(played ? 0 : 1)).current;

  useEffect(() => {
    if (!played) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: ENTRANCE_MS,
      delay: entranceDelay(index),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
    // Plays once, for the item as it was first shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!played) return <Animated.View style={style}>{children}</Animated.View>;

  const from = (start: number, end: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  const transform: Record<string, unknown>[] = [];
  if (played.fromRotateX) {
    transform.push({ perspective: PERSPECTIVE });
    transform.push({ rotateX: progress.interpolate({ inputRange: [0, 1], outputRange: [`${played.fromRotateX}deg`, '0deg'] }) });
  }
  if (played.fromX) transform.push({ translateX: from(played.fromX, 0) });
  if (played.fromY) transform.push({ translateY: from(played.fromY, 0) });
  if (played.fromScale !== 1) transform.push({ scale: from(played.fromScale, 1) });

  return (
    <Animated.View style={[style, { opacity: progress }, transform.length > 0 ? { transform } : null] as StyleProp<ViewStyle>}>
      {children}
    </Animated.View>
  );
}
