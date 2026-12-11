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
 * What a chat made, as a symbol on its row (#7369; R11History): the kinds of
 * card it turned into a real record. A calendar for an event, a check for a
 * task, a star for points.
 */
export const ASK_HISTORY_MADE = ["event", "task", "points"] as const;
export type AskHistoryMade = (typeof ASK_HISTORY_MADE)[number];

/**
 * The symbol a suggestion's kind (`ai_suggestions.kind`) shows as once it
 * was accepted, or null for a kind with none.
 */
export function askHistoryMadeKind(kind: string): AskHistoryMade | null {
  switch (kind) {
    case "event":
    case "new_event":
      return "event";
    case "task":
      return "task";
    case "points":
      return "points";
    default:
      return null;
  }
}

/** One row of History: the chat, how long it is and what it made. */
export const AskConversationListItemSchema =
  AskConversationSummarySchema.extend({
    /** How many questions (turns) it holds. */
    questions: z.number().int().min(0),
    /**
     * The kinds of card it turned into real records, in
     * {@link ASK_HISTORY_MADE} order. Read live: a card dismissed, expired
     * or still waiting adds nothing.
     */
    made: z.array(z.enum(ASK_HISTORY_MADE)),
  });
export type AskConversationListItem = z.infer<
  typeof AskConversationListItemSchema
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

/** The words web and the phone share for History (R11History, R15Ask). */
export const ASK_HISTORY_COPY = {
  /** In place of an answer taken out (`removed`). */
  removedAnswer:
    "This answer used something you can no longer open.",
  /** The page's title, and the header button's name. */
  title: "History",
  /** Under the list, and under the empty state. */
  kept: "Kept for 90 days. Only you can see these.",
  empty: "No conversations yet",
  rename: "Rename",
  delete: "Delete conversation",
  /** The row's ··· button. */
  more: (title: string) => `More for ${title}`,
  /** A row's second line: "9:34 PM · 6 questions". */
  rowMeta: (time: string, questions: number) =>
    `${time} · ${questions} ${questions === 1 ? "question" : "questions"}`,
  /** The symbols' names, for a screen reader. */
  made: {
    event: "Made an event",
    task: "Made a task",
    points: "Gave points",
  } satisfies Record<AskHistoryMade, string>,
  deleteTitle: "Delete this conversation?",
  deleteBody: (title: string) =>
    `“${title}” leaves your History. Anything Frapp made for you stays.`,
  cancel: "Cancel",
  confirmDelete: "Delete",
  /** The rename field's name. */
  renameLabel: "Conversation name",
  save: "Save",
  /** The search field past {@link ASK_HISTORY_SEARCH_FROM} chats. */
  search: "Search conversations",
  noMatch: "No conversations match",
  loadFailed: "History couldn't load.",
  openFailed: "This conversation couldn't open.",
  gone: "This conversation is no longer here.",
  tryAgain: "Try again",
  renameFailed: "Couldn't rename it. Try again.",
  deleteFailed: "Couldn't delete it. Try again.",
  /** A card a saved turn ended in that no longer waits or was never made. */
  cardGone: "No longer waiting",
} as const;

/** History shows a search field once it holds more chats than this (#4704). */
export const ASK_HISTORY_SEARCH_FROM = 15;

/** History's rows whose title holds every word of `query`, in order. */
export function filterAskHistory<T extends { title: string }>(
  rows: readonly T[],
  query: string,
): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((row) => {
    const title = row.title.toLowerCase();
    return words.every((word) => title.includes(word));
  });
}

/** A day group's heading kind: Today, Yesterday, a weekday, or a date. */
export interface AskHistoryDay<T> {
  /** The local day, `YYYY-MM-DD`: a list key. */
  key: string;
  label: string;
  rows: T[];
}

/**
 * History's rows grouped by the local day each was last opened, newest
 * first (R11History): Today, Yesterday, a weekday name within the last week,
 * then the full date ("Wednesday, November 18"). Rows keep their order.
 */
export function groupAskHistory<T extends { last_opened_at: string }>(
  rows: readonly T[],
  now: Date,
  locale?: string,
): AskHistoryDay<T>[] {
  const today = startOfDay(now);
  const days: AskHistoryDay<T>[] = [];
  for (const row of rows) {
    const at = new Date(row.last_opened_at);
    const day = startOfDay(at);
    const key = dayKey(day);
    const last = days.at(-1);
    if (last && last.key === key) {
      last.rows.push(row);
      continue;
    }
    days.push({ key, label: dayLabel(day, today, locale), rows: [row] });
  }
  return days;
}

/** A row's time, in the member's clock: "9:34 PM". */
export function askHistoryTime(iso: string, locale?: string): string {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dayKey(day: Date): string {
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const date = String(day.getDate()).padStart(2, "0");
  return `${day.getFullYear()}-${month}-${date}`;
}

/** Whole calendar days from `day` to `today`, safe across a clock change. */
function daysBetween(day: Date, today: Date): number {
  const a = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((b - a) / 86_400_000);
}

function dayLabel(day: Date, today: Date, locale?: string): string {
  const ago = daysBetween(day, today);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) {
    return day.toLocaleDateString(locale, { weekday: "long" });
  }
  return day.toLocaleDateString(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(day.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}
