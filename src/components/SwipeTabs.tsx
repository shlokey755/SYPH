/**
 * SwipeTabs.tsx
 * Wraps the content of one tab screen so a sideways swipe moves to the next or previous tab (hooks/useTabSwipe.ts).
 * Used through the `screenLayout` of the tab navigator in app/(tabs)/_layout.tsx. Phone only: the browser version has its own
 * layout.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTabSwipe } from '../hooks/useTabSwipe';

interface Props {
  /** The route name of this tab. */
  name: string;
  /** Switches to another tab by route name. */
  navigate: (name: string) => void;
  children: React.ReactNode;
}

export function SwipeTabs({ name, navigate, children }: Props) {
  const panHandlers = useTabSwipe(name, navigate);
  return (
    <View style={styles.fill} {...panHandlers}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
