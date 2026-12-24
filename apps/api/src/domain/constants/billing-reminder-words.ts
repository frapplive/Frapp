import { formatDay } from '@repo/formatting';
import {
  BILLING_NOTICE_TITLES,
  FRAPP_PRO_PRICES,
  type BillingInterval,
} from '@repo/validation';
import type {
  BillingReminder,
  BillingReminderKind,
} from '../utils/billing-reminders';

export interface BillingReminderWords {
  /** The push's title, and the email's subject and heading. */
  title: string;
  /** The push's one line. It names no price: the phone app shows none. */
  line: string;
  /** The email's lines, which say what it costs and how to stop it. */
  email: string[];
  /** The email's button, to Plan and billing. */
  button: string;
}

const price = (interval: BillingInterval) =>
  `$${FRAPP_PRO_PRICES[interval].cents / 100}`;
const EITHER_WAY = `Frapp Pro is ${price('month')} a month or ${price('year')} a year.`;
const TO_CANCEL =
  'To cancel before then, open Plan and billing and choose Cancel plan.';

export function billingReminderWords(
  reminder: Pick<BillingReminder, 'kind' | 'on' | 'interval'>,
  chapter: string,
): BillingReminderWords {
  const day = formatDay(reminder.on) ?? reminder.on;
  const cost = price(reminder.interval);
  const words: Record<BillingReminderKind, BillingReminderWords> = {
    free_ending: {
      title: `${BILLING_NOTICE_TITLES.free_ending} ${day}`,
      line: 'No card added.',
      email: [
        `${chapter} has no card yet. ${EITHER_WAY}`,
        `Nothing is charged before then.`,
      ],
      button: 'Add card',
    },
    free_ended: {
      title: BILLING_NOTICE_TITLES.free_ended,
      line: `No card added. Frapp ends ${day}.`,
      email: [`${chapter} has no card yet. Frapp ends ${day}.`, EITHER_WAY],
      button: 'Add card',
    },
    first_charge: {
      title: `Frapp's first charge is ${day}`,
      line: "On the chapter's card.",
      email: [
        `${chapter} pays ${cost} for Frapp Pro on ${day}, then every ${reminder.interval}.`,
        TO_CANCEL,
      ],
      button: 'Open Plan and billing',
    },
    renewal: {
      title: `Frapp renews ${day}`,
      line: "On the chapter's card.",
      email: [
        `${chapter} pays ${cost} for another ${reminder.interval} of Frapp Pro on ${day}.`,
        TO_CANCEL,
      ],
      button: 'Open Plan and billing',
    },
    card_failed: {
      title: BILLING_NOTICE_TITLES.card_failed,
      line: `Frapp ends ${day}.`,
      email: [
        `The ${cost} charge for ${chapter}'s Frapp Pro plan didn't go through. The plan ends ${day}.`,
      ],
      button: 'Fix card',
    },
    plan_ending: {
      title: `${BILLING_NOTICE_TITLES.plan_ending} ${day}`,
      line: 'The plan was canceled.',
      email: [`${chapter}'s Frapp Pro plan was canceled and ends ${day}.`],
      button: 'Keep plan',
    },
    plan_ended: {
      title: `Frapp ended ${day}`,
      line: 'Chat only for now.',
      email: [`${chapter}'s Frapp Pro plan ended ${day}.`, EITHER_WAY],
      button: 'Open Plan and billing',
    },
  };
  return words[reminder.kind];
}
