import type { QueryClient } from "@tanstack/react-query";
import { CHANNEL_MESSAGES_GC_TIME } from "@repo/chat-core/channel-cache-life";
import { createOpenPageFetcher } from "@repo/chat-core/history";
import { isKeptChannelDue } from "@repo/chat-core/kept-channel";
import { readNewestAhead } from "@repo/chat-core/newest-read";
import {
  chatMessagesKey,
  messageCacheKey,
  type ChannelCache,
} from "@repo/chat-core/types";
import type { FrappClient } from "@repo/hooks";
import { accessCheck } from "@repo/hooks/access-hold";
import { readThreadAhead } from "@repo/hooks/thread-reads";
import type { TappedChat } from "@/lib/notifications/targets";
import { getSupabaseClient } from "@/lib/supabase";

/**
 * Starts reading the chat a tapped notification opens, before its screen is
 * up (#8982). Left to the screen, the read went out about a second after the
 * tap, behind the access check and the app's own launch reads, and the member
 * sat in front of the copy kept from their last visit.
 *
 * It is the thread's own newest-page read, into the key the thread reads, so
 * the thread joins it (`useChatChannel`) rather than sending another. One
 * request brings the messages, their reactions and what the screen's other
 * reads then ask for (`channel-open-batch.ts` in `@repo/api-sdk`), and it may
 * be sent while the access check is out: its answer is held until the check
 * passes (`access-hold.ts` in `@repo/hooks`).
 *
 * Nothing is read when the phone already holds the message in a copy the
 * thread would not read again either (`isKeptChannelDue`).
 *
 * A reply inside a thread is the thread's to read, not the channel's, so its
 * own reads start instead (`readThreadAhead`, #9003), and those wait for the
 * access check: only a chat's read may be sent while it is out.
 *
 * Returns whether the message was already here.
 */
export function readTappedChat(
  queryClient: QueryClient,
  apiClient: FrappClient,
  { channelId, threadRootId, messageId }: TappedChat,
): boolean {
  const kept = queryClient.getQueryData<ChannelCache>(
    messageCacheKey(channelId, threadRootId),
  );
  const here =
    messageId !== null && kept?.byId[messageId]?._status === "confirmed";
  if (threadRootId) {
    const read = () =>
      readThreadAhead(
        queryClient,
        apiClient,
        channelId,
        threadRootId,
        getSupabaseClient(),
      );
    const check = accessCheck();
    // Refused, there is nothing to read.
    if (check) void check.then(read, () => undefined);
    else read();
    return here;
  }
  if (here && !isKeptChannelDue(queryClient, channelId)) return here;
  // Never rejects: a failure is the query's, which the thread shows.
  void queryClient.prefetchQuery<ChannelCache>({
    queryKey: chatMessagesKey(channelId),
    staleTime: 0,
    gcTime: CHANNEL_MESSAGES_GC_TIME,
    queryFn: () =>
      readNewestAhead(
        queryClient,
        channelId,
        createOpenPageFetcher(apiClient, getSupabaseClient()),
      ),
  });
  return here;
}
