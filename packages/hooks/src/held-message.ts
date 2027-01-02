import { useCallback, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  messageCacheKey,
  type ChannelCache,
  type ChatMessage,
} from "@repo/chat-core/types";

/**
 * The copy of a message the channel's cache holds, or its thread's for a
 * reply, or `null` while it doesn't (#4297, slice 5): live through the
 * channel's realtime, so what is drawn from it (a thread's first message, a
 * form) changes with its row. Reads the cache only; it never fetches.
 */
export function useHeldMessage(
  channelId: string,
  messageId: string | null,
  threadRootId: string | null = null,
): ChatMessage | null {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (onChange: () => void) => queryClient.getQueryCache().subscribe(onChange),
    [queryClient],
  );
  // A row is keyed by its id (a server row by its server id once merged, an
  // optimistic one by the client id it carries as its id), so this is one
  // lookup on each of the cache's events, not a walk of the window.
  const read = useCallback(() => {
    if (!messageId) return null;
    const row = queryClient.getQueryData<ChannelCache>(
      messageCacheKey(channelId, threadRootId),
    )?.byId[messageId];
    return row?.id === messageId ? row : null;
  }, [queryClient, channelId, messageId, threadRootId]);
  return useSyncExternalStore(subscribe, read, read);
}
