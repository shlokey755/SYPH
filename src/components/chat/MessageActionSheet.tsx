import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeColors } from '../../hooks/themeContext';
import { Message } from '../../types';
import { isLegacyMediaType } from '../../utils/messageType';
import { canPinMessage } from '../../utils/pins';
import { Shaped } from '../shapes/Shaped';
import { useModalAnimation } from '../../hooks/useMotion';
import { ReactionPanel } from './ReactionPanel';

export type MessageAction = 'reply' | 'copy' | 'forward' | 'pin' | 'unpin' | 'deleteForMe' | 'deleteForEveryone';

interface Props {
  message: Message | null;
  isMine: boolean;
  colors: ThemeColors;
  onSelect: (action: MessageAction, message: Message) => void;
  onClose: () => void;
  /** This message is one of the chat's pinned messages: the menu offers Unpin instead of Pin. */
  pinned?: boolean;
  /** The emoji the signed-in person has on this message now (highlighted in the reaction panel). */
  myReaction?: string;
  /** An emoji was tapped in the reaction panel. Leave this out and the panel is not shown. */
  onReact?: (emoji: string, message: Message) => void;
}

export function MessageActionSheet({ message, isMine, colors, onSelect, onClose, pinned = false, myReaction, onReact }: Props) {
  const modalAnimation = useModalAnimation('fade'); // how this pop-up opens: its usual way, or the animation style chosen in the Me tab
  const insets = useSafeAreaInsets();
  if (!message) return null;

  const actions: { id: MessageAction; label: string; icon: keyof typeof Ionicons.glyphMap; danger?: boolean }[] = [
    { id: 'reply', label: 'Reply', icon: 'arrow-undo' },
    ...(message.type === 'text' && message.text
      ? [{ id: 'copy' as const, label: 'Copy', icon: 'copy-outline' as const }]
      : []),
    // An old photo / voice note / document has no file behind it any more, and a live location belongs to the person
    // sharing it, so there is nothing to forward.
    ...(isLegacyMediaType(message.type) || message.type === 'location'
      ? []
      : [{ id: 'forward' as const, label: 'Forward', icon: 'arrow-redo' as const }]),
    // Text (with its links), GIFs and locations can be pinned, up to three per chat (utils/pins.ts).
    ...(pinned
      ? [{ id: 'unpin' as const, label: 'Unpin', icon: 'pin' as const }]
      : canPinMessage(message)
        ? [{ id: 'pin' as const, label: 'Pin', icon: 'pin-outline' as const }]
        : []),
    { id: 'deleteForMe', label: 'Delete for me', icon: 'trash-outline', danger: true },
    ...(isMine
      ? [{ id: 'deleteForEveryone' as const, label: 'Delete for everyone', icon: 'trash' as const, danger: true }]
      : []),
  ];

  return (
    <Modal visible transparent animationType={modalAnimation} onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {onReact && <ReactionPanel current={myReaction} colors={colors} onPick={(emoji) => onReact(emoji, message)} />}
        <Shaped
          group="cards"
          style={[
            styles.sheet,
            {
              backgroundColor: colors.cardBackground,
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          {actions.map((a) => (
            <Pressable
              key={a.id}
              onPress={() => onSelect(a.id, message)}
              style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.inputBg }]}
            >
              <Ionicons name={a.icon} size={20} color={a.danger ? colors.danger : colors.text} />
              <Text style={[styles.label, { color: a.danger ? colors.danger : colors.text }]}>{a.label}</Text>
            </Pressable>
          ))}
        </Shaped>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderWidth: 1, paddingTop: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 14 },
  label: { fontSize: 16 },
});
