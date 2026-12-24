import {
  isSummerOff,
  summerOffEnds,
  type PlanOffer,
  type SummerOffState,
} from '@repo/validation';
import type { Chapter } from '../entities/chapter.entity';

const DAY_MS = 24 * 60 * 60_000;

export interface SummerOff {
  state: SummerOffState;
  /** When nothing more is paid for, and chat only begins. */
  from: Date;
  /** When Stripe charges again and everything is back. */
  ends: Date;
}

/** Pays by the month, has paid before, and will be charged again. */
function paysMonthly(chapter: Chapter): boolean {
  return (
    chapter.subscription_status === 'active' &&
    Boolean(chapter.subscription_id) &&
    chapter.billing_interval === 'month' &&
    chapter.card_on_file === true &&
    chapter.first_charge_pending !== true &&
    !chapter.subscription_ends_at
  );
}

/**
 * The summer off a monthly chapter took, or can take now (#8877): from its
 * first charge in June until August 1. It is open once May is paid for, so
 * taking it only ever moves the next charge. With less than a month left
 * there is no summer to take.
 */
export function summerOff(chapter: Chapter, now: Date): SummerOff | null {
  if (!paysMonthly(chapter)) return null;
  if (chapter.summer_off_from) {
    const from = new Date(chapter.summer_off_from);
    const ends = summerOffEnds(from);
    if (now < ends) {
      return {
        state: isSummerOff(chapter, now.getTime()) ? 'on' : 'taken',
        from,
        ends,
      };
    }
  }
  const from = new Date(chapter.current_period_end ?? NaN);
  const ends = summerOffEnds(now);
  // Midnights in New York, which is on daylight time by then.
  const may = Date.UTC(ends.getUTCFullYear(), 4, 1, 4);
  const june = Date.UTC(ends.getUTCFullYear(), 5, 1, 4);
  const open =
    now.getTime() >= may &&
    from.getTime() >= june &&
    from.getTime() <= ends.getTime() - 30 * DAY_MS;
  return open ? { state: 'open', from, ends } : null;
}

/**
 * The one thing the cancel screen offers instead: the summer off while it is
 * open, or half off the next month, once every 12 months.
 */
export function planOffer(chapter: Chapter, now: Date): PlanOffer | null {
  if (!paysMonthly(chapter)) return null;
  const summer = summerOff(chapter, now);
  if (summer) return summer.state === 'open' ? 'summer_off' : null;
  if (chapter.half_off_at) {
    const again = new Date(chapter.half_off_at);
    again.setUTCFullYear(again.getUTCFullYear() + 1);
    if (now < again) return null;
  }
  return 'half_off';
}

/**
 * When the plan would end if it were canceled now: once what is paid for, or
 * free, runs out. Null is at once, for a chapter that owes or is on its
 * summer off.
 */
export function cancelTakesEffect(chapter: Chapter, now: Date): Date | null {
  if (chapter.subscription_status !== 'active') return null;
  const summer = summerOff(chapter, now);
  if (summer?.state === 'on') return null;
  if (summer?.state === 'taken') return summer.from;
  return chapter.current_period_end
    ? new Date(chapter.current_period_end)
    : null;
}
