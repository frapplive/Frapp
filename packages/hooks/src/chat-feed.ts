/**
 * What the live chat feed (the manager's inbox, #3698) has told this device,
 * kept so nothing is asked again that it already answered (#8804): the desktop
 * app's timed re-read slows down while the feed is up, and leaving a chat
 * sends no read stamp when nothing arrived in it since the last one.
 *
 * One per running app, as the manager is. Fed by `useChatActivityHandler`.
 */

/** Since when the feed has been up without a gap, or null while it is down. */
let upSince: number | null = null;

/** When a message from anyone else last arrived, by channel. */
const arrivedAt = new Map<string, number>();

/** The feed is up, with nothing missed from now on. */
export function chatFeedUp(now = Date.now()): void {
  upSince = now;
}

/** The feed dropped: what lands now reaches no one until it is back. */
export function chatFeedDown(): void {
  upSince = null;
}

export function noteChatArrival(channelId: string, now = Date.now()): void {
  arrivedAt.set(channelId, now);
}

export function isChatFeedUp(): boolean {
  return upSince !== null;
}

/**
 * Whether the feed can vouch that nothing arrived in `channelId` since `at`:
 * it was up the whole time and reported nothing. False when it can't say.
 */
export function chatQuietSince(channelId: string, at: number): boolean {
  if (upSince === null || upSince > at) return false;
  return (arrivedAt.get(channelId) ?? Number.NEGATIVE_INFINITY) < at;
}

/** For tests: a device that has heard nothing yet. */
export function resetChatFeed(): void {
  upSince = null;
  arrivedAt.clear();
}
