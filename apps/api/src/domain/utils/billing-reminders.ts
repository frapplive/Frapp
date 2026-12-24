import { addIsoDays } from '@repo/formatting';
import {
  billingPlanOf,
  isChatOnly,
  worksUntil,
  type BillingInterval,
  type BillingPlan,
  type NeedsYouBillingKind,
} from '@repo/validation';
import type { Chapter } from '../entities/chapter.entity';
import { FRAPP_POSTAL_ADDRESS } from '../constants/postal-address';
import { billingDay, dayOf, lastBillingDay } from './billing-day';
import { summerOff } from './plan-offers';

/**
 * Ones that wait on an officer, which also stand in Needs you, and the ones
 * that only say something: the first charge, a year's renewal, that a monthly
 * chapter can take the summer off, that its summer off is nearly over, that a
 * canceled plan is over, and, once in August, that it can come back.
 */
export type BillingReminderKind =
  | NeedsYouBillingKind
  | 'first_charge'
  | 'renewal'
  | 'summer_open'
  | 'summer_ending'
  | 'plan_ended'
  | 'come_back';

export interface BillingReminder {
  kind: BillingReminderKind;
  /** The day it is about, `YYYY-MM-DD`: the last one, or the charge's. */
  on: string;
  /** The day it became due, `YYYY-MM-DD`. */
  due_on: string;
  /** The rest of the exec board hears too, not only president and treasurer. */
  whole_exec: boolean;
  /** Nothing about the same thing comes after it. */
  last: boolean;
  plan: BillingPlan;
  interval: BillingInterval;
  /** The charge it is about is the half price one. */
  half_off: boolean;
  /** The day of the next charge, `YYYY-MM-DD`, where that isn't `on`. */
  charge_on: string | null;
}

/** Before finals, while the officers who add the card are still around. */
const FOUNDING_FIRST_REMINDER = '2027-04-12';

/** Before the fall semester, and not to a chapter that only just left. */
const COME_BACK_DAY = '08-15';
const COME_BACK_AFTER_DAYS = 30;

/** How late a reminder may still go out, after an outage. */
const LATE_DAYS = 2;

type Step = { day: string; exec: boolean };

/**
 * What the chapter's officers should know about its plan today, or null. It
 * is read off the chapter's copy of its Stripe subscription, so a card added,
 * a plan kept or a date moved ends it by itself.
 */
export function billingReminder(
  chapter: Chapter,
  now: Date,
  /** An email that advertises has to carry one, so without it none is due. */
  postalAddress = FRAPP_POSTAL_ADDRESS,
): BillingReminder | null {
  if (chapter.synthetic || chapter.billing_start === 'on_us') return null;
  const today = billingDay(now.toISOString());
  const plan = planSteps(chapter, now);
  if (!today || !plan) return null;
  if (plan.kind === 'come_back' && !postalAddress) return null;
  const due = plan.steps.filter((step) => step.day <= today).at(-1);
  if (!due) return null;
  const chargeOn = billingDay(chapter.current_period_end);
  return {
    kind: plan.kind,
    on: plan.on,
    due_on: due.day,
    whole_exec: due.exec,
    last: due === plan.steps.at(-1),
    plan: billingPlanOf(chapter),
    interval: chapter.billing_interval ?? 'month',
    half_off: chapter.half_off_next ?? false,
    charge_on:
      plan.kind === 'summer_ending' && chargeOn !== plan.on ? chargeOn : null,
  };
}

/**
 * Whether to send it now. Once it is old its next step speaks instead, and
 * with none to come it goes out until its day: a card added or a plan
 * canceled in the last week is still told.
 */
export function isFreshReminder(reminder: BillingReminder, now: Date): boolean {
  const today = billingDay(now.toISOString());
  if (today === null) return false;
  return (
    today <= addIsoDays(reminder.due_on, LATE_DAYS) ||
    (reminder.last && today <= reminder.on)
  );
}

/** The first August 15 at least a month after the plan ended. */
function comeBackDay(endsOn: string): string {
  const earliest = addIsoDays(endsOn, COME_BACK_AFTER_DAYS);
  const year = Number(earliest.slice(0, 4));
  const thisYear = `${year}-${COME_BACK_DAY}`;
  return earliest <= thisYear ? thisYear : `${year + 1}-${COME_BACK_DAY}`;
}

function planSteps(
  chapter: Chapter,
  now: Date,
): { kind: BillingReminderKind; on: string; steps: Step[] } | null {
  if (chapter.subscription_status === 'past_due') {
    const since = billingDay(chapter.past_due_since);
    const until = billingDay(worksUntil(chapter)?.toISOString());
    if (!since || !until || isChatOnly(chapter, now.getTime())) return null;
    return {
      kind: chapter.first_charge_pending ? 'free_ended' : 'card_failed',
      on: until,
      steps: [
        { day: since, exec: false },
        { day: addIsoDays(until, -1), exec: true },
      ],
    };
  }
  const endsOn = billingDay(chapter.subscription_ends_at);
  if (chapter.subscription_status === 'canceled' && endsOn) {
    const comeBack = comeBackDay(endsOn);
    if (dayOf(now) >= comeBack) {
      return {
        kind: 'come_back',
        on: comeBack,
        steps: [{ day: comeBack, exec: false }],
      };
    }
    return {
      kind: 'plan_ended',
      on: addIsoDays(endsOn, -1),
      steps: [{ day: endsOn, exec: true }],
    };
  }
  if (chapter.subscription_status !== 'active') return null;

  if (endsOn) {
    return {
      kind: 'plan_ending',
      on: addIsoDays(endsOn, -1),
      steps: [{ day: addIsoDays(endsOn, -7), exec: true }],
    };
  }

  const summer = summerOff(chapter, now);
  if (summer && summer.state !== 'open') {
    const back = dayOf(summer.ends);
    return {
      kind: 'summer_ending',
      on: back,
      steps: [{ day: addIsoDays(back, -7), exec: true }],
    };
  }

  const chargeOn = billingDay(chapter.current_period_end);
  const lastDay = lastBillingDay(chapter.current_period_end);
  if (!chargeOn || !lastDay) return null;
  // One with no subscription yet is still on the days it starts with.
  if (chapter.first_charge_pending || !chapter.subscription_id) {
    if (chapter.card_on_file) {
      return {
        kind: 'first_charge',
        on: chargeOn,
        steps: [{ day: addIsoDays(chargeOn, -7), exec: false }],
      };
    }
    const aWeekBefore = { day: addIsoDays(chargeOn, -7), exec: true };
    const twoWeeksBefore = addIsoDays(chargeOn, -14);
    return {
      kind: 'free_ending',
      on: lastDay,
      steps:
        chapter.billing_start === 'founding'
          ? [
              ...(FOUNDING_FIRST_REMINDER < twoWeeksBefore
                ? [{ day: FOUNDING_FIRST_REMINDER, exec: false }]
                : []),
              { day: twoWeeksBefore, exec: false },
              aWeekBefore,
            ]
          : [aWeekBefore, { day: lastDay, exec: true }],
    };
  }
  // Asked once a year: a chapter that let June's charge go has answered.
  if (summer) {
    const year = chargeOn.slice(0, 4);
    return {
      kind: 'summer_open',
      on: chargeOn,
      // The day May was paid for.
      steps: [{ day: `${year}-05-${chargeOn.slice(8)}`, exec: false }],
    };
  }
  if (chapter.billing_interval !== 'year') return null;
  return {
    kind: 'renewal',
    on: chargeOn,
    steps: [{ day: addIsoDays(chargeOn, -30), exec: false }],
  };
}
