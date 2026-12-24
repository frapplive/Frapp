import { newestConfirmed } from "./cache";
import { chatRealtime } from "./realtime-manager";
import type { ChannelCache } from "./types";

/**
 * Runs a read of a channel's newest page and tells the realtime manager when
 * it starts and what it brought, so the channel's join reads only what the
 * page missed (`beginNewestRead`). Every read into a thread's cache goes
 * through here: each app's thread query, web's prefetch of the conversation
 * it opens on, and the phone's read of a tapped notification's chat.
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
