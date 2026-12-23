import { durationWords } from './duration-words';

describe('durationWords', () => {
  it.each([
    [0, '0 minutes'],
    [1, '1 minute'],
    [45, '45 minutes'],
    [60, '1 hour'],
    [61, '1 hour 1 minute'],
    [120, '2 hours'],
    [150, '2 hours 30 minutes'],
  ])('writes %i minutes as %s', (minutes, words) => {
    expect(durationWords(minutes)).toBe(words);
  });
});
