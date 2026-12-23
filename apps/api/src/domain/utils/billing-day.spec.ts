import { billingDay, lastBillingDay } from './billing-day';

describe('lastBillingDay', () => {
  it.each([
    ['midnight in summer', '2027-09-01T04:00:00.000Z', '2027-08-31'],
    ['midnight in winter', '2027-12-01T05:00:00.000Z', '2027-11-30'],
    ['the middle of a day', '2027-08-31T17:00:00.000Z', '2027-08-31'],
    ["Postgres's own format", '2027-09-01T04:00:00+00:00', '2027-08-31'],
  ])('reads %s on the New York clock', (_label, at, day) => {
    expect(lastBillingDay(at)).toBe(day);
  });

  it('is null for a chapter with no date', () => {
    expect(lastBillingDay(null)).toBeNull();
    expect(lastBillingDay(undefined)).toBeNull();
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
