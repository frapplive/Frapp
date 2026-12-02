import { errorCodeOf, errorMessageOf } from './error-code';

describe('errorCodeOf', () => {
  it('reads a non-empty string code and nothing else', () => {
    expect(errorCodeOf({ code: 'role.base_conflict', message: 'x' })).toBe(
      'role.base_conflict',
    );
    expect(errorCodeOf({ code: '' })).toBeUndefined();
    expect(errorCodeOf({ code: 42 })).toBeUndefined();
    expect(errorCodeOf({ message: 'no code' })).toBeUndefined();
    expect(errorCodeOf('a string response')).toBeUndefined();
    expect(errorCodeOf(null)).toBeUndefined();
  });
});

describe('errorMessageOf', () => {
  const FALLBACK = 'Forbidden';

  it('reads a string response as it is', () => {
    expect(errorMessageOf('Member not found', FALLBACK)).toBe(
      'Member not found',
    );
  });

  it("reads an object's message", () => {
    expect(
      errorMessageOf({ code: 'x', message: 'Ranks too high.' }, FALLBACK),
    ).toBe('Ranks too high.');
  });

  it("joins the validation pipe's list", () => {
    expect(
      errorMessageOf(
        { message: ['role_id must be a UUID', 'member_ids is empty'] },
        FALLBACK,
      ),
    ).toBe('role_id must be a UUID, member_ids is empty');
  });

  it.each([
    ['no message', {}],
    ['an empty list', { message: [] }],
    ['a list that is not all strings', { message: ['a', 1] }],
    ['a message that is not text', { message: { nested: true } }],
    ['nothing', null],
    ['a number', 404],
  ])('falls back for %s', (_label, response) => {
    expect(errorMessageOf(response, FALLBACK)).toBe(FALLBACK);
  });
});
