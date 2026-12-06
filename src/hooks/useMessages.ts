/**
 * useMessages.ts
 * Live message list for one conversation, newest first (use with an inverted FlatList).
 * Loads the latest PAGE_SIZE messages and grows the window as the user scrolls back.
 */

import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  DocumentSnapshot,
} from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { db } from '../firebaseConfig';
import { Message } from '../types';
import { reuseUnchanged } from '../utils/messages';
import { cleanReactions } from '../utils/reactions';

const PAGE_SIZE = 40;

/** A message document as the app uses it. */
export function toMessage(docSnap: DocumentSnapshot): Message {
  const data = docSnap.data({ serverTimestamps: 'estimate' }) ?? {};
  return {
    id: docSnap.id,
    type: data.type ?? 'text',
    text: data.text ?? '',
    media: data.media,
    location: typeof data.location?.expiresAt === 'number' ? { expiresAt: data.location.expiresAt } : undefined,
    senderId: data.senderId ?? '',
    senderUsername: data.senderUsername ?? 'Anonymous',
    replyTo: data.replyTo,
    reactions: cleanReactions(data.reactions),
    forwarded: data.forwarded === true,
    deletedFor: data.deletedFor ?? [],
    deletedForEveryone: data.deletedForEveryone === true,
    createdAt: data.createdAt ?? null,
    pending: docSnap.metadata.hasPendingWrites,
  };
}

export const useMessages = (conversationId: string | undefined, myUid: string | undefined) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [windowSize, setWindowSize] = useState(PAGE_SIZE);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    setMessages([]);
    setIsLoading(true);
    setWindowSize(PAGE_SIZE);
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId) {
      setIsLoading(false);
      return;
    }

    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(windowSize)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const next = snapshot.docs.map(toMessage).filter((m) => !myUid || !m.deletedFor.includes(myUid));
        // Keep the old objects for unchanged messages so only new or edited rows re-render.
        setMessages((previous) => reuseUnchanged(previous, next));
        setHasMore(snapshot.size >= windowSize);
        setIsLoading(false);
      },
      (error) => {
        console.error('Error fetching messages:', error);
        setIsLoading(false);
      }
    );
  }, [conversationId, windowSize, myUid]);

  const loadMore = useCallback(() => {
    if (hasMore) setWindowSize((size) => size + PAGE_SIZE);
  }, [hasMore]);

  return { messages, isLoading, hasMore, loadMore };
};
