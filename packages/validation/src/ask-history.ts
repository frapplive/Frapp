import { z } from "zod";
import { AskAnswerSchema } from "./ask";

/**
 * Ask History (#7363, #7364; Paul's picks on #4704, 2026-11-22;
 * `spec/behavior/ai.md` § One conversation): a member's chats with Frapp,
 * kept on the server so they can come back to them on any device. Only the
 * member sees them. A chat is kept 90 days after it was last opened, or
 * less when the member deletes it, turns AI off, leaves the chapter or
 * deletes their account.
 *
 * Defined once, here, for the API that stores and serves them and for web
 * and the phone that read them.
 */

/** How long a chat is kept after it was last opened. */
export const ASK_HISTORY_KEEP_DAYS = 90;

/** A chat's name is cut from its first question to at most this. */
export const ASK_HISTORY_TITLE_MAX_LENGTH = 60;

/** The longest name a member can give a chat. */
export const ASK_HISTORY_RENAME_MAX_LENGTH = 80;

/**
 * A chat's name from its first question, with no model call: the question
 * on one line, cut at a word boundary to {@link ASK_HISTORY_TITLE_MAX_LENGTH}
 * with an ellipsis when it was longer.
 */
export function askHistoryTitle(question: string): string {
  const line = question.replace(/\s+/g, " ").trim();
  if (line.length <= ASK_HISTORY_TITLE_MAX_LENGTH) return line;
  // Cut by characters, not UTF-16 units, so an emoji is never split in half.
  let cut = "";
  for (const char of line) {
    if (cut.length + char.length > ASK_HISTORY_TITLE_MAX_LENGTH - 1) break;
    cut += char;
  }
  const space = cut.lastIndexOf(" ");
  // A first word longer than half the limit is cut where it stands.
  const head =
    space >= ASK_HISTORY_TITLE_MAX_LENGTH / 2 ? cut.slice(0, space) : cut;
  return `${head.replace(/[\s,.;:!?-]+$/, "")}…`;
}

/** One chat in the member's list (`GET /v1/ai/ask/conversations`). */
export const AskConversationSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  created_at: z.string(),
  /** When a turn was last added or the chat was renamed. */
  updated_at: z.string(),
  /** When the member last opened it. The 90 days run from here. */
  last_opened_at: z.string(),
});
export type AskConversationSummary = z.infer<
  typeof AskConversationSummarySchema
>;

/**
 * A card a turn ended in, by its suggestion id when one was saved. Reading
 * it back, a client lists the member's waiting requests and shows the card
 * when it is still there, and "No longer waiting" when it is not.
 */
export const AskConversationCardSchema = z.object({
  status: z.string(),
  suggestion_id: z.string().nullable(),
});
export type AskConversationCard = z.infer<typeof AskConversationCardSchema>;

/** One saved turn of a chat. */
export const AskConversationTurnSchema = z.object({
  position: z.number().int().min(0),
  question: z.string(),
  /**
   * The answer as it was shown, without what is live only (its report
   * receipt, its contact cards and its card notes). Null on a turn that
   * ended in a card.
   */
  answer: AskAnswerSchema.nullable(),
  /** The card the turn ended in, or null. */
  card: AskConversationCardSchema.nullable(),
  /**
   * The answer was taken out: it used channel messages whose author no
   * longer shares them with AI, or, when the chat was opened, something its
   * owner can no longer open (a channel, a message, a document, minutes,
   * backwork, a live read their role no longer allows, or a member they have
   * blocked; #7425). `answer.text` is then empty and `answer.sources` too,
   * and the question and any card ids stay. A client shows
   * {@link ASK_HISTORY_COPY}`.removedAnswer` in its place, which gives no
   * reason, so it never says which kind of thing went.
   */
  removed: z.boolean(),
  created_at: z.string(),
});
export type AskConversationTurn = z.infer<typeof AskConversationTurnSchema>;

/** One chat with its turns (`GET /v1/ai/ask/conversations/{id}`). */
export const AskConversationSchema = AskConversationSummarySchema.extend({
  turns: z.array(AskConversationTurnSchema),
});
export type AskConversation = z.infer<typeof AskConversationSchema>;

/** `PATCH /v1/ai/ask/conversations/{id}`. */
export const AskConversationRenameSchema = z.object({
  title: z.string().trim().min(1).max(ASK_HISTORY_RENAME_MAX_LENGTH),
});
export type AskConversationRename = z.infer<typeof AskConversationRenameSchema>;

/** The words web and the phone share for History. */
export const ASK_HISTORY_COPY = {
  /** In place of an answer taken out (`removed`). */
  removedAnswer:
    "This answer used something you can no longer open.",
} as const;
