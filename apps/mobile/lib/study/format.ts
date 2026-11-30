/**
 * The week s10 counts. Durations are drawn through `@repo/formatting`'s
 * `formatMinutesRounded`, the one format both apps share (#5579).
 */

import { localWeekStart } from "@repo/hooks";

/**
 * Midnight local at the start of the member's current week (Sunday), for the
 * THIS WEEK bucket.
 *
 * Local, not UTC: a member studying at 9pm Sunday in New York is in a different
 * UTC week than the one their calendar shows, and the bucket has to match the
 * calendar they are looking at. This is the same class of defect C3 fixed in
 * `isDueUrgent`, approached from the other direction.
 */
export function startOfWeek(now: Date): Date {
  // The one definition, which Activity's "Study hours, This week" also sends
  // to the server, so the two screens never count different weeks.
  return localWeekStart(now);
}
