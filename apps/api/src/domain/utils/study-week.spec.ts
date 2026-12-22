import {
  dayStartIn,
  isWeekStart,
  shiftDate,
  weekStartAt,
  weekStartOf,
} from './study-week';

describe('study weeks', () => {
  describe('weekStartOf', () => {
    it.each([
      ['a Sunday is its own week', '2026-12-20', '2026-12-20'],
      ['a Saturday is the week’s last day', '2026-12-26', '2026-12-20'],
      ['a week across a month', '2026-12-02', '2026-11-29'],
      ['a week across a year', '2027-01-01', '2026-12-27'],
    ])('%s', (_name, day, sunday) => {
      expect(weekStartOf(day)).toBe(sunday);
    });
  });

  describe('weekStartAt', () => {
    it('is the week it is where the reader is, not in UTC', () => {
      // Sunday 03:00 UTC: still Saturday evening in Los Angeles, and Sunday
      // afternoon in Auckland.
      const at = new Date('2026-12-20T03:00:00Z');
      expect(weekStartAt(at, 'America/Los_Angeles')).toBe('2026-12-13');
      expect(weekStartAt(at, 'UTC')).toBe('2026-12-20');
      expect(weekStartAt(at, 'Pacific/Auckland')).toBe('2026-12-20');

      // Saturday 12:00 UTC: already Sunday in Auckland.
      const saturday = new Date('2026-12-19T12:00:00Z');
      expect(weekStartAt(saturday, 'Pacific/Auckland')).toBe('2026-12-20');
      expect(weekStartAt(saturday, 'UTC')).toBe('2026-12-13');
    });

    it('turns over at midnight, to the second', () => {
      const zone = 'America/New_York';
      expect(weekStartAt(new Date('2026-12-20T04:59:59Z'), zone)).toBe(
        '2026-12-13',
      );
      expect(weekStartAt(new Date('2026-12-20T05:00:00Z'), zone)).toBe(
        '2026-12-20',
      );
    });
  });

  describe('dayStartIn', () => {
    const HOUR = 60 * 60 * 1000;
    const weekHours = (sunday: string, zone: string) =>
      (dayStartIn(shiftDate(sunday, 7), zone).getTime() -
        dayStartIn(sunday, zone).getTime()) /
      HOUR;

    it('is midnight where the reader is, on either side of UTC', () => {
      expect(dayStartIn('2026-12-20', 'America/New_York').toISOString()).toBe(
        '2026-12-20T05:00:00.000Z',
      );
      expect(dayStartIn('2026-12-20', 'Asia/Tokyo').toISOString()).toBe(
        '2026-12-19T15:00:00.000Z',
      );
    });

    it('makes the week the clocks change an hour long or short, not a day', () => {
      // Clocks go back on Sunday 2026-11-01 and forward on 2026-03-08.
      expect(weekHours('2026-10-25', 'America/New_York')).toBe(7 * 24);
      expect(weekHours('2026-11-01', 'America/New_York')).toBe(7 * 24 + 1);
      expect(weekHours('2026-03-08', 'America/New_York')).toBe(7 * 24 - 1);
    });

    it('begins the day after a midnight the clocks skip', () => {
      // Santiago's clocks jump from 00:00 to 01:00 on Sunday 2026-09-06.
      const start = dayStartIn('2026-09-06', 'America/Santiago');
      expect(weekStartAt(start, 'America/Santiago')).toBe('2026-09-06');
      expect(
        weekStartAt(new Date(start.getTime() - 1), 'America/Santiago'),
      ).toBe('2026-08-30');
    });
  });

  describe('shiftDate', () => {
    it('steps across months, years and a leap day', () => {
      expect(shiftDate('2026-12-27', 7)).toBe('2027-01-03');
      expect(shiftDate('2027-01-03', -7)).toBe('2026-12-27');
      expect(shiftDate('2028-02-28', 1)).toBe('2028-02-29');
    });
  });

  describe('isWeekStart', () => {
    it('takes a real Sunday and nothing else', () => {
      expect(isWeekStart('2026-12-20')).toBe(true);
      expect(isWeekStart('2026-12-21')).toBe(false);
      expect(isWeekStart('2026-02-30')).toBe(false);
      expect(isWeekStart('0000-00-00')).toBe(false);
      expect(isWeekStart('soon')).toBe(false);
    });
  });
});
