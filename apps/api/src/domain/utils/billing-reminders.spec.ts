import { chapterFixture } from '#test/helpers/entity-fixtures';
import type { Chapter } from '../entities/chapter.entity';
import { billingReminder, isFreshReminder } from './billing-reminders';

/** Noon in New York on `day`. */
const noon = (day: string) => new Date(`${day}T17:00:00.000Z`);

const founding = (overrides: Partial<Chapter> = {}) =>
  chapterFixture({
    subscription_status: 'active',
    subscription_id: 'sub_1',
    billing_start: 'founding',
    first_charge_pending: true,
    card_on_file: false,
    billing_interval: 'month',
    current_period_end: '2027-09-01T10:00:00.000Z',
    ...overrides,
  });

/** Every day in the range a reminder first becomes due, and to whom. */
function dueDays(chapter: Chapter, from: string, to: string) {
  const days: string[] = [];
  for (
    let at = noon(from).getTime();
    at <= noon(to).getTime();
    at += 24 * 60 * 60_000
  ) {
    const now = new Date(at);
    const reminder = billingReminder(chapter, now);
    if (reminder?.due_on === now.toISOString().slice(0, 10)) {
      days.push(
        `${reminder.due_on} ${reminder.kind}${reminder.whole_exec ? ' exec' : ''}`,
      );
    }
  }
  return days;
}

