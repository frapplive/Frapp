/**
 * Which deleted messages a conversation still draws (Paul, 2026-12-01).
 *
 * A deleted message leaves the conversation: no "[message deleted]" row in a
 * channel, a DM or a message thread, so the messages either side of it read
 * as if it was never sent (the same sender's run joins up again across it).
 * Two places still say it was deleted, because each would otherwise point at
 * nothing:
 *
 * - A reply's quote of it (`replyPreviewText` reads the placeholder), so the
 *   reply keeps the context that it answered something now gone.
 * - A message-thread parent that still has replies to read, which stays as
 *   the placeholder carrying its thread card: dropping it would strand the
 *   replies, since the card is the only way into them.
 *
 * `spec/behavior/chat/README.md` § Edit and delete owns the rule.
 */

/** The fields the rule reads, so a test fixture need not build a whole row. */
export interface DeletableMessage {
  is_deleted?: boolean | null;
  thread?: {
    reply_count: number;
    last_reply?: unknown;
  } | null;
}

/**
 * Whether a message is drawn in a conversation's list of messages.
 *
 * Every message that isn't deleted is. A deleted one is only while it is a
 * thread parent with a reply left to read: `last_reply`, the newest reply
 * that isn't deleted. `reply_count` counts only those too since #6504, but a
 * read that masks can withhold a blocked replier's `last_reply` while the
 * count stays, so `last_reply` decides. `normalizeRow` reads an absent one as
 * `null`: no reply left, or a read that withheld a blocked replier's (then the
 * parent goes too, with the only reply the viewer could have read).
 */
export function drawnInConversation(message: DeletableMessage): boolean {
  if (!message.is_deleted) return true;
  const thread = message.thread;
  if (!thread || thread.reply_count <= 0) return false;
  return thread.last_reply != null;
}

/**
 * Whether the loaded messages reach back to a read cursor: the oldest of them,
 * drawn or not, is at or before it. The "New messages" divider reads its rows
 * for this, and a deleted message is not among them, so a window whose only
 * read messages were deleted since would otherwise send it paging history
 * for a cursor it already holds.
 */
export function loadedReachesCursor(
  messages: readonly { created_at: string }[],
  mark: { lastReadAt: string } | null,
): boolean {
  const oldest = messages[0];
  if (!mark || !oldest) return false;
  const at = Date.parse(oldest.created_at);
  const cursor = Date.parse(mark.lastReadAt);
  return Number.isFinite(at) && Number.isFinite(cursor) && at <= cursor;
}
