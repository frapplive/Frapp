import { localDateIn } from './zoned-time';

/** The clock a chapter's billing dates are read on. */
export const BILLING_TIME_ZONE = 'America/New_York';

/**
 * The last day a chapter has before `at`, `YYYY-MM-DD`. One that is active
 * until midnight on September 1 is active through August 31.
 */
export function lastBillingDay(at: string | null | undefined): string | null {
  return at
    ? localDateIn(new Date(new Date(at).getTime() - 1), BILLING_TIME_ZONE)
    : null;
}

/** The day an instant falls on, `YYYY-MM-DD`, on the billing clock. */
export function billingDay(at: string | null | undefined): string | null {
  return at ? localDateIn(new Date(at), BILLING_TIME_ZONE) : null;
}
