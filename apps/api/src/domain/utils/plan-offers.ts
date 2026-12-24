import {
  isSummerOff,
  summerOffEnds,
  type PlanOffer,
  type SummerOffState,
} from '@repo/validation';
import type { Chapter } from '../entities/chapter.entity';
import { addMonths } from './billing-day';

export interface SummerOff {
  state: SummerOffState;
  /** When nothing more is paid for, and chat only begins. */
  from: Date;
  /** When everything is back, and Stripe charges unless months are free. */
  ends: Date;
  /** Free months given during it. They start when it ends. */
  free_months: number;
}

/** How many months Stripe's date is past the day a summer off ends. */
function freeMonthsAfter(ends: Date, chargedAt: Date): number {
  const months =
    (chargedAt.getUTCFullYear() - ends.getUTCFullYear()) * 12 +
    chargedAt.getUTCMonth() -
    ends.getUTCMonth();
  return Math.max(0, months || 0);
}

/**
 * When the chapter is charged if its summer off is over now, or never
 * happens: its free months first, so giving it up loses none. Null is at
 * once.
 */
export function chargedWithoutSummerOff(
  summer: SummerOff,
  now: Date,
): Date | null {
  if (summer.state !== 'on') return addMonths(summer.from, summer.free_months);
  return summer.free_months > 0 ? addMonths(now, summer.free_months) : null;
}

/** Has a plan that goes on. */
function goesOn(chapter: Chapter): boolean {
  return (
    chapter.subscription_status === 'active' &&
    Boolean(chapter.subscription_id) &&
    !chapter.subscription_ends_at
  );
}

/** Pays by the month, has paid before, and will be charged again. */
function paysMonthly(chapter: Chapter): boolean {
  return (
    goesOn(chapter) &&
    chapter.billing_interval === 'month' &&
    chapter.card_on_file === true &&
    chapter.first_charge_pending !== true
  );
}

/**
 * The summer off a monthly chapter took, or can take now (#8877): from its
 * first charge in June until August 1. It is open once May is paid for, so
 * taking it only ever moves the next charge. One that was taken stays one
 * whatever happens to the card, because the chapter is chat only either way.
 */
export function summerOff(chapter: Chapter, now: Date): SummerOff | null {
  if (chapter.summer_off_from && goesOn(chapter)) {
    const from = new Date(chapter.summer_off_from);
    const ends = summerOffEnds(from);
    if (now < ends) {
      return {
        state: isSummerOff(chapter, now.getTime()) ? 'on' : 'taken',
        from,
        ends,
        free_months: freeMonthsAfter(
          ends,
          new Date(chapter.current_period_end ?? NaN),
        ),
      };
    }
  }
  if (!paysMonthly(chapter)) return null;
  const from = new Date(chapter.current_period_end ?? NaN);
  const ends = summerOffEnds(now);
  // Midnights in New York, which is on daylight time by then.
  const [may, june, july] = [4, 5, 6].map((month) =>
    Date.UTC(ends.getUTCFullYear(), month, 1, 4),
  );
  const open =
    now.getTime() >= may && from.getTime() >= june && from.getTime() < july;
  return open ? { state: 'open', from, ends, free_months: 0 } : null;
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
  if (summer && summer.state !== 'open') {
    return chargedWithoutSummerOff(summer, now);
  }
  return chapter.current_period_end
    ? new Date(chapter.current_period_end)
    : null;
}
