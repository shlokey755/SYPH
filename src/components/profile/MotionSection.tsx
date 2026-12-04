/**
 * MotionSection.tsx
 * Me tab > Animations (v4.0): how SYPH moves. One animation style to pick: Standard, Fade, Slide, Slide up, Rise, Push, Zoom, Flip, or
 * Off, which removes every animation. The style applies to opening a chat or a profile, switching tabs, pop-ups and sheets, a text box
 * being tapped (the keyboard opening), people and messages appearing, and pressing buttons. A small preview plays the chosen style at
 * once, with a text box and a button to try. State lives in services/motionStore.ts; what each style does is in utils/motionSettings.ts.
 * The phone's own "remove animations" setting always wins, and the section says so while it is on. Phone only.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMotion } from '../../hooks/useMotion';
import { useTheme } from '../../hooks/themeContext';
import { MOTION_STYLE_INFO } from '../../utils/motionSettings';
import { Entrance } from '../Entrance';
import { MotionInput } from '../MotionInput';
import { Shaped, ShapedPressable } from '../shapes/Shaped';

export function MotionSection() {
  const { themeColors } = useTheme();
  const { chosen, reduced, setStyle } = useMotion();
  // Bumped to play the preview again (a new key makes a new Entrance).
  const [plays, setPlays] = useState(0);

  const pick = (id: typeof chosen) => {
    setStyle(id);
    setPlays((count) => count + 1);
  };

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: themeColors.subText }]}>Animations</Text>
      <View style={[styles.card, { backgroundColor: themeColors.cardBackground, borderColor: themeColors.border }]}>
        <Text style={[styles.hint, { color: themeColors.subText }]}>
          Pick how SYPH moves: opening a chat or a profile, switching tabs, pop-ups, tapping a text box, and people and messages
          appearing. Off removes every animation. This only changes how SYPH moves on your phone.
        </Text>
        {reduced ? (
          <Text style={[styles.hint, styles.warning, { color: themeColors.danger }]}>
            Your phone's "remove animations" setting is on, so nothing moves whatever you pick here. Turn it off in the phone's
            Settings to see the style.
          </Text>
        ) : null}

        <View style={styles.list}>
          {MOTION_STYLE_INFO.map((info) => {
            const selected = chosen === info.id;
            return (
              <Pressable
                key={info.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Animation style: ${info.label}. ${info.description}`}
                onPress={() => pick(info.id)}
                style={[
                  styles.option,
                  { borderColor: selected ? themeColors.accent : themeColors.border, borderWidth: selected ? 2 : 1 },
                ]}
              >
                <View style={styles.optionText}>
                  <Text style={[styles.optionLabel, { color: selected ? themeColors.text : themeColors.subText }, selected && styles.bold]}>
                    {info.label}
                  </Text>
                  <Text style={[styles.optionHint, { color: themeColors.subText }]}>{info.description}</Text>
                </View>
                {selected ? <Ionicons name="checkmark-circle" size={20} color={themeColors.accent} /> : null}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.preview}>
          <View style={styles.previewHead}>
            <Text style={[styles.groupLabel, { color: themeColors.text }]}>Preview</Text>
            <ShapedPressable
              group="buttons"
              accessibilityRole="button"
              accessibilityLabel="Play the preview again"
              onPress={() => setPlays((count) => count + 1)}
              style={[styles.button, { borderColor: themeColors.accent }]}
            >
              <Text style={[styles.buttonText, { color: themeColors.accent }]}>Replay</Text>
            </ShapedPressable>
          </View>

          <Entrance key={`${chosen}:${plays}`}>
            <Shaped group="cards" style={[styles.sample, { backgroundColor: themeColors.inputBg, borderColor: themeColors.border }]}>
              <Shaped group="avatars" style={[styles.sampleAvatar, { backgroundColor: themeColors.accent }]}>
                <Text style={[styles.sampleAvatarText, { color: themeColors.buttonText }]}>S</Text>
              </Shaped>
              <View style={styles.optionText}>
                <Text style={[styles.optionLabel, styles.bold, { color: themeColors.text }]}>A new chat</Text>
                <Text style={[styles.optionHint, { color: themeColors.subText }]}>This is how things appear</Text>
              </View>
            </Shaped>
          </Entrance>

          <Shaped group="fields" focus style={[styles.tryField, { backgroundColor: themeColors.inputBg, borderColor: themeColors.border }]}>
            <MotionInput
              style={[styles.tryInput, { color: themeColors.text }]}
              placeholder="Tap here to try the text box"
              placeholderTextColor={themeColors.subText}
            />
          </Shaped>
          <ShapedPressable
            group="buttons"
            accessibilityRole="button"
            accessibilityLabel="Press to try the button"
            style={[styles.tryButton, { backgroundColor: themeColors.accent }]}
          >
            <Text style={[styles.buttonText, { color: themeColors.buttonText }]}>Press to try the button</Text>
          </ShapedPressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 15, marginBottom: 25 },
  sectionTitle: { fontSize: 12, fontWeight: '600', marginBottom: 12, textTransform: 'uppercase' },
  card: { borderWidth: 1, padding: 16, gap: 14 },
  hint: { fontSize: 12 },
  warning: { fontWeight: '600' },
  list: { gap: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12 },
  optionText: { flex: 1 },
  optionLabel: { fontSize: 15 },
  optionHint: { fontSize: 12 },
  bold: { fontWeight: '600' },
  preview: { gap: 10 },
  previewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupLabel: { fontSize: 14, fontWeight: '600' },
  button: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  buttonText: { fontSize: 13, fontWeight: '600' },
  sample: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, padding: 12 },
  sampleAvatar: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sampleAvatarText: { fontSize: 16, fontWeight: '700' },
  tryField: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  tryInput: { fontSize: 14, padding: 0 },
  tryButton: { alignItems: 'center', paddingVertical: 11 },
});
