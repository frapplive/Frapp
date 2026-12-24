import type { BillingReminderKind } from '../utils/billing-reminders';
import { billingReminderWords } from './billing-reminder-words';

const KINDS: BillingReminderKind[] = [
  'free_ending',
  'free_ended',
  'first_charge',
  'renewal',
  'card_failed',
  'plan_ending',
  'plan_ended',
];

const words = (
  kind: BillingReminderKind,
  interval: 'month' | 'year' = 'month',
) => billingReminderWords({ kind, on: '2027-08-31', interval }, 'Northfield');

describe('billingReminderWords', () => {
  it.each(KINDS)('names no price in the %s push', (kind) => {
    const { title, line } = words(kind);
    expect(`${title} ${line}`).not.toContain('$');
  });

  // A paid chapter hears the price, the date and how to stop, and works the
  // rest out (Paul, 2026-12-24).
  it.each(KINDS)('explains none of the rules in the %s one', (kind) => {
    const { title, line, email } = words(kind);
    expect([title, line, ...email].join(' ')).not.toMatch(
      /read only|deleted|everything (else|works)|whenever/i,
    );
  });

  // New York's and California's renewal laws: the amount, the date, and how
  // to stop it, before it is charged.
  it.each([
    ['first_charge', 'month', '$39'],
    ['renewal', 'year', '$390'],
  ] as const)(
    'says what a %s costs, when, and how to stop it',
    (kind, interval, cost) => {
      const email = words(kind, interval).email.join(' ');
      expect(email).toContain(`${cost} `);
      expect(email).toContain('August 31, 2027');
      expect(email).toContain('Cancel plan');
    },
  );
});
