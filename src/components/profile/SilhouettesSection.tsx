/**
 * SilhouettesSection.tsx
 * Me tab > Silhouettes: six groups of parts (avatars, bubbles, buttons, fields, cards, badges), each with one outline to pick:
 * Square, Circle, Hexagon, Pentagon or Custom (its sides are set in Edges & angles). Every group shows a live sample drawn with
 * `Shaped`, so the choice is visible at once. State lives in hooks/shapeContext.tsx. Phone only.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useShapes } from '../../hooks/shapeContext';
import { useTheme } from '../../hooks/themeContext';
import { SHAPE_GROUPS, SHAPE_GROUP_LABELS, SHAPE_KINDS, SHAPE_KIND_LABELS, ShapeGroup } from '../../utils/shapeSettings';
import { Shaped } from '../shapes/Shaped';

/** The size of each group's sample: close to the real part, so the outline reads the same way. */
const SAMPLE: Record<ShapeGroup, ViewStyle> = {
  avatars: { width: 44, height: 44 },
  messages: { width: 132, height: 38 },
  buttons: { width: 104, height: 36 },
  fields: { width: 132, height: 36 },
  cards: { width: 132, height: 52 },
  badges: { width: 48, height: 22 },
};

export function SilhouettesSection() {
  const { themeColors } = useTheme();
  const { settings, setKind } = useShapes();

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: themeColors.subText }]}>Silhouettes</Text>
      <View style={[styles.card, { backgroundColor: themeColors.cardBackground, borderColor: themeColors.border }]}>
        <Text style={[styles.hint, { color: themeColors.subText }]}>
          Pick an outline for each kind of part. This only changes how SYPH looks on your phone.
        </Text>
        {SHAPE_GROUPS.map((group) => {
          const filled = group === 'avatars' || group === 'messages' || group === 'buttons' || group === 'badges';
          return (
            <View key={group} style={styles.group}>
              <View style={styles.groupHead}>
                <Text style={[styles.groupLabel, { color: themeColors.text }]}>{SHAPE_GROUP_LABELS[group]}</Text>
                <Shaped
                  group={group}
                  style={[
                    SAMPLE[group],
                    styles.sample,
                    filled
                      ? { backgroundColor: themeColors.accent }
                      : { backgroundColor: themeColors.inputBg, borderWidth: 1, borderColor: themeColors.border },
                  ]}
                >
                  <Text style={{ color: filled ? themeColors.buttonText : themeColors.subText, fontSize: 12, fontWeight: '600' }}>
                    {group === 'avatars' ? 'A' : group === 'badges' ? '3' : 'Sample'}
                  </Text>
                </Shaped>
              </View>
              <View style={styles.kinds}>
                {SHAPE_KINDS.map((kind) => {
                  const selected = settings.kinds[group] === kind;
                  return (
                    <Pressable
                      key={kind}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${SHAPE_GROUP_LABELS[group]}: ${SHAPE_KIND_LABELS[kind]}`}
                      onPress={() => setKind(group, kind)}
                      style={[
                        styles.kind,
                        { borderColor: selected ? themeColors.accent : themeColors.border, borderWidth: selected ? 2 : 1 },
                      ]}
                    >
                      <Text style={[styles.kindText, { color: selected ? themeColors.text : themeColors.subText }, selected && { fontWeight: '600' }]}>
                        {SHAPE_KIND_LABELS[kind]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 15, marginBottom: 25 },
  sectionTitle: { fontSize: 12, fontWeight: '600', marginBottom: 12, textTransform: 'uppercase' },
  card: { borderWidth: 1, padding: 16, gap: 18 },
  hint: { fontSize: 12 },
  group: { gap: 10 },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  groupLabel: { fontSize: 14, fontWeight: '600', flex: 1 },
  sample: { alignItems: 'center', justifyContent: 'center' },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kind: { paddingVertical: 8, paddingHorizontal: 12 },
  kindText: { fontSize: 13 },
});
