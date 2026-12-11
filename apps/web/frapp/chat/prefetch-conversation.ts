"use client";

import type { QueryClient } from "@tanstack/react-query";
import { browserKeyValueStore } from "@repo/chat-core/adapters";
import { mergePersistedNotices } from "@repo/chat-core/chat-client";
import {
  createHistoryPageFetcher,
  readNewestPage,
  recordHistoryStart,
} from "@repo/chat-core/history";
import { chatMessagesKey, type ChannelCache } from "@repo/chat-core/types";
import type { FrappClient } from "@repo/hooks";
import type { ChatView } from "@/lib/chat/chat-links";
import { readLastChannel } from "@/lib/chat/last-channel";
import { getRealtimeClient } from "@/lib/realtime/supabase-realtime";
import { realPathFor } from "../preview.js";
import { CHANNEL_PARAM, CONVERSATION_PATHS } from "../shell/open-channel";

/**
 * Whether a URL or stored value looks like a channel ID worth prefetching.
 * Rejects empty strings and multi-word channel names; if a single-word name
 * is passed in the URL, `prefetchQuery` swallows any 400/404 silently and
 * `conversationState` still resolves it by name once `channels` loads.
 */
export function isCandidateChannelId(
  value: string | null | undefined,
): value is string {
  return typeof value === "string" && value.trim().length > 0 && !/\s/.test(value);
}

/** Which chat view a pathname serves, or `null` for non-chat routes. */
export function chatViewForPath(pathname: string): ChatView | null {
  const real = realPathFor(pathname);
  if (
    real === CONVERSATION_PATHS.channels ||
    real.startsWith(`${CONVERSATION_PATHS.channels}/`)
  ) {
    return "channels";
  }
  if (
    real === CONVERSATION_PATHS.direct ||
    real.startsWith(`${CONVERSATION_PATHS.direct}/`)
  ) {
    return "direct";
  }
  return null;
}

/**
 * Identifies a candidate conversation ID for `/chat` or `/messages` from the
 * URL `channel` parameter or the member's `readLastChannel`, or `null` when
 * neither identifies one.
 */
export function candidateChannelIdForRoute(input: {
  pathname: string;
  search: string;
  viewerId: string | null;
  chapterId: string | null;
}): string | null {
  const view = chatViewForPath(input.pathname);
  if (!view) return null;
  const named = new URLSearchParams(input.search).get(CHANNEL_PARAM);
  if (isCandidateChannelId(named)) return named;
  if (!input.viewerId || !input.chapterId) return null;
  const last = readLastChannel(input.viewerId, input.chapterId, view);
  return isCandidateChannelId(last) ? last : null;
}

/**
 * Prefetches the newest page of messages for `channelId` into the exact
 * `chatMessagesKey(channelId)` cache entry `useChatChannel` reads, with
 * `opening: true` so the SDK's channel-open batch (`#7465`) issues one
 * combined `GET /v1/channels/{id}/open` and holds its answer for the
 * mounting thread's side reads, and records `start` so a short channel
 * still reports `hasOlder: false`.
 */
export function prefetchConversationMessages(
  queryClient: QueryClient,
  apiClient: FrappClient,
  channelId: string,
  viewerId: string | null,
): void {
  void queryClient.prefetchQuery<ChannelCache>({
    queryKey: chatMessagesKey(channelId),
    staleTime: Infinity,
    queryFn: async () => {
      const fetchPage = createHistoryPageFetcher(
        apiClient,
        getRealtimeClient(),
      );
      const { cache, start } = await readNewestPage(
        queryClient,
        channelId,
        fetchPage,
        { opening: true },
      );
      recordHistoryStart(queryClient, channelId, start);
      return mergePersistedNotices(cache, {
        channelId,
        viewerId,
        kv: browserKeyValueStore,
      });
    },
  });
}
