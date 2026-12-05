/**
 * Shaped.web.tsx
 * Shaped and ShapedPressable in a browser: an ordinary View and Pressable, exactly as the part was before outlines existed. The
 * `group` is accepted and ignored, nothing is measured, and no SVG is drawn (react-native-svg is not loaded). Silhouettes and
 * Edges & angles belong to the phone; the browser keeps the sharp parchment look.
 * It exports what Shaped.tsx exports (tests/unit/shapesWeb.test.ts checks it). A phone never loads this file.
 */

import React from 'react';
import { Pressable, PressableProps, StyleProp, View, ViewProps, ViewStyle } from 'react-native';
import type { ShapeGroup } from '../../utils/shapeSettings';

export interface ShapedProps extends ViewProps {
  group: ShapeGroup;
  /** Moves the box when the text box inside is tapped (the phone's animation styles); a browser ignores it. */
  focus?: boolean;
}

export function Shaped({ group: _group, focus: _focus, ...rest }: ShapedProps) {
  return <View {...rest} />;
}

export interface ShapedPressableProps extends Omit<PressableProps, 'style'> {
  group: ShapeGroup;
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
}

export function ShapedPressable({ group: _group, ...rest }: ShapedPressableProps) {
  return <Pressable {...rest} />;
}
