/**
 * The day's sign-ups in the recruitment card channel (#5985,
 * `spec/behavior/ifc-recruitment.md` § What a submission does, 5): a chat
 * message of `kind: "rush_signups"`, one a day, written only by the API's
 * `RushSignupsCardService`.
 *
 * The payload is the day and nothing else: no name, no count. The card on
 * web and the phone fills itself from the reader's own recruitment read, so
 * a prospect who deletes their information leaves it at once. One reader
 * here for the API and both apps.
 */
export interface RushSignupsCardPayload {
  /** The day it is for, `YYYY-MM-DD`, on the channel's readers' clock. */
  day: string;
  /** That day's first instant, and the next day's, as ISO instants. */
  starts_at: string;
  ends_at: string;
  /**
   * When the newest sign-up came in. It changes with each one, which is how
   * a card already on screen knows to read again.
   */
  newest_at: string;
}

/**
 * The screen "Recruitment cards stopped" opens (its `data.target.screen`):
 * Recruitment in Settings, at the card channel. Not `rush`, which is the
 * pipeline's: a visit there would mark this read unseen (#8526).
 */
export const RUSH_SETTINGS_NOTIFICATION_SCREEN = "rush_settings";

/** What a reply quote or a pin calls the card. */
export const RUSH_SIGNUPS_CARD_LABEL = "Sign-ups";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const instant = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

/** The card's payload, or `null` when it doesn't read as one. */
export function readRushSignupsCardPayload(
  payload: unknown,
): RushSignupsCardPayload | null {
  if (!payload || typeof payload !== "object") return null;
  const { day, starts_at, ends_at, newest_at } = payload as Record<
    string,
    unknown
  >;
  if (typeof day !== "string" || !DAY.test(day) || !instant(day)) return null;
  if (!instant(starts_at) || !instant(ends_at) || !instant(newest_at)) {
    return null;
  }
  return { day, starts_at, ends_at, newest_at };
}

/**
 * The message's `content`: what a push, a search and a build that can't draw
 * the card show. "Sign-ups on Monday, December 21".
 */
export function rushSignupsCardFallback(day: string): string {
  const words = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
  return `${RUSH_SIGNUPS_CARD_LABEL} on ${words}`;
}
