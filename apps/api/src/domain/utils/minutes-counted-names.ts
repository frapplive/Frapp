/**
 * Finds members' names in a line of minutes and puts a count where they
 * stood ("two members"), for `minutes-private.ts`. It is told whose names to
 * take out and never decides that itself.
 *
 * It works from who is in the chapter, not from strings alone, because a line
 * writes one person several ways ("Tyler Novak", "T. Novak", "Tyler") and two
 * people one way ("Mark", beside Mark Holloway).
 */
import { escapeRegExp } from '@repo/validation';
import { surnameAfter } from './minutes-names';

export interface NamedMember {
  userId: string;
  name: string;
}

/** What `names` turned out to be, in one line. */
export interface FoundNames {
  /** Where they stand. */
  places: Place[];
  /** The members they are. */
  members: NamedMember[];
  /** Those that are no member's name ("Big T"). */
  others: string[];
  /** How many of them the line doesn't write. */
  missed: number;
}

interface Place {
  start: number;
  end: number;
}

/**
 * How a name looks: a few letters and no digit, so an amount or a count
 * stays in the minutes whatever it is said to be.
 */
const NAME = /^\p{L}[\p{L}\p{M} .,()'’-]{0,59}$/u;
/** Before a name's first letter, or after its last. */
const LETTER = '[\\p{L}\\p{N}]';

/**
 * The line without accents or curly marks, one character for one, so a
 * place in it is the same place in the line.
 */
function plain(text: string): string {
  let out = '';
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (/[‘’ʼ`´]/u.test(char)) out += "'";
    else if (/[‐‑–]/u.test(char)) out += '-';
    else out += char.normalize('NFD')[0];
  }
  return out;
}

/** A name as a pattern for a `plain` line. */
const written = (name: string) =>
  plain(name.trim()).split(/\s+/u).map(escapeRegExp).join('\\s+');

/** "May 5": a day, whoever is called May. */
const DATE = '(?:Jan|January|April|May|June|August)\\s+\\d';

function placesOf(line: string, pattern: string, flags = 'gu'): Place[] {
  const whole = new RegExp(
    `(?<!${LETTER})(?!${DATE})(?:${pattern})(?!${LETTER})`,
    flags,
  );
  return [...plain(line).matchAll(whole)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}

const covers = (outer: Place, inner: Place) =>
  outer.start <= inner.start && inner.end <= outer.end;
const samePlace = (a: Place, b: Place) => covers(a, b) && covers(b, a);

const partsOf = (name: string) =>
  plain(name)
    .toLowerCase()
    .split(/[^\p{L}'-]+/u)
    .filter(Boolean);

/** Whether two ways of writing a name can be one person: "T. Novak", "Tyler". */
export function sameName(a: string, b: string): boolean {
  const [short, long] = [partsOf(a), partsOf(b)].sort(
    (x, y) => x.length - y.length,
  );
  if (short.length === 0) return false;
  if (short.join('') === long.map((part) => part[0]).join('')) return true;
  return (
    short.some((part) => part.length > 1 && long.includes(part)) &&
    short.every((part) =>
      long.some(
        (other) =>
          other === part ||
          (part.length === 1 && other.startsWith(part)) ||
          (other.length === 1 && part.startsWith(other)),
      ),
    )
  );
}

/** Every way a line writes a member: whole, by initial, first or last name. */
function waysToWrite(name: string): string {
  const words = plain(name.trim()).split(/\s+/u);
  const first = escapeRegExp(words[0]);
  const last = escapeRegExp(words[words.length - 1]);
  if (words.length === 1) return first;
  const [f, l] = [words[0][0], words[words.length - 1][0]].map(escapeRegExp);
  return [
    written(name),
    `${first}\\s+${last}`,
    `${f}\\.?\\s*${last}`,
    `${last},\\s*(?:${first}|${f}\\.?)`,
    `${first}\\s+${l}\\.?`,
    first,
    last,
  ].join('|');
}

type InFull = Place & { member: NamedMember };

/** Where the line writes a member's whole name. */
const inFullOf = (line: string, members: readonly NamedMember[]): InFull[] =>
  members.flatMap((member) =>
    placesOf(line, written(member.name)).map((place) => ({ ...place, member })),
  );

/** A lowercase word of four letters or more. */
const PLAIN_WORD = /(?<!\p{L})\p{Ll}[\p{L}'’-]{3,}/u;

/** Whether the word at `place` is the start of somebody else's name. */
function startsAnother(line: string, place: Place, surname = ''): boolean {
  // Where every word has a capital ("Call Tyler About Dues"), one after a
  // first name says nothing.
  if (!PLAIN_WORD.test(line)) return false;
  const after = surnameAfter(line, place.end);
  return after !== null && plain(after).toLowerCase() !== surname;
}

/**
 * "Will you email him?": what stands after a word that asks, not a name.
 * "Will you're behind, right?" says who, without its comma.
 */
const ASKED =
  /^\s+(?:you|we|i|he|she|they|it|that|this|there|(?:any|every|some)(?:one|body))\b(?!['’])[^.?!]*\?/iu;

/** Whether the word at `place` opens a question, whoever is called Will. */
const opensQuestion = (line: string, { start, end }: Place) =>
  /^(?:Will|May)$/u.test(line.slice(start, end)) &&
  /(?:^|[.?!]["'”’)]*\s+)$/u.test(line.slice(0, start)) &&
  ASKED.test(line.slice(end));

/** Where one name the line was found to hold stands in it. */
function placesFor(
  line: string,
  name: string,
  members: readonly NamedMember[],
  inFull: readonly InFull[],
): Place[] {
  const oneWord = !/\s/u.test(name);
  // As it is written, then in any capitals ("big t").
  for (const flags of ['gu', 'giu']) {
    const all = placesOf(line, written(name), flags);
    if (all.length === 0) continue;
    const longer = (place: Place) =>
      inFull.find((full) => covers(full, place) && !samePlace(full, place));
    const alone = all.filter((place) => !longer(place));
    if (alone.length === 0) {
      // Only ever inside a member's whole name: it is them.
      return all.flatMap((place) => longer(place) ?? []);
    }
    const theirs = alone.filter(
      (place) =>
        !oneWord || !(startsAnother(line, place) || opensQuestion(line, place)),
    );
    return theirs.length > 0 ? theirs : alone;
  }
  // The line writes them some other way: "Novak, T." for "T. Novak".
  const alike = members.filter((member) => sameName(name, member.name));
  const ways =
    alike.length > 0 ? alike.map(({ name: whole }) => whole) : [name];
  return ways.flatMap((way) =>
    placesOf(line, waysToWrite(way)).filter(
      (place) =>
        !inFull.some(
          (full) => covers(full, place) && !alike.includes(full.member),
        ),
    ),
  );
}

/** Who `names` are in this line, and where they stand. */
export function findNames(
  line: string,
  names: readonly string[],
  members: readonly NamedMember[],
): FoundNames {
  const inFull = inFullOf(line, members);
  const found: FoundNames = { places: [], members: [], others: [], missed: 0 };
  for (const given of names) {
    const name = given.trim().replace(/['’]s$/u, '');
    const places = NAME.test(name)
      ? placesFor(line, name, members, inFull)
      : [];
    if (places.length === 0) {
      found.missed += 1;
      continue;
    }
    found.places.push(...places);
    const whole = inFull.filter((full) =>
      places.some((place) => samePlace(full, place)),
    );
    const alike = members.filter((member) => sameName(name, member.name));
    // "Mark" in a line that also writes Mark Holloway whole is another Mark.
    const apart = alike.filter(
      (member) => !inFull.some((full) => full.member === member),
    );
    if (whole.length > 0) found.members.push(...whole.map((at) => at.member));
    else if (alike.length === 0) found.others.push(name);
    else found.members.push(...(apart.length > 0 ? apart : alike));
  }
  return found;
}

/** Everywhere else the line writes someone who is taken out of it. */
function placesOfMembers(
  line: string,
  taken: readonly NamedMember[],
  members: readonly NamedMember[],
): Place[] {
  const others = inFullOf(line, members).filter(
    ({ member }) => !taken.includes(member),
  );
  return taken.flatMap((member) => {
    const surname = partsOf(member.name).at(-1);
    return placesOf(line, waysToWrite(member.name)).filter(
      (place) =>
        !others.some((other) => covers(other, place)) &&
        (/\s/u.test(line.slice(place.start, place.end)) ||
          !(startsAnother(line, place, surname) || opensQuestion(line, place))),
    );
  });
}

/**
 * The line with a count of members where it writes `names`, or any of
 * `also`, who were found in another line about the same matter.
 */
export function countNames(
  line: string,
  names: readonly string[],
  members: readonly NamedMember[] = [],
  also: { members: readonly NamedMember[]; others: readonly string[] } = {
    members: [],
    others: [],
  },
): string {
  const found = findNames(line, names, members);
  const groups = groupsOf(line, [
    ...found.places,
    ...findNames(line, also.others, members).places,
    ...placesOfMembers(line, [...found.members, ...also.members], members),
  ]);
  const counted: string[] = [];
  let out = '';
  let rest = 0;
  for (const group of groups) {
    const put = countInstead(
      out + line.slice(rest, group.start),
      line.slice(group.end),
      onePerPerson(group.names),
      counted,
    );
    counted.push(
      ...onePerPerson(group.names).filter((name) => !isIn(counted, name)),
    );
    out = put.before;
    rest = line.length - put.after.length;
  }
  return out + line.slice(rest);
}

interface Group extends Place {
  names: string[];
}

/** What stands between names said together: "Sam, Alex and Kim". */
const JOINS = /^\s*(?:,\s*(?:and|or|&)?|and|or|&|\+|\/)\s*$/iu;

function groupsOf(line: string, places: readonly Place[]): Group[] {
  const groups: Group[] = [];
  const inOrder = [...places].sort(
    (a, b) => a.start - b.start || b.end - a.end,
  );
  for (const { start, end } of inOrder) {
    const last = groups[groups.length - 1];
    if (last && start < last.end) continue;
    const name = line.slice(start, end);
    if (last && JOINS.test(line.slice(last.end, start))) {
      last.end = end;
      last.names.push(name);
    } else {
      groups.push({ start, end, names: [name] });
    }
  }
  return groups;
}

const isIn = (names: readonly string[], name: string) =>
  names.some((other) => sameName(name, other));
const onePerPerson = (names: readonly string[]) =>
  names.filter((name, index) => !isIn(names.slice(0, index), name));

const COUNTS =
  'one two three four five six seven eight nine ten eleven twelve'.split(' ');
const A_COUNT = `(?:${COUNTS.join('|')}|\\d{1,3})`;
const countOf = (count: number) => COUNTS[count - 1] ?? String(count);
const valueOf = (count: string) => {
  const word = COUNTS.indexOf(count.toLowerCase());
  return word < 0 ? Number(count) : word + 1;
};
const plural = (count: number) => (count === 1 ? 'member' : 'members');
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A figure that is a time, a date, a price or a place in a list. */
const NOT_A_COUNT =
  /(?:[$#£€.,:/-]|\b(?:at|by|on|until|jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.?\s)\s*$/iu;
const A_COUNT_IN_TEXT = new RegExp(
  `\\b(${A_COUNT})\\b(?![,.:]?\\d|\\s*(?:%|[ap]\\.?m\\b))`,
  'giu',
);
/** After "one", when it counts a person: "one is", "one member". */
const ONE_PERSON =
  /^\s+(?:members?|person|is|was|has|still|more|left|other)\b/iu;

/** Whether the sentence that ends `before` already says how many they are. */
function saysHowMany(before: string, count: number): boolean {
  const sentence = before.split(/[.!?]["”’)]*\s+/u).at(-1) ?? '';
  return [...sentence.matchAll(A_COUNT_IN_TEXT)].some((match) => {
    if (valueOf(match[1]) !== count) return false;
    const end = match.index + match[0].length;
    if (count === 1 && !ONE_PERSON.test(sentence.slice(end))) return false;
    return (
      !/^\d/u.test(match[1]) ||
      !NOT_A_COUNT.test(sentence.slice(0, match.index))
    );
  });
}

/** "two members" where the names stood, or nothing where a count already does. */
function countInstead(
  before: string,
  after: string,
  names: readonly string[],
  counted: readonly string[],
): { before: string; after: string } {
  const ends = /^\s*(?:[.;!?]|$)/u.test(after);
  // "Two members (Sam and Kim) are…", "Two are on plans, Sam and Kim."
  const aside =
    /\s*(?:([,:(–—])|,?\s*\b(?:including|namely|such\s+as))\s*$/u.exec(before);
  if (aside && saysHowMany(before.slice(0, aside.index), names.length)) {
    const head = before.slice(0, aside.index);
    if (aside[1] === '(' && /^\s*\)/u.test(after)) {
      return { before: head, after: after.replace(/^\s*\)/u, '') };
    }
    if (ends) return { before: head, after };
    if (/^\s*[,–—]/u.test(after)) {
      return {
        before: head,
        after: /^\s*,\s*(?:and|but|so|while|which|with|who)\b/iu.test(after)
          ? after
          : after.replace(/^\s*[,–—]/u, ''),
      };
    }
  }
  // "the two members Sam and Kim"
  if (
    new RegExp(`\\b${A_COUNT}\\s+(?:members?|people)\\s+$`, 'iu').test(before)
  ) {
    return { before: before.trimEnd(), after };
  }
  const head = before.replace(/\b(?:the\s+)?members?\s+$/iu, '');
  const phrase = phraseFor(names, counted);
  const opens = !/[\p{L}\p{N}]/u.test(head) || /[.!?]["”’)]?\s+$/u.test(head);
  return { before: head + (opens ? capital(phrase) : phrase), after };
}

/** What stands for `names` in a line that has `counted` others already. */
function phraseFor(
  names: readonly string[],
  counted: readonly string[],
): string {
  const again = names.filter((name) => isIn(counted, name)).length;
  const fresh = names.length - again;
  const said: string[] = [];
  if (again > 0 && again < counted.length) {
    said.push(`${countOf(again)} of those members`);
  } else if (again > 0) {
    said.push(again === 1 ? 'that member' : `those ${countOf(again)} members`);
  }
  if (fresh > 0 && counted.length > 0) {
    said.push(
      fresh === 1 ? 'another member' : `${countOf(fresh)} other members`,
    );
  } else if (fresh > 0) {
    said.push(`${countOf(fresh)} ${plural(fresh)}`);
  }
  return said.join(' and ');
}

/** Bullets that were only names, one after another, as one count. */
export function joinCounts(
  was: readonly string[],
  now: readonly string[],
): string {
  const only = new RegExp(
    `^(\\s*(?:[-•*–]|\\d+[.)])\\s+)(${A_COUNT}) members?$`,
    'iu',
  );
  const out: string[] = [];
  let bullet = '';
  let run = 0;
  now.forEach((line, index) => {
    const match = line === was[index] ? null : only.exec(line);
    if (!match) {
      run = 0;
      out.push(line);
      return;
    }
    if (run > 0) out.pop();
    else bullet = match[1];
    run += valueOf(match[2]);
    out.push(`${bullet}${capital(countOf(run))} ${plural(run)}`);
  });
  return out.join('\n');
}

const NEXT_MEMBER = ['another', 'a third', 'a fourth', 'a fifth', 'a sixth'];

/**
 * A line that reads like no other in its list. Two that lost different names
 * can end up the same ("Meet with one member about his dues"), and everything
 * that reads minutes knows an item by its words.
 */
export function toldApart(
  text: string,
  taken: (candidate: string) => boolean,
): string {
  if (!taken(text)) return text;
  const inWords = NEXT_MEMBER.map((which) =>
    text.replace(/\bone member\b/iu, (one) =>
      one.startsWith('O') ? `${capital(which)} member` : `${which} member`,
    ),
  );
  const byNumber = Array.from({ length: 99 }, (_, at) => `${text} (${at + 2})`);
  return [...inWords, ...byNumber].find((line) => !taken(line)) ?? text;
}
