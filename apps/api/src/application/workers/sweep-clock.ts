import { DEFAULT_PUSH_TIME_ZONE } from '../services/push-copy';
import { localClock, localDateKey } from '../services/local-clock';

/**
 * The hours of a member's own morning in which a reminder about a day rather
 * than a time goes out: tasks (#4788), recruitment follow-ups (#5934).
 * From 9 AM up to noon, in the zone their pushes use
 * (`user_settings.time_zone`, then `quiet_hours_tz`, then
 * {@link DEFAULT_PUSH_TIME_ZONE}). The sweeps run hourly and the dispatch
 * claim keeps each reminder to one push, so the first tick inside the window
 * sends; the three-hour width is what lets a missed tick or a deploy still land
 * the reminder that morning, and a zone on a half-hour offset still gets a
 * tick inside it. Gmail's and Todoist's daily digests work the same way: a
 * fixed morning hour in the reader's own zone, not the server's.
 */
const DAILY_REMINDER_FROM_HOUR = 9;
const DAILY_REMINDER_UNTIL_HOUR = 12;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Today's date key in `timeZone` (null: the member's fallback zone) when its
 * clock reads inside the daily reminder window, else null: the reminder waits
 * for a later tick. A zone this runtime cannot resolve reads as the fallback.
 */
export function reminderDayKey(
  now: Date,
  timeZone: string | null,
): string | null {
  const clock =
    localClock(now, timeZone ?? DEFAULT_PUSH_TIME_ZONE) ??
    localClock(now, DEFAULT_PUSH_TIME_ZONE);
  if (
    !clock ||
    clock.hour < DAILY_REMINDER_FROM_HOUR ||
    clock.hour >= DAILY_REMINDER_UNTIL_HOUR
  ) {
    return null;
  }
  return localDateKey(clock);
}

/** `YYYY-MM-DD` in UTC, matching the `date` columns being compared. */
export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * The UTC date key of a row's timestamp, or null when the row holds no valid
 * one (#3498). `toISOString` throws a `RangeError` on an invalid date, so a
 * sweep that converted outside its per-row `try` stopped at the first bad
 * row and skipped every row after it.
 */
export function dateKeyOf(timestamp: string | null | undefined): string | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : toDateKey(date);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}
