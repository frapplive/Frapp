import { boundedEditDistance, escapeRegExp } from '@repo/validation';
import type { MinutesRosterMember } from './minutes-sources';

/**
 * Which chapter member a line of the sources names (`spec/behavior/
 * meetings.md` § Drafting from notes). Code, not the model: a name the
 * model wrote is only ever a claim, and it stands when a line says so in a
 * way no other member answers to.
 */

/**
 * The member an action item belongs to: the roster member the model named,
 * and only when the quoted line itself names them in a way no other member
 * answers to (`meetings.md` § Suggested tasks: "an owner only when one was
 * named", "two members with the same first name are the officer's pick").
 *
 * A line names a member by their full name, first name, last name or
 * initials, or by an office they hold ("treasurer", "VP"), or by a misheard
 * spelling of their first or last name that is close to no other member's
 * (`quoteNamesMember`).
 */
export function ownerNamedIn(
  owner: string | null,
  quote: string,
  roster: readonly MinutesRosterMember[],
): string | null {
  const wanted = owner?.trim().toLowerCase();
  if (!wanted) return null;
  const matches = roster.filter(
    (member) => member.name.trim().toLowerCase() === wanted,
  );
  // Two members with the same full name: the officer picks.
  if (matches.length !== 1) return null;
  const member = matches[0];
  if (!quoteNamesMember(quote, member, roster)) return null;
  // "Jake and Marcus to book the venue": a line that names a second member
  // names no one owner, so the officer picks.
  const alsoNamed = roster.some(
    (other) =>
      other.userId !== member.userId &&
      handlesOf(other).some(
        (theirs) =>
          mentionsMember(quote, theirs, other) &&
          !handlesOf(member).some((own) => sameHandle(own, theirs)),
      ),
  );
  return alsoNamed || mishearsAnother(quote, member, roster)
    ? null
    : member.userId;
}

/**
 * Whether the quoted line names this member by something no other member
 * answers to: one of their handles (`handlesOf`), or else a misheard spelling
 * of their first or last name where a name stands (`mishearsOnly`). The
 * model is told to write a misheard name as the roster spells it while
 * copying the quote word for word (2026-11-18), so "Olton to book the venue"
 * is Alton Smith's line (#5490).
 */
export function quoteNamesMember(
  quote: string,
  member: MinutesRosterMember,
  roster: readonly MinutesRosterMember[],
): boolean {
  const named = handlesOf(member).some(
    (handle) =>
      mentionsMember(quote, handle, member) &&
      roster.filter((other) =>
        handlesOf(other).some((theirs) => sameHandle(theirs, handle)),
      ).length === 1,
  );
  return named || mishearsOnly(quote, member, roster);
}

/**
 * Whether the quote names this member by a misheard spelling of their first
 * or last name (#5490): a word one edit from it (a neighbour swap counts as
 * one), or two when both are seven letters or longer, close to no other
 * member's name and not itself any member's handle. Only a word that stands
 * where a name stands counts (`heardNames`), so an ordinary word that happens
 * to be one letter off a name ("Grand" for Grant, "Cater" for Carter) never
 * backs an owner the model made up.
 */
function mishearsOnly(
  quote: string,
  member: MinutesRosterMember,
  roster: readonly MinutesRosterMember[],
): boolean {
  return heardNames(quote, roster).some((word) => {
    const near = nearMembers(word, roster);
    return near.length === 1 && near[0].userId === member.userId;
  });
}

/**
 * Whether the quote also names another member than `member` by a misheard
 * spelling: "Olton and Marcos to book the venue" names two members, so no
 * one owner. Besides where a name stands, a word beside "and" or "or" counts
 * here, since it can only clear an owner, never pick one.
 */
function mishearsAnother(
  quote: string,
  member: MinutesRosterMember,
  roster: readonly MinutesRosterMember[],
): boolean {
  return heardNames(quote, roster, true).some((word) =>
    nearMembers(word, roster).some((other) => other.userId !== member.userId),
  );
}

/** Five letters: "Olton" for Alton, never "Make" for Mike (#5490). */
const MISHEARD_MIN_LENGTH = 5;

/** Capitalized words that are never a name, whatever member they are near. */
const NEVER_A_NAME = new Set([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
  'january',
  'february',
  'march',
  'april',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]);

/** Words a doer's name opens a line with ("Olton to book", "Olton will"). */
const AFTER_A_DOER = new Set([
  'to',
  'will',
  'should',
  'needs',
  'need',
  'can',
  'volunteered',
  'offered',
  'agreed',
  'said',
]);

/** Words a message's recipient follows ("tell Olton the bus is booked"). */
const BEFORE_A_RECIPIENT = new Set(['tell', 'ask', 'remind', 'let']);

/** "Olton and Marcos", "Olton or Marcos": a second name beside the first. */
const AND_OR = new Set(['and', 'or', '&']);

interface HeardWord {
  /** Lowercased, without a trailing possessive. */
  key: string;
  before: string | undefined;
  after: string | undefined;
  /** The word as written right after it, to tell a surname from a verb. */
  afterText: string | undefined;
  colon: boolean;
}

/**
 * The quote's capitalized words that could be a misheard name: five letters
 * or more, never a day or month, and not any member's handle (that would
 * name that member, not mishear one).
 */
