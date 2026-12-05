import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeColors } from '../../hooks/themeContext';
import { useProfiles } from '../../hooks/useProfiles';
import { Conversation } from '../../types';
import { getConversationTitle, getOtherParticipant } from '../../utils/conversation';
import { Shaped } from '../shapes/Shaped';
import { useModalAnimation } from '../../hooks/useMotion';

interface Props {
  visible: boolean;
  conversations: Conversation[];
  myUid: string | undefined;
  colors: ThemeColors;
  onPick: (conversation: Conversation) => void;
  onClose: () => void;
}

export function ForwardPicker({ visible, conversations, myUid, colors, onPick, onClose }: Props) {
  const modalAnimation = useModalAnimation('slide'); // how this pop-up opens: its usual way, or the animation style chosen in the Me tab
  const insets = useSafeAreaInsets();
  const otherUids = useMemo(
    () => conversations.map((c) => getOtherParticipant(c, myUid)?.uid).filter((uid): uid is string => !!uid),
    [conversations, myUid]
  );
  const { nameOf } = useProfiles(otherUids);

  return (
    <Modal visible={visible} animationType={modalAnimation} onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]}>Forward to...</Text>
        </View>

        <FlatList
          data={conversations}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: colors.subText }]}>No other chats to forward to.</Text>
          }
          renderItem={({ item }) => {
            const title = getConversationTitle(item, myUid, nameOf);
            return (
              <Pressable
                onPress={() => onPick(item)}
                style={({ pressed }) => [
                  styles.row,
                  { borderBottomColor: colors.border },
                  pressed && { backgroundColor: colors.cardBackground },
                ]}
              >
                <Shaped group="avatars" style={[styles.avatar, { backgroundColor: colors.accent }]}>
                  <Text style={[styles.avatarText, { color: colors.buttonText }]}>
                    {title[0]?.toUpperCase() ?? '?'}
                  </Text>
                </Shaped>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                  {title}
                </Text>
                {item.isGroup && <Ionicons name="people" size={16} color={colors.subText} />}
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderBottomWidth: 1 },
  title: { fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontWeight: '700', fontSize: 16 },
  name: { flex: 1, fontSize: 16 },
  empty: { textAlign: 'center', marginTop: 40 },
});
