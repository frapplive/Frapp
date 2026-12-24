import { localDateIn } from './zoned-time';

/** The clock a chapter's billing dates are read on. */
export const BILLING_TIME_ZONE = 'America/New_York';

/**
 * When Stripe charges a chapter whose free days end at `midnight`. Stripe
 * renews at the same UTC time all year, so midnight itself would fall on the
 * day before once the clocks change. Early morning stays on its day.
 */
export function firstChargeAt(midnight: string): Date {
  return new Date(new Date(midnight).getTime() + 6 * 60 * 60_000);
}

/** The same day and time some months on, or that month's last day. */
export function addMonths(at: Date, months: number): Date {
  const next = new Date(at);
  next.setUTCMonth(next.getUTCMonth() + months);
  if (next.getUTCDate() !== at.getUTCDate()) next.setUTCDate(0);
  return next;
}

/** The day before the one `at` falls on: the last whole day before a charge. */
export function lastBillingDay(at: string | null | undefined): string | null {
  const day = billingDay(at);
  return day
    ? new Date(Date.parse(day) - 24 * 60 * 60_000).toISOString().slice(0, 10)
    : null;
}

/** The day an instant falls on, `YYYY-MM-DD`, on the billing clock. */
export function dayOf(at: Date): string {
  return localDateIn(at, BILLING_TIME_ZONE);
}

export function billingDay(at: string | null | undefined): string | null {
  return at ? dayOf(new Date(at)) : null;
}
