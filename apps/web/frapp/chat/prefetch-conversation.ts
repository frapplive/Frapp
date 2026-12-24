"use client";

import type { QueryClient } from "@tanstack/react-query";
import { CHANNEL_OPEN_HOLD_MS } from "@repo/api-sdk";
import { browserKeyValueStore } from "@repo/chat-core/adapters";
import { mergePersistedNotices } from "@repo/chat-core/chat-client";
import {
  createHistoryPageFetcher,
  readNewestPage,
  recordHistoryStart,
} from "@repo/chat-core/history";
import { trackNewestRead } from "@repo/chat-core/newest-read";
import { chatMessagesKey, type ChannelCache } from "@repo/chat-core/types";
import type { FrappClient } from "@repo/hooks";
import { getRealtimeClient } from "@/lib/realtime/supabase-realtime";

/**
 * Whether a URL or stored value looks like a channel ID worth prefetching.
 * Rejects empty strings and multi-word channel names; if a single-word name
 * is passed in the URL, `prefetchQuery` swallows any 400/404 silently and
 * `conversationState` still resolves it by name once `channels` loads.
 */
export function isCandidateChannelId(
  value: string | null | undefined,
): value is string {
  return (
    typeof value === "string" && value.trim().length > 0 && !/\s/.test(value)
  );
}

/**
 * Prefetches the newest page of messages for `channelId` into the exact
 * `chatMessagesKey(channelId)` cache entry `useChatChannel` reads:
 *
 * - Runs with `opening: true` so the SDK's channel-open batch (`#7465`) issues
 *   one combined `GET /v1/channels/{id}/open` and holds its answer for the
 *   mounting thread's side reads.
 * - Reads through `trackNewestRead` (`#7745`) so the channel's initial
 *   `SUBSCRIBED` event skips redundant REST backfill when the inbox stayed
 *   live with zero activity.
 * - Records `start` via `recordHistoryStart` so a short channel still reports
 *   `hasOlder: false`.
 * - Uses `CHANNEL_OPEN_HOLD_MS` for `staleTime` and `gcTime` (never pinning
 *   with `staleTime: Infinity`), so an unobserved prefetch expires alongside
 *   the held `/open` parts rather than serving stale reaction/poll tallies for
 *   the hours a channel is kept; once `useChatChannel` mounts and observes the
 *   entry, TanStack Query upgrades `gcTime` to `CHANNEL_MESSAGES_GC_TIME`.
 */
export function prefetchConversationMessages(
  queryClient: QueryClient,
  apiClient: FrappClient,
  channelId: string,
  viewerId: string,
): void {
  const key = chatMessagesKey(channelId);
  if (queryClient.getQueryData<ChannelCache>(key) !== undefined) return;
  void queryClient.prefetchQuery<ChannelCache>({
    queryKey: key,
    staleTime: CHANNEL_OPEN_HOLD_MS,
    gcTime: CHANNEL_OPEN_HOLD_MS,
    queryFn: async () => {
      const newest = await trackNewestRead(channelId, async () => {
        const { cache, start } = await readNewestPage(
          queryClient,
          channelId,
          createHistoryPageFetcher(apiClient, getRealtimeClient()),
          { opening: true },
        );
        recordHistoryStart(queryClient, channelId, start);
        return cache;
      });
      return mergePersistedNotices(newest, {
        channelId,
        viewerId,
        kv: browserKeyValueStore,
      });
    },
  });
}
