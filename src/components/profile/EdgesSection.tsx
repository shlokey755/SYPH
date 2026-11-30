/**
 * EdgesSection.tsx
 * Me tab > Edges & angles: the three settings every group shares: how many sides "Custom" has (3 to 12), how soft the corners are
 * (0 sharp to 100) and how far polygons are turned (0 to 355 degrees). "Back to sharp squares" resets everything, including the
 * Silhouettes choices. State lives in hooks/shapeContext.tsx; ranges are in utils/shapeSettings.ts. Phone only.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useShapes } from '../../hooks/shapeContext';
import { useTheme } from '../../hooks/themeContext';
import { SHAPE_GROUPS, SIDES_MAX, SIDES_MIN, SOFTNESS_MAX, SOFTNESS_STEP, TILT_STEP, isDefaultShapes } from '../../utils/shapeSettings';
import { StepSlider } from './StepSlider';

export function EdgesSection() {
  const { themeColors } = useTheme();
  const { settings, setSides, setSoftness, setTilt, reset } = useShapes();
  const slider = { text: themeColors.text, subText: themeColors.subText, border: themeColors.border, accent: themeColors.accent };
  const usesCustom = SHAPE_GROUPS.some((group) => settings.kinds[group] === 'custom');
  const usesPolygon = SHAPE_GROUPS.some((group) => ['hexagon', 'pentagon', 'custom'].includes(settings.kinds[group]));

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: themeColors.subText }]}>Edges & angles</Text>
      <View style={[styles.card, { backgroundColor: themeColors.cardBackground, borderColor: themeColors.border }]}>
        <StepSlider label="Sides (Custom)" value={settings.sides} min={SIDES_MIN} max={SIDES_MAX} step={1} colors={slider} onCommit={setSides} />
        {!usesCustom ? (
          <Text style={[styles.hint, { color: themeColors.subText }]}>Nothing is set to Custom yet. Hexagon keeps 6 sides and Pentagon 5.</Text>
        ) : null}
        <StepSlider label="Corner softness" value={settings.softness} min={0} max={SOFTNESS_MAX} step={SOFTNESS_STEP} colors={slider} onCommit={setSoftness} />
        <StepSlider label="Tilt" value={settings.tilt} min={0} max={355} step={TILT_STEP} unit="°" colors={slider} onCommit={setTilt} />
        {!usesPolygon ? (
          <Text style={[styles.hint, { color: themeColors.subText }]}>Tilt turns Hexagon, Pentagon and Custom outlines. Squares and circles stay upright.</Text>
        ) : null}
        {!isDefaultShapes(settings) ? (
          <Pressable
            accessibilityRole="button"
            onPress={reset}
            style={({ pressed }) => [styles.reset, { borderColor: themeColors.border, opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.resetText, { color: themeColors.text }]}>Back to sharp squares</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 15, marginBottom: 25 },
  sectionTitle: { fontSize: 12, fontWeight: '600', marginBottom: 12, textTransform: 'uppercase' },
  card: { borderWidth: 1, padding: 16, gap: 16 },
  hint: { fontSize: 12 },
  reset: { borderWidth: 1, padding: 12, alignItems: 'center' },
  resetText: { fontSize: 14, fontWeight: '600' },
});
