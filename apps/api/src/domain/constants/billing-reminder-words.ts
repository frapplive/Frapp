import { formatDay } from '@repo/formatting';
import {
  BILLING_NOTICE_TITLES,
  dollars,
  FRAPP_PRO_PRICES,
  HALF_OFF_MONTH_CENTS,
  summerOffEnds,
  type BillingInterval,
} from '@repo/validation';
import { FRAPP_POSTAL_ADDRESS } from './postal-address';
import type {
  BillingReminder,
  BillingReminderKind,
} from '../utils/billing-reminders';

export interface BillingReminderWords {
  /** The push's title, and the email's subject and heading. */
  title: string;
  /**
   * The push's one line. It names no price: the phone app shows none. Null
   * where the email goes alone, because Apple allows no push that advertises.
   */
  line: string | null;
  /** The email's lines, which say what it costs and how to stop it. */
  email: string[];
  /** Under the button: how to stop these, and where Frapp is. */
  note?: string;
  /** The email's button, to Plan and billing. */
  button: string;
}

const price = (interval: BillingInterval) =>
  dollars(FRAPP_PRO_PRICES[interval].cents);
const EITHER_WAY = `Frapp Pro is ${price('month')} a month or ${price('year')} a year.`;
const TO_CANCEL =
  'To cancel before then, open Plan and billing and choose Cancel plan.';

export function billingReminderWords(
  reminder: Pick<BillingReminder, 'kind' | 'on' | 'interval' | 'half_off'>,
  chapter: string,
): BillingReminderWords {
  const day = formatDay(reminder.on) ?? reminder.on;
  const cost = price(reminder.interval);
  const august = summerOffEnds(reminder.on).toISOString().slice(0, 10);
  const back = formatDay(august) ?? august;
  const pays = reminder.half_off
    ? `${chapter} pays ${dollars(HALF_OFF_MONTH_CENTS)} for Frapp Pro on ${day}, then ${cost} every month.`
    : `${chapter} pays ${cost} for Frapp Pro on ${day}, then every ${reminder.interval}.`;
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
      email: [pays, TO_CANCEL],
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
        `The charge for ${chapter}'s Frapp Pro plan didn't go through. The plan ends ${day}.`,
      ],
      button: 'Fix card',
    },
    plan_ending: {
      title: `${BILLING_NOTICE_TITLES.plan_ending} ${day}`,
      line: 'The plan was canceled.',
      email: [`${chapter}'s Frapp Pro plan was canceled and ends ${day}.`],
      button: 'Keep plan',
    },
    summer_open: {
      title: 'Take the summer off?',
      line: `Chat only from ${day}, back ${back}.`,
      email: [
        `${chapter} can go chat only from ${day}, with nothing to pay until ${back}.`,
        `Otherwise it stays ${cost} a month.`,
      ],
      button: 'Open Plan and billing',
    },
    summer_ending: {
      title: `Frapp is back ${day}`,
      line: "On the chapter's card.",
      email: [pays, TO_CANCEL],
      button: 'Open Plan and billing',
    },
    come_back: {
      title: `Bring ${chapter} back to Frapp?`,
      line: null,
      email: [EITHER_WAY],
      note: `Reply to this email to stop hearing from us. Frapp, ${FRAPP_POSTAL_ADDRESS}`,
      button: 'Bring it back',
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
