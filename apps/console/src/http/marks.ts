/**
 * The letters in an account's mark, the rounded square beside an agent
 * (pages.ts `face`). Two letters taken from the account's name, and not
 * the same two for two connected accounts with different names while the
 * later one's name has a letter, or a digit from 2 to 9, left to take (#6880).
 *
 * The rule is pure. The one thing kept here is the set of connected
 * accounts' marks, which the server reads once for each page it draws and
 * hands over with `setAccountMarks`, so that `face()` and its callers go on
 * taking only a name. The set is the same for every viewer. A name that is
 * no longer connected (on an old note, call or lesson) gets its plain mark,
 * which can be the same as a connected account's.
 */

const LETTERS = /[^\p{L}\p{N}]+/gu;

/** A name's words, each with only its letters and digits, in order. */
const wordsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((word) => [...word.replace(LETTERS, "")])
    .filter((word) => word.length > 0);

/**
 * The mark a name gets by itself: the initials of its first two words
 * ("Burner Account" is BA, "Frapp Devs Admin" is FD), or the first two
 * letters of a one-word name ("Laptop" is LA).
 */
export function plainMark(name: string): string {
  const [first, second] = wordsOf(name);
  if (!first) return "?";
  return ((first[0] ?? "") + (second ? (second[0] ?? "") : (first[1] ?? ""))).toUpperCase();
}

/**
 * The marks of the connected accounts, by name. `names` arrives oldest
 * connection first, and marks are handed out in that order: the first keeps
 * its plain mark, and a later one whose mark is taken keeps its first letter
 * and takes the next letter of its name that gives a free mark ("Burner
 * Account" is BA, then "Beta Access" is BE). So a mark already on the page
 * does not change when another account connects. A name whose every letter
 * is taken gets its first letter and a digit, and past nine of those its
 * plain mark, shared.
 */
export function accountMarks(names: readonly string[]): Map<string, string> {
  const marks = new Map<string, string>();
  const taken = new Set<string>();
  for (const name of names) {
    if (marks.has(name)) continue;
    const plain = plainMark(name);
    let mark = plain;
    if (taken.has(mark)) {
      const first = [...plain][0] ?? "?";
      const rest = wordsOf(name).flat().slice(1);
      const candidates = [...rest.map((letter) => first + letter.toUpperCase()), ...[2, 3, 4, 5, 6, 7, 8, 9].map((digit) => `${first}${digit}`)];
      mark = candidates.find((candidate) => !taken.has(candidate)) ?? plain;
    }
    taken.add(mark);
    marks.set(name, mark);
  }
  return marks;
}

let connected: ReadonlyMap<string, string> = new Map();

/** Hands over the connected accounts' names, oldest connection first, before a page is drawn. */
export function setAccountMarks(names: readonly string[]): void {
  connected = accountMarks(names);
}

/** An account's mark: the one it holds among the connected accounts, else its plain one (a name on an old note or call that is no longer connected). */
export const markOf = (name: string) => connected.get(name) ?? plainMark(name);
