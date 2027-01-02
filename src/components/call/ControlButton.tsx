/**
 * ControlButton.tsx
 * The square buttons on the call screens (mute, speaker, camera, switch camera). Highlighted while switched on.
 */

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from '../../hooks/themeContext';
import { ShapedPressable } from '../shapes/Shaped';

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active?: boolean;
  onPress: () => void;
  /** Width and height, when many buttons share a narrow screen (utils/call.ts, controlSize). */
  size?: number;
}

export function ControlButton({ icon, label, active, onPress, size }: Props) {
  const { themeColors } = useTheme();
  return (
    <ShapedPressable
      group="buttons"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[
        styles.round,
        size ? { width: size, height: size } : null,
        { backgroundColor: active ? themeColors.accent : themeColors.cardBackground, borderColor: themeColors.border },
      ]}
    >
      <Ionicons name={icon} size={24} color={active ? themeColors.buttonText : themeColors.text} />
    </ShapedPressable>
  );
}

const styles = StyleSheet.create({
  round: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