function candidateWords(
  quote: string,
  roster: readonly MinutesRosterMember[],
): HeardWord[] {
  const exact = new Set(
    roster.flatMap((other) =>
      handlesOf(other).map((handle) => handle.text.toLowerCase()),
    ),
  );
  const tokens = quote
    .split(/\s+/)
    .map((token) => ({
      text: token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'’-]+$/gu, ''),
      colon: /:$/.test(token),
    }))
    .filter((token) => token.text);
  const out: HeardWord[] = [];
  tokens.forEach((token, at) => {
    if (!/^\p{Lu}/u.test(token.text)) return;
    const key = token.text.replace(/['’]s$/u, '').toLowerCase();
    if (key.length < MISHEARD_MIN_LENGTH) return;
    if (exact.has(key) || NEVER_A_NAME.has(key)) return;
    out.push({
      key,
      before: tokens[at - 1]?.text.toLowerCase(),
      after: tokens[at + 1]?.text.toLowerCase(),
      afterText: tokens[at + 1]?.text,
      colon: token.colon,
    });
  });
  return out;
}

/**
 * The candidate words that stand where a name stands: a doer opening what
 * they will do ("Olton to book the venue", "Olton: book the bus"), or whom a
 * message goes to ("tell Olton the bus is booked"). A word followed by
 * another capitalized word is a full name of its own, and that is someone
 * else ("Markus Holloway" is not Marcus Bell; Paul, 2026-12-01). With
 * `besideAnd`, a word beside "and" or "or" counts too (`mishearsAnother`).
 */
function heardNames(
  quote: string,
  roster: readonly MinutesRosterMember[],
  besideAnd = false,
): string[] {
  return candidateWords(quote, roster)
    .filter((word) => !word.afterText || !/^\p{Lu}/u.test(word.afterText))
    .filter(
      (word) =>
        word.colon ||
        (word.after !== undefined && AFTER_A_DOER.has(word.after)) ||
        (word.before !== undefined && BEFORE_A_RECIPIENT.has(word.before)) ||
        (besideAnd &&
          ((word.before !== undefined && AND_OR.has(word.before)) ||
            (word.after !== undefined && AND_OR.has(word.after)))),
    )
    .map((word) => word.key);
}

/** The members whose first or last name a heard word is near. */
function nearMembers(
  word: string,
  roster: readonly MinutesRosterMember[],
): MinutesRosterMember[] {
  return roster.filter((other) =>
    nameWordsOf(other).some((name) => {
      const shorter = Math.min(name.length, word.length);
      if (shorter < MISHEARD_MIN_LENGTH) return false;
      const edits = shorter >= 7 ? 2 : 1;
      return boundedEditDistance(word, name, edits) <= edits;
    }),
  );
}

/** A member's first and last name, lowercased: what a transcript mishears. */
function nameWordsOf(member: MinutesRosterMember): string[] {
  const words = member.name.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return words.length > 1 ? [words[0], words[words.length - 1]] : words;
}

interface Handle {
  text: string;
  /** Initials match only as written ("VP", never "vp" inside a word). */
  exactCase: boolean;
}

function handlesOf(member: MinutesRosterMember): Handle[] {
  const handles: Handle[] = [];
  const add = (text: string, exactCase = false) => {
    const trimmed = text.trim();
    if (trimmed.length >= 2) handles.push({ text: trimmed, exactCase });
  };
  const words = member.name.trim().split(/\s+/).filter(Boolean);
  add(member.name);
  if (words.length > 1) {
    add(words[0]);
    add(words[words.length - 1]);
    add(initialsOf(words), true);
  }
  for (const role of member.roles) {
    add(role);
    const roleWords = role.trim().split(/\s+/).filter(Boolean);
    if (roleWords.length > 1) add(initialsOf(roleWords), true);
  }
  return handles;
}

function initialsOf(words: string[]): string {
  return words.map((word) => word[0].toUpperCase()).join('');
}

function sameHandle(a: Handle, b: Handle): boolean {
  return a.exactCase || b.exactCase
    ? a.text === b.text
    : a.text.toLowerCase() === b.text.toLowerCase();
}

/**
 * Whether the quote names this member by this handle. A first name followed
 * by another surname is someone else: "send both items to Mark Holloway"
 * never names Mark Reyes (Paul, 2026-12-01).
 */
function mentionsMember(
  quote: string,
  handle: Handle,
  member: MinutesRosterMember,
): boolean {
  const words = member.name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || handle.text !== words[0]) {
    return mentions(quote, handle);
  }
  const last = words[words.length - 1].toLowerCase();
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(handle.text)}(?![\\p{L}\\p{N}])`,
    'giu',
  );
  for (const match of quote.matchAll(pattern)) {
    const after = surnameAfter(quote, match.index + match[0].length);
    if (after === null || after.toLowerCase() === last) return true;
  }
  return false;
}

const DAY_OR_MONTH =
  /^(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|January|February|March|April|May|June|July|August|September|October|November|December)$/u;

/**
 * The surname right after a first name that ends at `end`, or null. Only a
 * capital starts one, and a day or a month isn't one ("remind Sam Friday").
 */
export function surnameAfter(line: string, end: number): string | null {
  const next = /^\s+(\p{Lu}[\p{L}'’-]*)/u.exec(line.slice(end));
  if (!next) return null;
  const word = next[1].replace(/['’]s$/u, '');
  return DAY_OR_MONTH.test(word) ? null : word;
}

/** Whether `quote` holds `handle` as a word of its own. */
function mentions(quote: string, handle: Handle): boolean {
  const escaped = escapeRegExp(handle.text);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    handle.exactCase ? 'u' : 'iu',
  );
  return pattern.test(quote);
}
