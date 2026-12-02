/**
 * StepSlider.tsx
 * A slider for the Edges & angles section: drag along the track, or tap the minus and plus buttons. Plain views and a PanResponder,
 * so it needs no extra package. The value is handed on when the finger lifts (or a button is tapped), so the whole app is not
 * reshaped on every move. The maths is in utils/stepSlider.ts.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { ratioOf, stepped, valueFromX } from '../../utils/stepSlider';

const THUMB = 22;

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Text after the number, such as "°". */
  unit?: string;
  colors: { text: string; subText: string; border: string; accent: string };
  onCommit: (value: number) => void;
}

export function StepSlider({ label, value, min, max, step, unit = '', colors, onCommit }: Props) {
  const [draft, setDraft] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const draftRef = useRef<number | null>(null);
  const widthRef = useRef(0);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  widthRef.current = trackWidth;

  // The app has taken the choice over: stop showing the finger's value.
  useEffect(() => {
    draftRef.current = null;
    setDraft(null);
  }, [value]);

  const panResponder = useMemo(() => {
    const pick = (x: number) => {
      const next = valueFromX(x, widthRef.current, min, max, step);
      draftRef.current = next;
      setDraft(next);
    };
    const finish = () => {
      const picked = draftRef.current;
      if (picked !== null) commitRef.current(picked);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // The Me tab scrolls: once the finger is on the track the slider keeps it.
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (event) => pick(event.nativeEvent.locationX),
      onPanResponderMove: (event) => pick(event.nativeEvent.locationX),
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, [min, max, step]);

  const shown = draft ?? value;
  const left = ratioOf(shown, min, max) * Math.max(0, trackWidth - THUMB);

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.value, { color: colors.subText }]}>
          {shown}
          {unit}
        </Text>
      </View>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}, less`}
          onPress={() => commitRef.current(stepped(value, -1, min, max, step))}
          style={[styles.nudge, { borderColor: colors.border }]}
        >
          <Text style={[styles.nudgeText, { color: colors.text }]}>−</Text>
        </Pressable>
        <View
          style={styles.track}
          onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min, max, now: shown }}
          {...panResponder.panHandlers}
        >
          <View pointerEvents="none" style={[styles.rail, { backgroundColor: colors.border }]} />
          <View pointerEvents="none" style={[styles.fill, { backgroundColor: colors.accent, width: left + THUMB / 2 }]} />
          <View pointerEvents="none" style={[styles.thumb, { backgroundColor: colors.accent, borderColor: colors.text, left }]} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}, more`}
          onPress={() => commitRef.current(stepped(value, 1, min, max, step))}
          style={[styles.nudge, { borderColor: colors.border }]}
        >
          <Text style={[styles.nudgeText, { color: colors.text }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 14, fontWeight: '600' },
  value: { fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nudge: { width: 34, height: 34, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  nudgeText: { fontSize: 18, fontWeight: '600' },
  track: { flex: 1, height: 34, justifyContent: 'center' },
  rail: { position: 'absolute', left: 0, right: 0, height: 4 },
  fill: { position: 'absolute', left: 0, height: 4 },
  thumb: { position: 'absolute', width: THUMB, height: THUMB, borderWidth: 2 },
});
