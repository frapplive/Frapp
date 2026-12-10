export const CHAT_REACTION_PUSH_REPOSITORY = 'CHAT_REACTION_PUSH_REPOSITORY';

/**
 * What a reaction may do about its message's author (#7559):
 *
 * - `push`: this reaction won the message's claim (the first reaction, or the
 *   first since the last ping's window ran out), so it pings the author.
 * - `fold`: a ping went out within the window; this reaction joins the in-app
 *   row it wrote (`notificationId`, null while that row is still being
 *   written or when the author's switch kept it from being written) and pings
 *   nobody. `since` is when that window opened.
 * - `gone`: the message was deleted meanwhile.
 */
export type ChatReactionPushClaim =
  | { outcome: 'push' }
  | { outcome: 'fold'; since: string; notificationId: string | null }
  | { outcome: 'gone' };

/** `chat_reaction_pushes` (`20261210153314_chat_reaction_pushes.sql`). API-only. */
export interface IChatReactionPushRepository {
  /**
   * Claim the right to ping the author of `messageId`, atomically, so two
   * reactions at the same moment send one ping between them. A ping older
   * than `windowMs` no longer holds the claim.
   */
  claim(messageId: string, windowMs: number): Promise<ChatReactionPushClaim>;
  /** Give the claim back after a ping that failed, so the next reaction pings. */
  release(messageId: string): Promise<void>;
  /** Record the in-app row the winning ping wrote, for later folds. */
  recordNotification(messageId: string, notificationId: string): Promise<void>;
}
