"use client";

import type { QueryClient } from "@tanstack/react-query";
import { CHANNEL_OPEN_HOLD_MS } from "@repo/api-sdk";
import { browserKeyValueStore } from "@repo/chat-core/adapters";
import { newestConfirmed } from "@repo/chat-core/cache";
import { mergePersistedNotices } from "@repo/chat-core/chat-client";
import {
  createHistoryPageFetcher,
  readNewestPage,
  recordHistoryStart,
} from "@repo/chat-core/history";
import { chatRealtime } from "@repo/chat-core/realtime-manager";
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
  return typeof value === "string" && value.trim().length > 0 && !/\s/.test(value);
}

/**
 * Prefetches the newest page of messages for `channelId` into the exact
 * `chatMessagesKey(channelId)` cache entry `useChatChannel` reads:
 *
 * - Runs with `opening: true` so the SDK's channel-open batch (`#7465`) issues
 *   one combined `GET /v1/channels/{id}/open` and holds its answer for the
 *   mounting thread's side reads.
 * - Registers `chatRealtime.beginNewestRead(channelId)` (`#7745`) so the
 *   channel's initial `SUBSCRIBED` event skips redundant REST backfill when
 *   `INBOX_TOPIC` stayed live with zero activity.
 * - Records `start` via `recordHistoryStart` so a short channel still reports
 *   `hasOlder: false`.
 * - Uses `CHANNEL_OPEN_HOLD_MS` for `staleTime` and `gcTime` (never pinning
 *   with `staleTime: Infinity`), so an unobserved prefetch expires alongside
 *   the held `/open` parts rather than serving stale reaction/poll tallies for
 *   the 10-minute cache lifetime; once `useChatChannel` mounts and observes
 *   the entry, TanStack Query upgrades `gcTime` to the provider's default.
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
      const read = chatRealtime.beginNewestRead(channelId);
      let result: Awaited<ReturnType<typeof readNewestPage>>;
      try {
        const fetchPage = createHistoryPageFetcher(
          apiClient,
          getRealtimeClient(),
        );
        result = await readNewestPage(
          queryClient,
          channelId,
          fetchPage,
          { opening: true },
        );
      } catch (error) {
        read.fail();
        throw error;
      }
      recordHistoryStart(queryClient, channelId, result.start);
      read.complete(newestConfirmed(result.cache)?.id ?? null);
      return mergePersistedNotices(result.cache, {
        channelId,
        viewerId,
        kv: browserKeyValueStore,
      });
    },
  });
}
