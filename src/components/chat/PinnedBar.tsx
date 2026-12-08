import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ThemeColors } from '../../hooks/themeContext';
import { Message } from '../../types';
import { clampPinIndex, nextPinIndex, pinHeading, pinPreview } from '../../utils/pins';

interface Props {
  /** The pinned messages that can be shown, in pin order (hooks/usePinnedMessages.ts). */
  pins: Message[];
  /** Each member's username by uid, for the sender's name in the open list. */
  names: Record<string, string>;
  colors: ThemeColors;
  /** Scroll the chat to this message. */
  onJump: (message: Message) => void;
  onUnpin: (message: Message) => void;
}

const iconFor = (kind: ReturnType<typeof pinPreview>['kind']): keyof typeof Ionicons.glyphMap =>
  kind === 'link' ? 'link' : kind === 'gif' ? 'image-outline' : kind === 'location' ? 'location-outline' : 'pin';

/**
 * The strip under the header while the chat has pinned messages. Tapping it jumps to the pinned message it shows and moves on
 * to the next one; the arrow opens all of them, each with its own jump and unpin.
 */
export function PinnedBar({ pins, names, colors, onJump, onUnpin }: Props) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);

  // Pins come and go: keep the shown one inside the list, and fold the list away when it is empty.
  const shown = clampPinIndex(index, pins.length);
  useEffect(() => {
    if (index !== shown) setIndex(shown);
    if (pins.length < 2 && open) setOpen(false);
  }, [index, shown, pins.length, open]);

  if (pins.length === 0) return null;
  const current = pins[shown];
  const preview = pinPreview(current);

  return (
    <View style={[styles.wrap, { backgroundColor: colors.cardBackground, borderBottomColor: colors.border }]}>
      <View style={styles.strip}>
        <Pressable
          style={styles.main}
          onPress={() => {
            onJump(current);
            setIndex(nextPinIndex(shown, pins.length));
          }}
          accessibilityRole="button"
          accessibilityLabel={`${pinHeading(shown, pins.length)}: ${preview.label}. Tap to go to it`}
        >
          <Ionicons name={iconFor(preview.kind)} size={16} color={colors.accent} />
          <View style={styles.texts}>
            <Text style={[styles.heading, { color: colors.accent }]} numberOfLines={1}>
              {pinHeading(shown, pins.length)}
            </Text>
            <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>
              {preview.label}
            </Text>
          </View>
        </Pressable>
        {pins.length > 1 ? (
          <Pressable
            onPress={() => setOpen((v) => !v)}
            hitSlop={10}
            style={styles.side}
            accessibilityRole="button"
            accessibilityLabel={open ? 'Hide pinned messages' : 'Show all pinned messages'}
          >
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.text} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => onUnpin(current)}
            hitSlop={10}
            style={styles.side}
            accessibilityRole="button"
            accessibilityLabel="Unpin this message"
          >
            <Ionicons name="close" size={20} color={colors.subText} />
          </Pressable>
        )}
      </View>

      {open &&
        pins.map((message, i) => {
          const item = pinPreview(message);
          return (
            <View key={message.id} style={[styles.item, { borderTopColor: colors.border }]}>
              <Pressable
                style={styles.main}
                onPress={() => {
                  setOpen(false);
                  setIndex(i);
                  onJump(message);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${names[message.senderId] ?? message.senderUsername}: ${item.label}. Tap to go to it`}
              >
                <Ionicons name={iconFor(item.kind)} size={16} color={colors.subText} />
                <View style={styles.texts}>
                  <Text style={[styles.heading, { color: colors.subText }]} numberOfLines={1}>
                    {names[message.senderId] ?? message.senderUsername}
                  </Text>
                  <Text style={[styles.label, { color: colors.text }]} numberOfLines={2}>
                    {item.label}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => onUnpin(message)}
                hitSlop={10}
                style={styles.side}
                accessibilityRole="button"
                accessibilityLabel={`Unpin: ${item.label}`}
              >
                <Ionicons name="close" size={20} color={colors.subText} />
              </Pressable>
            </View>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: 1 },
  strip: { flexDirection: 'row', alignItems: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingVertical: 8 },
  texts: { flex: 1 },
  heading: { fontSize: 11, fontWeight: '700' },
  label: { fontSize: 13 },
  side: { paddingHorizontal: 14, paddingVertical: 10 },
});
