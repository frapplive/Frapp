import {
  addMonths,
  billingDay,
  firstChargeAt,
  lastBillingDay,
} from './billing-day';

describe('lastBillingDay', () => {
  it.each([
    ['midnight in summer', '2027-09-01T04:00:00.000Z', '2027-08-31'],
    ['midnight in winter', '2027-12-01T05:00:00.000Z', '2027-11-30'],
    ['the middle of a day', '2027-08-31T17:00:00.000Z', '2027-08-30'],
    ['the first of a year', '2028-01-01T17:00:00.000Z', '2027-12-31'],
    ["Postgres's own format", '2027-09-01T04:00:00+00:00', '2027-08-31'],
  ])('reads %s on the New York clock', (_label, at, day) => {
    expect(lastBillingDay(at)).toBe(day);
  });

  it('is null for a chapter with no date', () => {
    expect(lastBillingDay(null)).toBeNull();
    expect(lastBillingDay(undefined)).toBeNull();
  });
});

describe('addMonths', () => {
  it.each([
    ['2027-12-01T11:00:00.000Z', '2028-02-01T11:00:00.000Z'],
    // February has no 31st, so its last day.
    ['2027-12-31T11:00:00.000Z', '2028-02-29T11:00:00.000Z'],
  ])('two months after %s is %s', (from, to) => {
    expect(addMonths(new Date(from), 2).toISOString()).toBe(to);
  });
});

describe('firstChargeAt', () => {
  it('stays on its day after the clocks change, at the same UTC time', () => {
    const first = firstChargeAt('2027-09-01T04:00:00+00:00');
    expect(billingDay(first.toISOString())).toBe('2027-09-01');

    const inWinter = new Date(first);
    inWinter.setUTCMonth(11);
    expect(billingDay(inWinter.toISOString())).toBe('2027-12-01');
    expect(lastBillingDay(inWinter.toISOString())).toBe('2027-11-30');
  });
});

describe('billingDay', () => {
  it.each([
    ['midnight in summer', '2027-09-01T04:00:00.000Z', '2027-09-01'],
    ['just before it', '2027-09-01T03:59:59.000Z', '2027-08-31'],
    ['midnight in winter', '2027-12-01T05:00:00.000Z', '2027-12-01'],
  ])('reads %s on the New York clock', (_label, at, day) => {
    expect(billingDay(at)).toBe(day);
  });

  it('is null for a chapter with no date', () => {
    expect(billingDay(null)).toBeNull();
    expect(billingDay(undefined)).toBeNull();
  });
});
