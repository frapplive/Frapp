import { chapterPlaque, PLAQUE_TEXT_MAX_LENGTH } from './chapter-plaque';

describe('chapterPlaque', () => {
  it('reads the three facts from the branding, trimmed', () => {
    expect(
      chapterPlaque({
        designation: ' Epsilon Chi ',
        founded_at: 1919,
        school_short: 'RPI',
        short_name: 'FIJI',
      }),
    ).toEqual({
      designation: 'Epsilon Chi',
      founded_year: 1919,
      school_short: 'RPI',
    });
  });

  it('cuts a name longer than any real one, never through a character', () => {
    const plaque = chapterPlaque({
      designation: 'a'.repeat(20_000),
      school_short: '\u{1F3DB}'.repeat(20_000),
    });
    expect(plaque.designation).toBe('a'.repeat(PLAQUE_TEXT_MAX_LENGTH));
    expect(plaque.school_short).toBe(
      '\u{1F3DB}'.repeat(PLAQUE_TEXT_MAX_LENGTH),
    );
  });

  it.each([
    ['nothing stored', {}],
    ['no branding', undefined],
    ['a null branding', null],
    ['blank text', { designation: '  ', school_short: '' }],
    ['values of another type', { designation: 7, school_short: ['RPI'] }],
  ])('answers null for each with %s', (_label, branding) => {
    expect(chapterPlaque(branding)).toEqual({
      designation: null,
      founded_year: null,
      school_short: null,
    });
  });

  it.each([
    ['a year', 1919, 1919],
    ['a year as text', ' 1919 ', 1919],
    ['a date', '1919-04-12', 1919],
    ['a timestamp', '1919-01-01T00:00:00+00:00', 1919],
    ['a written date', 'April 12, 1919', 1919],
    ['a two-digit year', '4/12/19', null],
    ['words', 'long ago', null],
    ['a year before any chapter', 1492, null],
    ['a run of digits', 19190412, null],
    ['not a number', Number.NaN, null],
    ['an object', { year: 1919 }, null],
    ['null', null, null],
  ])('reads the founded year from %s', (_label, founded_at, expected) => {
    expect(chapterPlaque({ founded_at }).founded_year).toBe(expected);
  });
});