describe('billingReminder', () => {
  it('tells a founding chapter before finals, then two weeks and a week before', () => {
    expect(dueDays(founding(), '2027-01-01', '2027-08-31')).toEqual([
      '2027-04-12 free_ending',
      '2027-08-18 free_ending',
      '2027-08-25 free_ending exec',
    ]);
    expect(billingReminder(founding(), noon('2027-04-12'))?.on).toBe(
      '2027-08-31',
    );
  });

  it('tells a later chapter a week before and on its last day', () => {
    const chapter = founding({
      billing_start: 'new',
      current_period_end: '2027-02-10T11:00:00.000Z',
    });
    expect(dueDays(chapter, '2027-01-11', '2027-02-09')).toEqual([
      '2027-02-03 free_ending exec',
      '2027-02-09 free_ending exec',
    ]);
  });

  it('counts a chapter whose subscription is not open yet as free', () => {
    expect(
      billingReminder(
        founding({ subscription_id: null, first_charge_pending: false }),
        noon('2027-08-25'),
      )?.kind,
    ).toBe('free_ending');
  });

  it('says what will be charged once a card is on', () => {
    expect(
      dueDays(founding({ card_on_file: true }), '2027-01-01', '2027-08-31'),
    ).toEqual(['2027-08-25 first_charge']);
  });

  it('tells a yearly chapter 30 days before it renews, and a monthly one never', () => {
    const paying = {
      first_charge_pending: false,
      card_on_file: true,
      current_period_end: '2028-09-01T10:00:00.000Z',
    };
    expect(
      dueDays(
        founding({ ...paying, billing_interval: 'year' }),
        '2027-09-02',
        '2028-08-31',
      ),
    ).toEqual(['2028-08-02 renewal']);
    expect(dueDays(founding(paying), '2027-09-02', '2028-08-31')).toEqual([]);
  });

  it('tells a chapter that canceled a week before its last day', () => {
    expect(
      dueDays(
        founding({
          first_charge_pending: false,
          card_on_file: true,
          subscription_ends_at: '2027-11-01T10:00:00.000Z',
        }),
        '2027-10-01',
        '2027-10-31',
      ),
    ).toEqual(['2027-10-25 plan_ending exec']);
  });

  it('tells it at once when a card fails, again the day before, then stops', () => {
    const failed = founding({
      subscription_status: 'past_due',
      first_charge_pending: false,
      card_on_file: true,
      past_due_since: '2027-11-01T10:00:00.000Z',
    });
    expect(dueDays(failed, '2027-11-01', '2027-11-20')).toEqual([
      '2027-11-01 card_failed',
      '2027-11-03 card_failed exec',
    ]);
    expect(billingReminder(failed, noon('2027-11-05'))).toBeNull();
  });

  it('gives a founding chapter with no card three more days, and says so', () => {
    const ended = {
      subscription_status: 'past_due' as const,
      past_due_since: '2027-09-01T10:00:00.000Z',
    };
    expect(billingReminder(founding(ended), noon('2027-09-01'))).toMatchObject({
      kind: 'free_ended',
      on: '2027-09-04',
    });
    // A later chapter gets none, so there is nothing left to warn about.
    expect(
      billingReminder(
        founding({ ...ended, billing_start: 'new' }),
        noon('2027-09-01'),
      ),
    ).toBeNull();
  });

  it('says that a canceled plan is over, for two days', () => {
    const chapter = founding({
      subscription_status: 'canceled',
      first_charge_pending: false,
      subscription_ends_at: '2027-11-01T10:00:00.000Z',
    });
    expect(dueDays(chapter, '2027-10-20', '2027-11-20')).toEqual([
      '2027-11-01 plan_ended exec',
    ]);
    const reminder = billingReminder(chapter, noon('2027-11-01'))!;
    expect(reminder.on).toBe('2027-10-31');
    expect(isFreshReminder(reminder, noon('2027-11-03'))).toBe(true);
    expect(isFreshReminder(reminder, noon('2027-11-04'))).toBe(false);
  });

  /** Pays $39 on the first of each month. */
  const monthly = (overrides: Partial<Chapter> = {}) =>
    founding({
      first_charge_pending: false,
      card_on_file: true,
      current_period_end: '2028-06-01T10:00:00.000Z',
      ...overrides,
    });

  it('asks a monthly chapter about the summer once May is paid for', () => {
    expect(dueDays(monthly(), '2028-04-20', '2028-05-31')).toEqual([
      '2028-05-01 summer_open',
    ]);
    // One that pays on the 15th.
    const later = monthly({ current_period_end: '2028-06-15T10:00:00.000Z' });
    expect(dueDays(later, '2028-05-10', '2028-06-14')).toEqual([
      '2028-05-15 summer_open',
    ]);
  });

  it("doesn't ask again in June, or a yearly chapter at all", () => {
    const july = monthly({ current_period_end: '2028-07-01T10:00:00.000Z' });
    expect(dueDays(july, '2028-06-01', '2028-06-30')).toEqual([]);
    const yearly = monthly({ billing_interval: 'year' });
    expect(billingReminder(yearly, noon('2028-05-31'))?.kind).toBe('renewal');
  });

  it('tells a chapter on its summer off a week before it is charged', () => {
    const off = monthly({
      summer_off_from: '2028-06-01T10:00:00.000Z',
      current_period_end: '2028-08-01T10:00:00.000Z',
    });
    expect(dueDays(off, '2028-05-20', '2028-07-31')).toEqual([
      '2028-07-25 summer_ending exec',
    ]);
    expect(billingReminder(off, noon('2028-07-25'))).toMatchObject({
      on: '2028-08-01',
      charge_on: null,
    });
    // Free months given during it move the charge, not the day it is back.
    expect(
      billingReminder(
        { ...off, current_period_end: '2028-10-01T10:00:00.000Z' },
        noon('2028-07-25'),
      ),
    ).toMatchObject({ on: '2028-08-01', charge_on: '2028-10-01' });
  });

  describe('coming back in August', () => {
    const ended = (day: string) =>
      founding({
        subscription_status: 'canceled',
        first_charge_pending: false,
        subscription_ends_at: `${day}T10:00:00.000Z`,
      });
    const kindOn = (day: string, on: string, address: string | null) =>
      billingReminder(ended(day), noon(on), address)?.kind;

    it('asks once, the first August a month or more after it ended', () => {
      expect(kindOn('2027-11-01', '2028-08-14', 'PO Box 1')).toBe('plan_ended');
      expect(kindOn('2027-11-01', '2028-08-15', 'PO Box 1')).toBe('come_back');
      const reminder = billingReminder(
        ended('2027-11-01'),
        noon('2029-08-15'),
        'PO Box 1',
      )!;
      expect(isFreshReminder(reminder, noon('2029-08-15'))).toBe(false);
      // Ended in late July: next year.
      expect(kindOn('2028-07-20', '2028-08-15', 'PO Box 1')).toBe('plan_ended');
    });

    it('asks nobody while Frapp has no address to put on it', () => {
      expect(kindOn('2027-11-01', '2028-08-15', null)).toBeUndefined();
    });
  });

  it.each([
    ['one we pay for', { billing_start: 'on_us' as const }],
    ['a test chapter', { synthetic: true }],
    ['one that ended', { subscription_status: 'canceled' as const }],
  ])('says nothing to %s', (_name, overrides) => {
    expect(billingReminder(founding(overrides), noon('2027-08-25'))).toBeNull();
  });
});

describe('isFreshReminder', () => {
  // Each began after its one day had passed, so nothing had been said yet.
  it.each([
    ['a card added in the last week', { card_on_file: true }, 'first_charge'],
    [
      'a plan canceled in the last week',
      {
        first_charge_pending: false,
        subscription_ends_at: '2027-09-01T10:00:00.000Z',
      },
      'plan_ending',
    ],
  ])('still says %s', (_name, overrides, kind) => {
    const now = noon('2027-08-30');
    const reminder = billingReminder(founding(overrides), now)!;
    expect(reminder.kind).toBe(kind);
    expect(isFreshReminder(reminder, now)).toBe(true);
  });

  it('still goes out two days late, and no later', () => {
    const now = noon('2027-08-18');
    const reminder = billingReminder(founding(), now)!;
    expect(isFreshReminder(reminder, now)).toBe(true);
    expect(isFreshReminder(reminder, noon('2027-08-20'))).toBe(true);
    expect(isFreshReminder(reminder, noon('2027-08-21'))).toBe(false);
  });
});
