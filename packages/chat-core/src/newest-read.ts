import type { QueryClient } from "@tanstack/react-query";
import { newestConfirmed } from "./cache";
import {
  readNewestPage,
  recordHistoryStart,
  type FetchHistoryPage,
} from "./history";
import { chatRealtime } from "./realtime-manager";
import type { ChannelCache } from "./types";

/**
 * Runs a read of a channel's newest page and tells the realtime manager when
 * it starts and what it brought, so the channel's join reads only what the
 * page missed (`beginNewestRead`). Every read into a thread's cache goes
 * through here: each app's thread query, and the reads ahead of a thread
 * ({@link readNewestAhead}).
 */
export async function trackNewestRead(
  channelId: string,
  readNewest: () => Promise<ChannelCache>,
): Promise<ChannelCache> {
  const read = chatRealtime.beginNewestRead(channelId);
  try {
    const newest = await readNewest();
    read.complete(newestConfirmed(newest)?.id ?? null);
    return newest;
  } catch (error) {
    read.fail();
    throw error;
  }
}

/**
 * A thread's newest page read before the thread is up, as its own query would
 * read it, for that query to find or join: web's prefetch of the conversation
 * it opens on, and the phone's read of a tapped notification's chat.
 */
export function readNewestAhead(
  queryClient: QueryClient,
  channelId: string,
  fetchPage: FetchHistoryPage,
  options?: { opening?: boolean },
): Promise<ChannelCache> {
  return trackNewestRead(channelId, async () => {
    const { cache, start } = await readNewestPage(
      queryClient,
      channelId,
      fetchPage,
      options,
    );
    recordHistoryStart(queryClient, channelId, start);
    return cache;
  });
}
