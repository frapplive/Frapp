import { localDateIn, parseLocalDate, zonedTimeToUtc } from './zoned-time';

/**
 * The week study hours are counted in (#8758): Sunday to Saturday where the
 * reader is, the week every screen that says "This week" counts
 * (`localWeekStart` in `@repo/validation`). A week is named by its Sunday,
 * `YYYY-MM-DD`.
 */

/** `date` moved by `days`, both `YYYY-MM-DD`. */
export function shiftDate(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** The Sunday on or before `date`. */
export function weekStartOf(date: string): string {
  // The weekday of a calendar day is the same wherever it is read.
  return shiftDate(date, -new Date(`${date}T00:00:00Z`).getUTCDay());
}

/** The week `at` falls in for a reader in `timeZone`. */
export function weekStartAt(at: Date, timeZone: string): string {
  return weekStartOf(localDateIn(at, timeZone));
}

/** Whether `value` names a week: a real date, and a Sunday. */
export function isWeekStart(value: string): boolean {
  return parseLocalDate(value) !== null && weekStartOf(value) === value;
}

/** The instant `date` begins in `timeZone`. */
export function dayStartIn(date: string, timeZone: string): Date {
  return (
    zonedTimeToUtc(date, '00:00', timeZone) ?? new Date(`${date}T00:00:00Z`)
  );
}
