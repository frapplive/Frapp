/**
 * Chat hints (#6296, `spec/behavior/ai.md` § Hints on your own message): when
 * a member sends a message that names a day or a time, Frapp may show that
 * member alone a quiet line under it, offering to put it on the calendar.
 *
 * The gate below is the cheap test both clients run before they ask, and the
 * server runs again before any model call. It is deliberately loose about
 * what counts as a day or a time and strict about everything else: a message
 * that passes still has to be read by a model, and most chat never passes.
 */

/** A message longer than this is not read for a hint. */
export const CHAT_HINT_MAX_LENGTH = 1_000;
/** A hint is asked for only this soon after the message was sent. */
export const CHAT_HINT_MAX_AGE_MINUTES = 10;
/** The most hints one member is read for in an hour. */
export const CHAT_HINT_HOURLY_MAX = 20;

// Whole weekday names, and the short forms that are not also words ("sat",
// "sun" and "wed" are).
const WEEKDAY =
  "(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|tues|thurs|weds)";
const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

/** Words and shapes that name a day. */
const DAY_PATTERNS: readonly RegExp[] = [
  /\b(?:today|tonight|tomorrow|tmrw|tmr|tmw|this (?:morning|afternoon|evening|weekend)|next week(?:end)?)\b/i,
  new RegExp(`\\b${WEEKDAY}\\b`, "i"),
  new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, "i"),
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`, "i"),
  // 12/5 or 12/5/26. A score such as 3/10 passes too; the model reads it
  // as no event, which costs one small call.
  /\b(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])(?:\/(?:\d{2}|\d{4}))?\b/,
];

/** Words and shapes that name a time of day. */
const TIME_PATTERNS: readonly RegExp[] = [
  /\b(?:[01]?\d|2[0-3]):[0-5]\d\s*(?:a\.?m\.?|p\.?m\.?)?(?![\d:])/i,
  /\b(?:0?[1-9]|1[0-2])\s*(?:a\.?m\.?|p\.?m\.?)(?![a-z])/i,
  /(?:\bat|@)\s*(?:0?[1-9]|1[0-2])\b(?!\s*(?:%|people|members|points|pts|times|of\b))/i,
  /\b(?:noon|midnight)\b/i,
];

/** Words that ask for something to be done (#6301). */
const REQUEST_PATTERNS: readonly RegExp[] = [
  /\b(?:can|could|would|will|can't|cant)\s+(?:you|someone|somebody|anyone|any ?one|y'?all)\b/i,
  /\bplease\b/i,
  /\bneed(?:s)?\s+(?:someone|somebody|you|a volunteer|volunteers)\b/i,
  /\b(?:don'?t forget|remember|make sure|be sure)\s+to\b/i,
  /\b(?:to-?do|todo|in charge of|responsible for)\b/i,
];

/** And someone it is asked of: a mention, or "someone". */
const AIMED_PATTERNS: readonly RegExp[] = [
  /(?:^|\s)@[A-Za-z]/,
  /\b(?:you|someone|somebody|anyone|any ?one|y'?all|volunteers?)\b/i,
];

/**
 * Whether a message reads as a to-do asked of someone (#6301): a request
 * ("can you", "please", "need someone") aimed at a mention or "someone".
 */
export function chatHintTodo(text: string): boolean {
  return (
    REQUEST_PATTERNS.some((pattern) => pattern.test(text)) &&
    AIMED_PATTERNS.some((pattern) => pattern.test(text))
  );
}

/**
 * Whether a message is worth reading for a hint: it names a day or a time,
 * or asks someone to do something, is not too long, and is not a command.
 * Kinds of message other than plain text (a poll, a GIF, a system line) are
 * the caller's to leave out.
 */
export function chatHintGate(text: string): boolean {
  const body = text.trim();
  if (body.length === 0 || body.length > CHAT_HINT_MAX_LENGTH) return false;
  if (body.startsWith("/")) return false;
  return chatHintNamesWhen(body) || chatHintTodo(body);
}

/**
 * Whether a message names a day or a time: what an event hint needs. The
 * server offers an event only on this, and a to-do only on
 * {@link chatHintTodo}, so a message that passed the gate as one is never
 * read for the other.
 */
export function chatHintNamesWhen(text: string): boolean {
  return (
    DAY_PATTERNS.some((pattern) => pattern.test(text)) ||
    TIME_PATTERNS.some((pattern) => pattern.test(text))
  );
}

/** The hint line's words, shared by web and the phone (#6299). */
export const CHAT_HINT_COPY = {
  /** The action on a hint for an event not on the calendar. */
  makeEvent: "Make it an event",
  /**
   * The second action, when the chapter has met weekly under that name with
   * no series (#6300): the same meeting, repeating weekly.
   */
  makeWeekly: "Make it weekly",
  /** The action on a hint for a to-do (#6301). */
  makeTask: "Make it a task",
  /** The action on a hint for an event already there. */
  openEvent: "Open",
  /** The dismiss control's accessible name. */
  dismiss: "Dismiss hint",
  /** Said to a screen reader with the line, since nobody else sees it. */
  onlyYou: "Only you can see this.",
} as const;

/**
 * A to-do hint's fact (#6301): what it is and, when the message said, when
 * it is due ("Friday", "tomorrow at 9 PM").
 */
export function chatHintTodoFact(title: string, due: string | null): string {
  return due ? `To-do: ${title}, due ${due}` : `To-do: ${title}`;
}

/**
 * The hint's fact, from its event's name and its day and time as
 * `@repo/formatting` words them ("tomorrow at 9:00 PM").
 */
export function chatHintFact(
  status: "proposed" | "on_calendar",
  name: string,
  when: string,
): string {
  return status === "proposed"
    ? `No ${name} on the calendar ${when}`
    : `${name} is on the calendar ${when}`;
}
