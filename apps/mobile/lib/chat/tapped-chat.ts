import type { QueryClient } from "@tanstack/react-query";
import { CHANNEL_MESSAGES_GC_TIME } from "@repo/chat-core/channel-cache-life";
import {
  readNewestPage,
  readOpenPage,
  recordHistoryStart,
} from "@repo/chat-core/history";
import { isKeptChannelDue } from "@repo/chat-core/kept-channel";
import { trackNewestRead } from "@repo/chat-core/newest-read";
import { chatMessagesKey, type ChannelCache } from "@repo/chat-core/types";
import type { FrappClient } from "@repo/hooks";
import type { TappedChat } from "@/lib/notifications/targets";

/**
 * Starts reading the chat a tapped notification opens, before its screen is
 * up (#8982). Left to the screen, the read went out about a second after the
 * tap, behind the access check and the app's own launch reads, and the member
 * sat in front of the copy kept from their last visit.
 *
 * It is the thread's own newest-page read, into the key the thread reads, so
 * the thread joins it (`useChatChannel`) rather than sending another. One
 * request brings the messages and their reactions, and it may be sent while
 * the access check is out: its answer is held until the check passes
 * (`access-hold.ts` in `@repo/hooks`).
 *
 * Nothing is read when the phone already holds the message in a copy the
 * thread would not read again either (`isKeptChannelDue`). A read that fails
 * leaves the thread as it would be after its own read failed.
 *
 * Returns whether the message was already here.
 */
export function readTappedChat(
  queryClient: QueryClient,
  apiClient: FrappClient,
  { channelId, messageId }: TappedChat,
): boolean {
  const queryKey = chatMessagesKey(channelId);
  const kept = queryClient.getQueryData<ChannelCache>(queryKey);
  const here =
    messageId !== null && kept?.byId[messageId]?._status === "confirmed";
  if (here && !isKeptChannelDue(queryClient, channelId)) return here;
  // Never rejects: a failure is the query's, which the thread shows.
  void queryClient.prefetchQuery<ChannelCache>({
    queryKey,
    staleTime: 0,
    gcTime: CHANNEL_MESSAGES_GC_TIME,
    queryFn: () =>
      trackNewestRead(channelId, async () => {
        const { cache, start } = await readNewestPage(
          queryClient,
          channelId,
          () => readOpenPage(apiClient, channelId),
        );
        recordHistoryStart(queryClient, channelId, start);
        return cache;
      }),
  });
  return here;
}
