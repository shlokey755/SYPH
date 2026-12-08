/**
 * usePinnedMessages.ts
 * The messages a chat has pinned (utils/pins.ts), read live. The conversation holds only their ids, and a pinned message may
 * be far back in the chat, outside the window useMessages keeps, so each one is read on its own (at most MAX_PINS listeners).
 * A pinned message that was deleted for everyone, or that you deleted for yourself, is left out.
 */

import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../firebaseConfig';
import { Message } from '../types';
import { visiblePins } from '../utils/pins';
import { toMessage } from './useMessages';

/** `pinnedIds` is the chat's `pinned` list, oldest pin first; the result is in the same order. */
export function usePinnedMessages(conversationId: string | undefined, pinnedIds: readonly string[], myUid: string | undefined): Message[] {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Message>>(() => new Map());
  // The effect depends on what is pinned, not on the identity of the list.
  const key = pinnedIds.join('|');

  useEffect(() => {
    setLoaded(new Map());
    if (!conversationId || !key) return;
    const ids = key.split('|');
    const unsubscribers = ids.map((id) =>
      onSnapshot(
        doc(db, 'conversations', conversationId, 'messages', id),
        (snapshot) => {
          const message = snapshot.exists() ? toMessage(snapshot) : null;
          const hidden = !message || (!!myUid && message.deletedFor.includes(myUid));
          setLoaded((previous) => {
            if (hidden) {
              if (!previous.has(id)) return previous;
              const next = new Map(previous);
              next.delete(id);
              return next;
            }
            const next = new Map(previous);
            next.set(id, message);
            return next;
          });
        },
        (error) => console.warn('Could not read a pinned message:', error)
      )
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [conversationId, key, myUid]);

  return useMemo(() => visiblePins(key ? key.split('|') : [], loaded), [key, loaded]);
}
