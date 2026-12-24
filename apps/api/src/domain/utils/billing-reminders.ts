import { addIsoDays } from '@repo/formatting';
import {
  isChatOnly,
  worksUntil,
  type BillingInterval,
  type NeedsYouBillingKind,
} from '@repo/validation';
import type { Chapter } from '../entities/chapter.entity';
import { billingDay, lastBillingDay } from './billing-day';

/**
 * Ones that wait on an officer, which also stand in Needs you, and three that
 * only say something: the first charge, a year's renewal, and that a canceled
 * plan is over.
 */
export type BillingReminderKind =
  NeedsYouBillingKind | 'first_charge' | 'renewal' | 'plan_ended';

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
  interval: BillingInterval;
}

/** Before finals, while the officers who add the card are still around. */
const FOUNDING_FIRST_REMINDER = '2027-04-12';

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
): BillingReminder | null {
  if (chapter.synthetic || chapter.billing_start === 'on_us') return null;
  const today = billingDay(now.toISOString());
  const plan = planSteps(chapter, now);
  if (!today || !plan) return null;
  const due = plan.steps.filter((step) => step.day <= today).at(-1);
  if (!due) return null;
  return {
    kind: plan.kind,
    on: plan.on,
    due_on: due.day,
    whole_exec: due.exec,
    last: due === plan.steps.at(-1),
    interval: chapter.billing_interval ?? 'month',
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
  if (chapter.billing_interval !== 'year') return null;
  return {
    kind: 'renewal',
    on: chargeOn,
    steps: [{ day: addIsoDays(chargeOn, -30), exec: false }],
  };
}
