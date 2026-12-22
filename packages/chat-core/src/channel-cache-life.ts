/*
 * How long both apps keep a channel's messages, in a module with no imports
 * so that the phone's `lib/launch/first-paint-cache.ts`, which
 * `lib/query-client.ts` loads, can read it without pulling the chat history
 * reader in with it.
 */

/**
 * How long a channel's messages stay cached once no screen shows them. Each
 * app's thread query (`use-chat-channel.ts`) and the phone's read-ahead
 * (`prefetch-channel.ts`) use the same value, so a page read ahead outlives
 * the walk from chat home to the channel.
 *
 * Four hours, so a channel read earlier in an evening paints at once however
 * the network is doing (2026-12-19, FRAPP-MOBILE-2C: a channel last read about
 * an hour before had been collected at 30 minutes, and opened as a skeleton
 * through a minute-long outage after the phone came back from the
 * background; web dropped its own at ten minutes until #7607). The realtime
 * join's backfill reads what arrived since, and a gap longer than one page is
 * rebuilt from the newest page (`mergeSincePage`), so an older copy is never
 * drawn with a hole in it.
 */
export const CHANNEL_MESSAGES_GC_TIME = 4 * 60 * 60_000;

/**
 * A kept channel older than this is read again behind its rows when its
 * thread opens ({@link isKeptChannelDue}). Nothing keeps a channel current
 * while no thread shows it, and the join's backfill adds only newer rows, so
 * votes, reactions, reply counts and pins on kept rows go stale.
 */
const CHANNEL_REREAD_AFTER_MS = 30 * 60_000;

/** Whether a channel's kept copy, last written at `keptSince`, is due its re-read. */
export function isKeptChannelDue(keptSince: number | undefined): boolean {
  return (
    keptSince !== undefined && Date.now() - keptSince > CHANNEL_REREAD_AFTER_MS
  );
}
