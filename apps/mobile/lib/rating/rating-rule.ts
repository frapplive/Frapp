/**
 * Who is asked to rate Frapp, and how long after what (#9409;
 * `spec/ui/mobile/patterns.md` § Rating prompt).
 */
export const RATING_RULE = {
  /** Days since they joined Frapp. */
  joinedDays: 7,
  /** Different days they have used the phone app on. */
  daysUsed: 5,
  /** Messages they have sent from this phone. */
  messages: 5,
  /** Days after a crash. */
  crashDays: 7,
  /** Months between one prompt and the next. */
  months: 6,
  /** How long they leave the chat list alone before it. */
  quietMs: 2_000,
} as const;

/**
 * What this phone remembers for the rating prompt (`rating-record.ts`). It is
 * kept on the phone alone, so a reinstall starts the count again.
 */
export interface RatingRecord {
  /** Whose days and messages these are: another account starts its own. */
  userId: string | null;
  /** The first days they used the app on, no more than the rule needs. */
  days: readonly string[];
  /** Messages sent, no more than the rule needs. */
  messages: number;
  /** When something last failed in front of them. */
  failedAt: number | null;
  crashedAt: number | null;
  askedAt: number | null;
}

/** Why nobody was asked, in the order the rule looks. */
export type RatingHold =
  | "no-store"
  | "team"
  | "asked-lately"
  | "new-account"
  | "few-days"
  | "few-messages"
  | "notification"
  | "failed-today"
  | "crash";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The day on the phone's own calendar. */
export function phoneDay(at: number): string {
  return new Date(at).toDateString();
}

function monthsAfter(at: number, months: number): number {
  const date = new Date(at);
  return date.setMonth(date.getMonth() + months);
}

/** What holds the prompt back now, or `null` when it may be shown. */
export function ratingHold({
  now,
  record,
  joinedAt,
  team,
  listed,
  fromNotification,
}: {
  now: number;
  record: RatingRecord;
  /** When their account was made. Unknown reads as new. */
  joinedAt: number | null;
  /** They build Frapp. */
  team: boolean;
  /** This phone's store takes public reviews of Frapp. */
  listed: boolean;
  /** A notification brought the app to the front this time. */
  fromNotification: boolean;
}): RatingHold | null {
  if (!listed) return "no-store";
  if (team) return "team";
  if (record.askedAt && now < monthsAfter(record.askedAt, RATING_RULE.months)) {
    return "asked-lately";
  }
  if (joinedAt === null || now - joinedAt < RATING_RULE.joinedDays * DAY_MS) {
    return "new-account";
  }
  if (record.days.length < RATING_RULE.daysUsed) return "few-days";
  if (record.messages < RATING_RULE.messages) return "few-messages";
  if (fromNotification) return "notification";
  if (record.failedAt && phoneDay(record.failedAt) === phoneDay(now)) {
    return "failed-today";
  }
  if (
    record.crashedAt &&
    now - record.crashedAt < RATING_RULE.crashDays * DAY_MS
  ) {
    return "crash";
  }
  return null;
}
