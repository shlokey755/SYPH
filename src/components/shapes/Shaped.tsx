/**
 * Shaped.tsx
 * Drop-in replacements for View and Pressable whose outline is the one the person chose in the Me tab (Silhouettes and Edges &
 * angles, see hooks/shapeContext.tsx). Give a part its `group` ("avatars", "messages", "buttons", "fields", "cards" or
 * "badges") and write its style as before, background and border included:
 *
 *     <Shaped group="avatars" style={{ width: 40, height: 40, backgroundColor: colors.accent }}>...</Shaped>
 *
 * With the plain look (the default) this is an ordinary View, with a corner radius when the person made corners soft. For a
 * polygon the part is measured and the polygon is drawn behind its children as an SVG (children are not clipped to it, so keep
 * images and other full-bleed content in rectangles). Only the part's own background and border take the outline.
 */

import React, { memo, useCallback, useMemo, useState } from 'react';
import { Animated, LayoutChangeEvent, Pressable, PressableProps, StyleProp, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useMotionStyle } from '../../hooks/useMotion';
import { useShape } from '../../hooks/shapeContext';
import { pressScale } from '../../utils/motionSettings';
import { Outline, outlineOf } from '../../utils/shapeGeometry';
import { POLYGON_CORNER, ShapeGroup, shapedStyle } from '../../utils/shapeSettings';
import { FocusContext, useFocusMotion } from '../MotionInput';

type Size = { width: number; height: number };

/** Measures a part, but only while it needs measuring (a polygon), so plain parts never re-render for it. */
function useMeasured(active: boolean, onLayout?: (event: LayoutChangeEvent) => void) {
  const [size, setSize] = useState<Size | null>(null);
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      setSize((previous) => (previous && Math.abs(previous.width - width) < 0.5 && Math.abs(previous.height - height) < 0.5 ? previous : { width, height }));
      onLayout?.(event);
    },
    [onLayout]
  );
  return { size, onLayout: active ? handleLayout : onLayout };
}

/** Pinned to the corner of the part, behind its children. */
const PINNED: ViewStyle = { position: 'absolute', left: 0, top: 0 };

const OutlineSvg = memo(function OutlineSvg({ outline, size }: { outline: Outline; size: Size }) {
  return (
    <View pointerEvents="none" style={PINNED}>
      <Svg width={size.width} height={size.height}>
        <Path d={outline.path} fill={outline.fill} stroke={outline.stroke} strokeWidth={outline.strokeWidth} strokeLinejoin="round" />
      </Svg>
    </View>
  );
});

export interface ShapedProps extends ViewProps {
  group: ShapeGroup;
  /**
   * For a box around a text box: it moves when the text box inside it (a `MotionInput`) is tapped, as the animation style chosen
   * in the Me tab says. Layout, outline and everything else are the same as without it.
   */
  focus?: boolean;
}

/** The root of a `Shaped focus`: a View that grows or lights up while the text box inside has the keyboard. */
function FocusRoot({ style, children, ...rest }: ViewProps) {
  const { animatedStyle, signal } = useFocusMotion();
  return (
    <FocusContext.Provider value={signal}>
      <Animated.View {...rest} style={[style, animatedStyle] as StyleProp<ViewStyle>}>
        {children}
      </Animated.View>
    </FocusContext.Provider>
  );
}

export function Shaped({ group, style, onLayout, children, focus, ...rest }: ShapedProps) {
  const shape = useShape(group);
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const measured = useMeasured(shape.kind === 'polygon', onLayout);
  const { backgroundColor, borderColor, borderWidth } = flat;
  const outline = useMemo(
    () => outlineOf({ backgroundColor, borderColor, borderWidth }, shape, POLYGON_CORNER[group], measured.size),
    [backgroundColor, borderColor, borderWidth, shape, group, measured.size]
  );
  const body = (
    <>
      {outline && measured.size ? <OutlineSvg outline={outline} size={measured.size} /> : null}
      {children}
    </>
  );
  if (focus) {
    return (
      <FocusRoot {...rest} style={shapedStyle(flat, shape, group)} onLayout={measured.onLayout}>
        {body}
      </FocusRoot>
    );
  }
  return (
    <View {...rest} style={shapedStyle(flat, shape, group)} onLayout={measured.onLayout}>
      {body}
    </View>
  );
}

/** A part while it is pressed: a little smaller, as the animation style says (on top of any other transform it has). */
function pressedStyle(base: ViewStyle, pressed: boolean, squeeze: number): ViewStyle {
  if (!pressed || squeeze === 1) return base;
  return { ...base, transform: [...(Array.isArray(base.transform) ? base.transform : []), { scale: squeeze }] };
}

export interface ShapedPressableProps extends Omit<PressableProps, 'style'> {
  group: ShapeGroup;
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
}

export function ShapedPressable({ group, style, onLayout, children, ...rest }: ShapedPressableProps) {
  const shape = useShape(group);
  const squeeze = pressScale(useMotionStyle()); // how small the part gets while it is pressed (1: not at all)
  const measured = useMeasured(shape.kind === 'polygon', onLayout);
  const resolve = (pressed: boolean) => (StyleSheet.flatten(typeof style === 'function' ? style({ pressed }) : style) ?? {}) as ViewStyle;
  // The outline is drawn with the colours the part has at rest (a pressed part normally only changes its opacity).
  const { backgroundColor, borderColor, borderWidth } = resolve(false);
  const outline = useMemo(
    () => outlineOf({ backgroundColor, borderColor, borderWidth }, shape, POLYGON_CORNER[group], measured.size),
    [backgroundColor, borderColor, borderWidth, shape, group, measured.size]
  );
  return (
    <Pressable {...rest} style={({ pressed }) => pressedStyle(shapedStyle(resolve(pressed), shape, group), pressed, squeeze)} onLayout={measured.onLayout}>
      {(state) => (
        <>
          {outline && measured.size ? <OutlineSvg outline={outline} size={measured.size} /> : null}
          {typeof children === 'function' ? children(state) : children}
        </>
      )}
    </Pressable>
  );
}
