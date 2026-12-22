/**
 * Catch me up (#3946, #8298; `spec/behavior/ai.md` § Catch me up): the
 * summary "While you were away" opens with on Channels, made once when a
 * member comes back to Frapp after hours away. It covers every channel with
 * something new to them, a few lines in all, each tied to the message it
 * came from.
 *
 * The rules and the words both apps and the server share are defined once,
 * here. A client shows a line of a `kind` it does not know as a topic, and
 * reads any `status` but `summarized` as no summary: the card then shows
 * each channel's last message.
 */

/** Away this long from Frapp before the card says what happened (#5464). */
export const AWAY_AFTER_MS = 8 * 60 * 60 * 1000;
/** Fewer new messages than this are quicker to read than to shorten. */
export const AWAY_SUMMARY_MIN_MESSAGES = 10;
/** The most lines a summary holds. */
export const AWAY_SUMMARY_MAX_POINTS = 7;
/** How far back a summary reaches, however long the member was away. */
export const AWAY_SUMMARY_MAX_DAYS = 30;

/**
 * What a line is.
 *
 * - `for_you`: something asked of, assigned to or owed by the reader.
 * - `decision`: something the conversation settled.
 * - `date`: a deadline, a time or a reminder that applies to the channel.
 * - `topic`: something discussed that fits none of the above.
 */
export const AWAY_SUMMARY_POINT_KINDS = [
  "for_you",
  "decision",
  "date",
  "topic",
] as const;
export type AwaySummaryPointKind = (typeof AWAY_SUMMARY_POINT_KINDS)[number];

/** A line's kind, or a topic for one this build does not know. */
export function awaySummaryKind(kind: string): AwaySummaryPointKind {
  return (AWAY_SUMMARY_POINT_KINDS as readonly string[]).includes(kind)
    ? (kind as AwaySummaryPointKind)
    : "topic";
}

/**
 * How a request ended.
 *
 * - `summarized`: `points` stands; every point's quote is in its message.
 * - `too_little`: too few new messages the summary may read.
 * - `not_found`: the model wrote nothing a message backs.
 * - `refused`: the model provider declined.
 * - `unavailable`: nothing was attempted; `reason` says why.
 */
export const AWAY_SUMMARY_STATUSES = [
  "summarized",
  "too_little",
  "not_found",
  "refused",
  "unavailable",
] as const;
export type AwaySummaryStatus = (typeof AWAY_SUMMARY_STATUSES)[number];

export const AWAY_SUMMARY_UNAVAILABLE_REASONS = [
  /** The member has not turned Frapp Intelligence on. */
  "consent_required",
  /** The president has Ask and summaries turned off. */
  "chapter_off",
  /** The president has not turned on channel messages as a source. */
  "chat_off",
  "chapter_limit",
  "member_limit",
  "not_available",
] as const;
export type AwaySummaryUnavailableReason =
  (typeof AWAY_SUMMARY_UNAVAILABLE_REASONS)[number];

/** The words "While you were away" draws, on web and the phone. */
export const AWAY_CARD_WORDS = {
  title: "While you were away",
  close: "Close While you were away",
  /** Said while the summary is being made; drawn as a skeleton. */
  loading: "Loading what you missed",
  report: "Report this",
  /** Where a line came from: "social · Jordan Park". */
  from: (channel: string, author: string | null) =>
    author ? `${channel} · ${author}` : channel,
} as const;
