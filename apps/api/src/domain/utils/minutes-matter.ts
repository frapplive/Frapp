import { COMMON, words } from './minutes-context';

/**
 * What a line of the minutes is about, in its own words, and how much of it
 * another line still says. The tasks step holds a rewritten or grouped task
 * to the items it is made of by these (`minutes-tasks.ts`).
 */

/** Words of three letters or fewer that say nothing about what a job is. */
const SMALL = new Set(
  (
    'a an the to of in on at by for from and or but as if so it its is are ' +
    'was be do did has had i me my we us our you he him his she her who all ' +
    'any out up off not no yes get got let can may one two now how why'
  ).split(' '),
);

/**
 * The words that say what a line is about, short names included ("ice",
 * "TV", "DJ"), since "Buy ice" has no other.
 */
function matterWords(text: string): string[] {
  return [
    ...new Set(words(text).filter((w) => !COMMON.has(w) && !SMALL.has(w))),
  ];
}

/** "Book" and "booking", "chore" and "chores", "fix" and "fixed". */
function sameWord(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!long.startsWith(short)) return false;
  return (
    short.length >= 4 ||
    /^(?:|s|es|ed|ing|ment)$/.test(long.slice(short.length))
  );
}

/**
 * How much of what `of` is about `said` still says, from 0 to 1; null when
 * `of` is about nothing ("Do it"). A member's name is who, not what, so
 * names given are left out of it.
 */
export function shareSaid(
  said: string,
  of: string,
  names: readonly string[] = [],
): number | null {
  const people = new Set(names.flatMap(words));
  const wanted = matterWords(of).filter((word) => !people.has(word));
  if (wanted.length === 0) return null;
  const has = matterWords(said);
  return (
    wanted.filter((word) => has.some((other) => sameWord(word, other))).length /
    wanted.length
  );
}
