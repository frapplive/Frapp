import { rememberBounded } from './bounded-memo';

describe('rememberBounded', () => {
  it('keeps at most `max` entries, dropping the one heard from longest ago', () => {
    const memo = new Map<string, number>();
    rememberBounded(memo, 'a', 1, 2);
    rememberBounded(memo, 'b', 2, 2);
    rememberBounded(memo, 'c', 3, 2);

    expect([...memo.entries()]).toEqual([
      ['b', 2],
      ['c', 3],
    ]);
  });

  it('moves a key it hears from again to the newest place', () => {
    const memo = new Map<string, number>();
    rememberBounded(memo, 'a', 1, 2);
    rememberBounded(memo, 'b', 2, 2);
    rememberBounded(memo, 'a', 10, 2);
    rememberBounded(memo, 'c', 3, 2);

    expect([...memo.entries()]).toEqual([
      ['a', 10],
      ['c', 3],
    ]);
  });
});
