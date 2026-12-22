import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  chatMessagesKey,
  type ChannelCache,
  type ChatMessage,
} from "@repo/chat-core/types";
import { useMessageThread as useSharedMessageThread } from "@repo/hooks/use-message-thread";
import { getSupabaseClient } from "@/lib/supabase";

/** One open message thread (`@repo/hooks/use-message-thread`), read with the phone's client. */
export function useMessageThread(
  channelId: string,
  rootId: string,
  viewerId: string | null,
) {
  const supabase = useMemo(() => getSupabaseClient(), []);
  return useSharedMessageThread(channelId, rootId, viewerId, supabase);
}

/**
 * The channel cache's copy of a message, or `null` while it doesn't hold it
 * (#4297, slice 5): a thread's parent as the channel under the thread keeps
 * it, live through the channel's realtime, which the thread draws in
 * preference to its own read, as web's panel does (`heldRoot`). Reads the
 * cache only; it never fetches.
 */
export function useHeldChannelMessage(
  channelId: string,
  messageId: string | null,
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
      chatMessagesKey(channelId),
    )?.byId[messageId];
    return row?.id === messageId ? row : null;
  }, [queryClient, channelId, messageId]);
  return useSyncExternalStore(subscribe, read, read);
}
