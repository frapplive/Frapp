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
 * thread parent with a reply left to read: `reply_count` counts deleted
 * replies too, so it also needs `last_reply`, the newest reply that isn't
 * deleted. `null` there means none is left (or the server withheld a
 * blocked replier's), while `undefined` is a row from a server that predates
 * the field, read as having one so its replies stay reachable.
 */
export function drawnInConversation(message: DeletableMessage): boolean {
  if (!message.is_deleted) return true;
  const thread = message.thread;
  if (!thread || thread.reply_count <= 0) return false;
  return thread.last_reply !== null;
}

/**
 * The rows a conversation draws, in their order, without the deleted messages
 * it leaves out (`drawnInConversation`). Returns the same array when nothing
 * is left out, so a memo keyed on it doesn't churn.
 */
export function withoutDeletedRows<R extends { message: DeletableMessage }>(
  rows: R[],
): R[] {
  if (rows.every((row) => drawnInConversation(row.message))) return rows;
  return rows.filter((row) => drawnInConversation(row.message));
}
