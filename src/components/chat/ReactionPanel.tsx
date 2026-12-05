import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ThemeColors } from '../../hooks/themeContext';
import { withAlpha } from '../../utils/color';
import { MORE_REACTIONS, QUICK_REACTIONS } from '../../utils/reactions';
import { Shaped, ShapedPressable } from '../shapes/Shaped';

interface Props {
  /** The emoji this person has on the message now, if any: it is highlighted, and tapping it again removes it. */
  current?: string;
  colors: ThemeColors;
  onPick: (emoji: string) => void;
}

/** The panel above the hold menu: six quick reactions and a "+" that opens more. */
export function ReactionPanel({ current, colors, onPick }: Props) {
  const [more, setMore] = useState(false);

  const cell = (emoji: string, size: number) => {
    const mine = emoji === current;
    return (
      <ShapedPressable
        key={emoji}
        group="badges"
        onPress={() => onPick(emoji)}
        accessibilityRole="button"
        accessibilityLabel={mine ? `${emoji}, your reaction. Tap to remove` : `React with ${emoji}`}
        accessibilityState={{ selected: mine }}
        style={({ pressed }) => [
          styles.cell,
          { backgroundColor: mine ? withAlpha(colors.accent, 0.22) : 'transparent', borderColor: mine ? colors.accent : 'transparent', opacity: pressed ? 0.6 : 1 },
          more && styles.gridCell,
        ]}
      >
        <Text style={{ fontSize: size }}>{emoji}</Text>
      </ShapedPressable>
    );
  };

  return (
    <Shaped group="cards" style={[styles.panel, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
      {more ? (
        <View style={styles.grid}>{[...QUICK_REACTIONS, ...MORE_REACTIONS].map((emoji) => cell(emoji, 24))}</View>
      ) : (
        <View style={styles.row}>
          {QUICK_REACTIONS.map((emoji) => cell(emoji, 28))}
          <Pressable
            onPress={() => setMore(true)}
            hitSlop={6}
            style={({ pressed }) => [styles.cell, styles.plus, { borderColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="More reactions"
          >
            <Text style={[styles.plusText, { color: colors.subText }]}>+</Text>
          </Pressable>
        </View>
      )}
    </Shaped>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, marginHorizontal: 12, marginBottom: 10, paddingHorizontal: 6, paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, borderWidth: 1 },
  // In the full list every emoji takes an eighth of the width, so the rows line up.
  gridCell: { flex: 0, flexBasis: '12.5%' },
  plus: { flex: 0, width: 36, height: 36, paddingVertical: 0, marginLeft: 2, borderRadius: 18 },
  plusText: { fontSize: 22, lineHeight: 26, fontWeight: '600' },
});
