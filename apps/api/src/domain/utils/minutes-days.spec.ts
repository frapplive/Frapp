import { saysDay } from './minutes-days';

/** A Monday. */
const MEETING = '2026-11-09';

describe('whether a line says this very day', () => {
  it.each([
    ['the last home game, which is the 21st', '2026-11-21'],
    ['It has to be in by November 21', '2026-11-21'],
    ['Nov. 21st works', '2026-11-21'],
    ['the 21st of November', '2026-11-21'],
    ['due 11/21', '2026-11-21'],
    ['due 12/4', '2026-12-04'],
    ["I'll text him tonight", '2026-11-09'],
    ['Call him tomorrow morning then', '2026-11-10'],
    ["I'll post the list on Wednesday", '2026-11-11'],
    ['next Monday', '2026-11-16'],
  ])('%s: %s', (text, date) => {
    expect(saysDay(text, date, MEETING)).toBe(true);
  });

  it.each([
    // Another day, or another month's.
    ['the last home game, which is the 21st', '2026-11-20'],
    ['It opens December 21st', '2026-11-21'],
    ['the 21st of December', '2026-11-21'],
    ['due 11/2', '2026-11-21'],
    ['due 11/21', '2026-11-02'],
    // A count is not a day.
    ['we have 21 coats', '2026-11-21'],
    // Which Wednesday it is can't be told past a week.
    ["I'll post the list on Wednesday", '2026-11-25'],
    ['tomorrow', '2026-11-12'],
    ['sometime soon', '2026-11-12'],
    // Not a weekday.
    ['she sat down', '2026-11-13'],
    ['the 21st', 'not a date'],
  ])('not %s: %s', (text, date) => {
    expect(saysDay(text, date, MEETING)).toBe(false);
  });
});
