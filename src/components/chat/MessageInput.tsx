import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeColors } from '../../hooks/themeContext';
import { Shaped, ShapedPressable } from '../shapes/Shaped';
import { ReplyPreview } from '../../types';
import { MotionInput } from '../../components/MotionInput';

interface Props {
  colors: ThemeColors;
  replyTo: ReplyPreview | null;
  onCancelReply: () => void;
  onSend: (text: string) => void;
  /** Called with the new text on every edit (drives the "typing…" indicator). */
  onTextChange?: (text: string) => void;
  /** Holding the send button opens the "Share location" popup. */
  onOpenLocation: () => void;
  onOpenGif: () => void;
}

export function MessageInput({
  colors,
  replyTo,
  onCancelReply,
  onSend,
  onTextChange,
  onOpenLocation,
  onOpenGif,
}: Props) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const canSend = text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    onSend(text);
    setText('');
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.cardBackground,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      {replyTo && (
        <View style={[styles.replyBar, { backgroundColor: colors.inputBg, borderLeftColor: colors.accent }]}>
          <View style={styles.replyBody}>
            <Text style={[styles.replyName, { color: colors.accent }]} numberOfLines={1}>
              Replying to {replyTo.senderUsername}
            </Text>
            <Text style={[styles.replyText, { color: colors.subText }]} numberOfLines={1}>
              {replyTo.text}
            </Text>
          </View>
          <Pressable onPress={onCancelReply} hitSlop={10}>
            <Ionicons name="close" size={20} color={colors.subText} />
          </Pressable>
        </View>
      )}

      <View style={styles.row}>
        <Pressable onPress={onOpenGif} hitSlop={8} style={styles.iconButton} accessibilityLabel="GIFs">
          <Shaped group="badges" style={[styles.gifBadge, { borderColor: colors.accent }]}>
            <Text style={[styles.gifText, { color: colors.accent }]}>GIF</Text>
          </Shaped>
        </Pressable>
        <Shaped group="fields" focus style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
          <MotionInput
            style={[styles.inputText, { color: colors.text }]}
            placeholder="Message"
            placeholderTextColor={colors.subText}
            value={text}
            onChangeText={(value) => {
              setText(value);
              onTextChange?.(value);
            }}
            multiline
            maxLength={4000}
          />
        </Shaped>
        {/* Stays pressable when the box is empty: a disabled button ignores a long press. */}
        <ShapedPressable
          group="buttons"
          onPress={submit}
          onLongPress={onOpenLocation}
          delayLongPress={350}
          accessibilityLabel="Send message"
          accessibilityHint="Hold to share your location"
          accessibilityState={{ disabled: !canSend }}
          style={[styles.send, { backgroundColor: colors.accent }, !canSend && styles.sendIdle]}
        >
          <Ionicons name="send" size={18} color={colors.buttonText} />
        </ShapedPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderTopWidth: 1, paddingHorizontal: 10, paddingTop: 8, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  iconButton: { height: 42, justifyContent: 'center' },
  gifBadge: { borderWidth: 1.5, paddingHorizontal: 4, paddingVertical: 1 },
  gifText: { fontSize: 12, fontWeight: '800' },
  input: { flex: 1, maxHeight: 120, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  inputText: { fontSize: 15, padding: 0, maxHeight: 102 },
  send: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  sendIdle: { opacity: 0.4 },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderLeftWidth: 3, padding: 8 },
  replyBody: { flex: 1 },
  replyName: { fontSize: 12, fontWeight: '700' },
  replyText: { fontSize: 12 },
});
