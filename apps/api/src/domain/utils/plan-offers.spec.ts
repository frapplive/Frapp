import { chapterFixture } from '#test/helpers/entity-fixtures';
import type { Chapter } from '../entities/chapter.entity';
import { cancelTakesEffect, planOffer, summerOff } from './plan-offers';

/** Pays $39 on the first of each month, June 1, 2028 next. */
const monthly = (overrides: Partial<Chapter> = {}) =>
  chapterFixture({
    subscription_status: 'active',
    subscription_id: 'sub_1',
    billing_start: 'founding',
    billing_interval: 'month',
    first_charge_pending: false,
    card_on_file: true,
    current_period_end: '2028-06-01T10:00:00.000Z',
    ...overrides,
  });
const may = new Date('2028-05-10T16:00:00.000Z');
const taken = {
  summer_off_from: '2028-06-01T10:00:00.000Z',
  current_period_end: '2028-08-01T10:00:00.000Z',
};

describe('summerOff', () => {
  it('opens once May is paid for, from the next charge to August 1', () => {
    expect(summerOff(monthly(), may)).toEqual({
      state: 'open',
      from: new Date('2028-06-01T10:00:00.000Z'),
      ends: new Date('2028-08-01T10:00:00.000Z'),
      free_months: 0,
    });
  });

  it.each([
    [
      'before May is paid for',
      { current_period_end: '2028-05-15T10:00:00.000Z' },
      may,
    ],
    [
      'in April, for a chapter given free months',
      {},
      new Date('2028-04-30T16:00:00.000Z'),
    ],
    [
      'once June is paid for',
      { current_period_end: '2028-07-01T10:00:00.000Z' },
      new Date('2028-06-02T16:00:00.000Z'),
    ],
    ['on the yearly plan', { billing_interval: 'year' as const }, may],
    ['before the first charge', { first_charge_pending: true }, may],
    [
      'once canceled',
      { subscription_ends_at: '2028-06-01T10:00:00.000Z' },
      may,
    ],
    ['when the card failed', { subscription_status: 'past_due' as const }, may],
  ])('is closed %s', (_name, overrides, now) => {
    expect(summerOff(monthly(overrides), now)).toBeNull();
  });

  it('is taken until it begins, on until August 1, and open again next May', () => {
    const chapter = monthly(taken);
    const stateOn = (day: string, overrides = {}) =>
      summerOff({ ...chapter, ...overrides }, new Date(`${day}T16:00:00.000Z`))
        ?.state;
    expect(stateOn('2028-05-31')).toBe('taken');
    expect(stateOn('2028-06-01')).toBe('on');
    expect(stateOn('2028-07-31')).toBe('on');
    expect(stateOn('2028-08-01')).toBeUndefined();
    // Chat only either way, so it still has its way back.
    expect(stateOn('2028-06-10', { card_on_file: false })).toBe('on');
    expect(
      stateOn('2029-05-10', { current_period_end: '2029-06-01T10:00:00.000Z' }),
    ).toBe('open');
  });
});

describe('planOffer', () => {
  const october = new Date('2027-10-10T16:00:00.000Z');
  const paying = (overrides: Partial<Chapter> = {}) =>
    monthly({ current_period_end: '2027-11-01T10:00:00.000Z', ...overrides });

  it('is half off, or the summer off while that is open', () => {
    expect(planOffer(paying(), october)).toBe('half_off');
    expect(planOffer(monthly(), may)).toBe('summer_off');
  });

  it('comes once every 12 months', () => {
    const last = (half_off_at: string) =>
      planOffer(paying({ half_off_at }), october);
    expect(last('2026-10-11T16:00:00.000Z')).toBeNull();
    expect(last('2026-10-10T16:00:00.000Z')).toBe('half_off');
  });

  it.each([
    ['a yearly chapter', { billing_interval: 'year' as const }],
    ['one that has not paid yet', { first_charge_pending: true }],
    ['one that owes', { subscription_status: 'past_due' as const }],
  ])('is nothing for %s', (_name, overrides) => {
    expect(planOffer(paying(overrides), october)).toBeNull();
  });

  it('is nothing for a chapter that took the summer off', () => {
    expect(planOffer(monthly(taken), may)).toBeNull();
  });
});

describe('cancelTakesEffect', () => {
  const july = new Date('2028-07-10T16:00:00.000Z');

  it('is when what was paid for runs out', () => {
    expect(cancelTakesEffect(monthly(), may)).toEqual(
      new Date('2028-06-01T10:00:00.000Z'),
    );
    // Not August 1, which nobody paid up to.
    expect(cancelTakesEffect(monthly(taken), may)).toEqual(
      new Date('2028-06-01T10:00:00.000Z'),
    );
  });

  it('keeps free months given over a summer off', () => {
    const given = monthly({
      ...taken,
      current_period_end: '2028-10-01T10:00:00.000Z',
    });
    expect(summerOff(given, may)?.free_months).toBe(2);
    expect(cancelTakesEffect(given, may)).toEqual(
      new Date('2028-08-01T10:00:00.000Z'),
    );
    expect(cancelTakesEffect(given, july)).toEqual(
      new Date('2028-09-10T16:00:00.000Z'),
    );
    // Everything is back on August 1, free or not.
    expect(summerOff(given, new Date('2028-08-02T16:00:00.000Z'))).toBeNull();
  });

  it('is at once for a chapter that owes or is on its summer off', () => {
    expect(cancelTakesEffect(monthly(taken), july)).toBeNull();
    expect(
      cancelTakesEffect(monthly({ subscription_status: 'past_due' }), may),
    ).toBeNull();
  });
});
