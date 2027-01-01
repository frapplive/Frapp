import type { BillingPlan } from '@repo/validation';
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
  'summer_open',
  'summer_ending',
  'come_back',
];

const words = (
  kind: BillingReminderKind,
  interval: 'month' | 'year' = 'month',
  half_off = false,
  plan: BillingPlan = 'pro',
  charge_on: string | null = null,
) =>
  billingReminderWords(
    { kind, on: '2027-08-31', plan, interval, half_off, charge_on },
    'Northfield',
  );

describe('billingReminderWords', () => {
  // The year before the dates here, so each is said with its year.
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-24') }));
  afterEach(() => jest.useRealTimers());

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
    ['summer_ending', 'month', '$39'],
  ] as const)(
    'says what a %s costs, when, and how to stop it',
    (kind, interval, cost) => {
      const email = words(kind, interval).email.join(' ');
      expect(email).toContain(`${cost} `);
      expect(email).toContain('August 31, 2027');
      expect(email).toContain('Cancel plan');
    },
  );

  it("says a council's own plan and price", () => {
    expect(words('first_charge', 'month', false, 'council').email[0]).toBe(
      'Northfield pays $99 for Frapp Council on August 31, 2027, then every month.',
    );
    expect(words('free_ending', 'month', false, 'council').email[0]).toContain(
      'Frapp Council is $99 a month or $990 a year.',
    );
  });

  it('names the day of the charge when free months put it later', () => {
    const later = words('summer_ending', 'month', false, 'pro', '2027-10-31');
    expect(later.title).toBe('Frapp is back August 31, 2027');
    expect(later.line).toBe('The next charge is October 31, 2027.');
    expect(later.email[0]).toBe(
      'Northfield pays $39 for Frapp Pro on October 31, 2027, then every month.',
    );
  });

  it('says the half price month and what comes after it', () => {
    expect(words('summer_ending', 'month', true).email[0]).toBe(
      'Northfield pays $19.50 for Frapp Pro on August 31, 2027, then $39 every month.',
    );
  });

  it('sends no push that advertises, and says how to stop the email', () => {
    const { line, note } = words('come_back');
    expect(line).toBeNull();
    expect(note).toContain('Reply to this email to stop');
  });
});
