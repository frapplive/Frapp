import { InvalidInputError } from '#domain/errors/domain-error';
import { assertCardNoteHasChannel, typedCardNote } from './card-note';

describe('typedCardNote (#8187)', () => {
  it('keeps a typed note as written', () => {
    expect(typedCardNote('  See you there\n')).toBe('  See you there\n');
  });

  it('is null for nothing, whitespace, or only the keyboard placeholder', () => {
    expect(typedCardNote(undefined)).toBeNull();
    expect(typedCardNote(null)).toBeNull();
    expect(typedCardNote(' \n\t')).toBeNull();
    expect(typedCardNote('\uFFFC ')).toBeNull();
  });

  it('turns the keyboard placeholder in a note into a space', () => {
    expect(typedCardNote('hi\uFFFCthere')).toBe('hi there');
  });
});

describe('assertCardNoteHasChannel (#8187)', () => {
  it('passes a note that goes with a channel, and a create with neither', () => {
    expect(() =>
      assertCardNoteHasChannel({ channel_id: 'c', content: 'hi' }),
    ).not.toThrow();
    expect(() => assertCardNoteHasChannel({})).not.toThrow();
  });

  it('refuses a note or picks with no channel', () => {
    expect(() => assertCardNoteHasChannel({ content: '' })).toThrow(
      InvalidInputError,
    );
    expect(() => assertCardNoteHasChannel({ mention_picks: [] })).toThrow(
      InvalidInputError,
    );
  });
});
