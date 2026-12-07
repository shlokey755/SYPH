/**
 * VideoSwitchPrompt.tsx
 * The card on a voice call when the other person asks to switch to video. Nothing is opened until "Switch to video" is pressed.
 * Phone only (the browser call screens do not offer the switch; hooks/useCallSession.ts declines for them).
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ThemeColors } from '../../hooks/themeContext';
import { upgradePrompt } from '../../utils/videoUpgrade';
import { Shaped, ShapedPressable } from '../shapes/Shaped';

interface Props {
  /** The person who asked. */
  name: string;
  colors: ThemeColors;
  /** Distance from the bottom of the screen, above the call buttons. */
  bottom: number;
  onAnswer: (accept: boolean) => void;
}

export function VideoSwitchPrompt({ name, colors, bottom, onAnswer }: Props) {
  return (
    <Shaped
      group="cards"
      style={[styles.card, { bottom, backgroundColor: colors.cardBackground, borderColor: colors.border }]}
      accessibilityLiveRegion="assertive"
    >
      <Text style={[styles.title, { color: colors.text }]}>{upgradePrompt(name)}</Text>
      <Text style={[styles.hint, { color: colors.subText }]}>Your camera turns on if you agree.</Text>
      <View style={styles.row}>
        <ShapedPressable
          group="buttons"
          accessibilityRole="button"
          accessibilityLabel="Stay on audio"
          onPress={() => onAnswer(false)}
          style={[styles.button, { borderColor: colors.border, backgroundColor: colors.background }]}
        >
          <Text style={[styles.buttonText, { color: colors.text }]}>Not now</Text>
        </ShapedPressable>
        <ShapedPressable
          group="buttons"
          accessibilityRole="button"
          accessibilityLabel="Switch to video"
          onPress={() => onAnswer(true)}
          style={[styles.button, { borderColor: colors.accent, backgroundColor: colors.accent }]}
        >
          <Text style={[styles.buttonText, { color: colors.buttonText }]}>Switch to video</Text>
        </ShapedPressable>
      </View>
    </Shaped>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: 16, right: 16, borderWidth: 1, padding: 16, gap: 6 },
  title: { fontSize: 16, fontWeight: '700' },
  hint: { fontSize: 13 },
  row: { flexDirection: 'row', gap: 10, marginTop: 10 },
  button: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, paddingHorizontal: 8 },
  buttonText: { fontSize: 14, fontWeight: '600' },
});
