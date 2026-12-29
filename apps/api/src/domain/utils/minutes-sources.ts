import { isQuoteGrounded, isWholeLineOfSource } from './quote-grounding';

/**
 * What a minutes draft is written from, and how a quote is matched to it.
 *
 * Every check on a draft comes down to one question: is this a line of the
 * sources, and which one? `verifyMinutesDraft`, the voices (`minutes-voices.ts`)
 * and the tasks step (`minutes-tasks.ts`) all ask it here, so none of them can
 * accept words another would refuse.
 */

/** One member, as the drafter is told about them. */
export interface MinutesRosterMember {
  userId: string;
  /** The display name, as the roster writes it. */
  name: string;
  /** The names of the roles they hold. */
  roles: string[];
  /** Whether they checked in to this meeting's event. */
  checkedIn: boolean;
}

/** Who is in the chapter, as every prompt about a meeting is told. */
export function minutesRoster(
  members: readonly {
    user_id: string;
    display_name: string;
    role_ids: readonly string[];
  }[],
  roles: readonly { id: string; name: string }[],
  checkedIn: ReadonlySet<string> = new Set(),
): MinutesRosterMember[] {
  const roleNames = new Map(roles.map((role) => [role.id, role.name]));
  return members
    .filter((member) => member.display_name.trim().length > 0)
    .map((member) => ({
      userId: member.user_id,
      name: member.display_name.trim(),
      roles: member.role_ids.flatMap((id) => roleNames.get(id) ?? []),
      checkedIn: checkedIn.has(member.user_id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** One thing the draft is written from (#4935). */
export interface MinutesSource {
  /** How the prompt names it: "S1", "S2". */
  id: string;
  kind: 'notes' | 'recording';
  /** Whose notes, by roster name; "Recording" for the transcript. */
  label: string;
  /** Why a note-taker ranks where they do, told to the model ("minutes author"). */
  standing: string | null;
  /**
   * A note-taker's rank: lower settles a disagreement. The recording's is
   * never compared; it wins where it covers the moment.
   */
  rank: number;
  /** The note-taker, or null for the recording. */
  userId: string | null;
  text: string;
}

/**
 * Which version goes into the minutes (`meetings.md` § Several note-takers):
 * the recording's, where it has one; otherwise the note-taker who ranks
 * highest; and none when the highest rank is shared, for the author to pick.
 */
export function settle(sources: readonly MinutesSource[]): {
  chosen: number | null;
  settledBy: 'recording' | 'authority' | null;
} {
  const recording = sources.findIndex((source) => source.kind === 'recording');
  if (recording >= 0) return { chosen: recording, settledBy: 'recording' };
  const best = Math.min(...sources.map((source) => source.rank));
  const top = sources
    .map((source, index) => ({ source, index }))
    .filter(({ source }) => source.rank === best);
  return top.length === 1
    ? { chosen: top[0].index, settledBy: 'authority' }
    : { chosen: null, settledBy: null };
}

/**
 * A quote that misses its line only by how it is written (letter case,
 * spacing, curly quotes, a trailing period) is put back to the line itself,
 * word for word, so the item is kept and still cites what the notes say.
 * Long transcripts lost real decisions to this (Paul, 2026-11-16). Only one
 * line may match: a quote two lines could be is left as it was, to be left
 * out like any other.
 */
export function recoverQuote(
  quote: string,
  sources: readonly MinutesSource[],
): string {
  if (sources.some((source) => isLineOfNotes(quote, source.text))) return quote;
  const wanted = loose(quote);
  if (wanted.length < QUOTE_MIN_LENGTH) return quote;
  const found = new Set<string>();
  for (const source of sources) {
    for (const line of source.text.split(/\r?\n/)) {
      if (loose(line).includes(wanted)) found.add(line.trim());
      if (found.size > 1) return quote;
    }
  }
  const [line] = [...found];
  return line && line.length > 0 ? line : quote;
}

/** A line as compared for recovery: case, spacing, quote marks and end punctuation set aside. */
function loose(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201b`]/g, "'")
    .replace(/[\u201c\u201d\u201f]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s"'.,;:!?-]+|[\s"'.,;:!?-]+$/g, '');
}

/**
 * The source a quote is a line of: the one the model named when it holds the
 * line, otherwise the one source that does (or, when several wrote the same
 * line, the one that settles most). Null when no source holds it.
 */
export function locate(
  quote: string,
  named: string | undefined,
  sources: readonly MinutesSource[],
): MinutesSource | null {
  const claimed = sources.find((source) => source.id === named);
  if (claimed && isLineOfNotes(quote, claimed.text)) return claimed;
  const holders = sources.filter((source) => isLineOfNotes(quote, source.text));
  if (holders.length === 0) return null;
  const { chosen } = settle(holders);
  return holders[chosen ?? 0];
}

/**
 * "50 points", "5 pts", "give Jake points", "points for the cleanup".
 * "Get the talking points to the council" awards none.
 */
export const AWARDS_POINTS =
  /\b\d+\s*(?:points?|pts?)\b|\b(?:give|gives|gave|award|awards|awarded|dock|docked|deduct|earn|earns|earned|gets?|got)\b[^.\n]*(?<!\b(?:talking|bullet) )\bpoints?\b/i;

/**
 * A due date is kept only when the quoted line says when: a number, a
 * weekday, a month, or a word like "tomorrow". Which day it works out to is
 * the model's reading and the officer's to check; a date for a line that
 * names no day at all is a guess.
 */
export const NAMES_A_DAY =
  /\d|\b(?:mon|tues?|wed(?:nes)?|thur?s?|fri|sat(?:ur)?|sun)(?:day)?\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|\b(?:today|tonight|tomorrow|tmrw|weekend|week|month|eod|eow)\b/i;

/** The shortest piece of a line that counts as quoting it. */
const QUOTE_MIN_LENGTH = 12;

/**
 * Whether the quote is a line of the notes: word for word (`isQuoteGrounded`),
 * inside one line and never across two, and either the whole line or enough
 * of it to be that line and no other. So "the" or "22" backs nothing, and a
 * quote can't borrow a name or a count from the line beside it.
 */
function isLineOfNotes(quote: string, notes: string): boolean {
  if (!isQuoteGrounded(quote, notes) || /[\r\n]/.test(quote.trim())) {
    return false;
  }
  if (quote.trim().length >= QUOTE_MIN_LENGTH) return true;
  return isWholeLineOfSource(quote, notes);
}

/** A `YYYY-MM-DD` that is a day on the calendar, or null. */
export function realDate(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value)
    ? value
    : null;
}

export function clamp(value: string, max: number): string {
  return value.trim().slice(0, max).trim();
}

/** Where some words stand in the sources: which one, and how far into it. */
export interface MinutesPlace {
  source: MinutesSource;
  start: number;
}

/**
 * Every place the words stand as a line of a source (`isLineOfNotes`), in
 * meeting order within each source. Empty when no source holds them.
 */
export function placesOf(
  quote: string,
  sources: readonly MinutesSource[],
): MinutesPlace[] {
  const wanted = quote.trim();
  const out: MinutesPlace[] = [];
  for (const source of sources) {
    if (!isLineOfNotes(wanted, source.text)) continue;
    const whole = wanted.length < QUOTE_MIN_LENGTH;
    for (
      let at = source.text.indexOf(wanted);
      at >= 0;
      at = source.text.indexOf(wanted, at + wanted.length)
    ) {
      if (!whole || lineAt(source.text, at).trim() === wanted) {
        out.push({ source, start: at });
      }
    }
  }
  return out;
}

/** The whole line a position falls in. */
export function lineAt(text: string, position: number): string {
  const from = text.lastIndexOf('\n', position - 1) + 1;
  const to = text.indexOf('\n', position);
  return text.slice(from, to < 0 ? text.length : to);
}

/** How many lines into the text a position is. */
export function lineNumberAt(text: string, position: number): number {
  let count = 0;
  for (
    let at = text.indexOf('\n');
    at >= 0 && at < position;
    at = text.indexOf('\n', at + 1)
  ) {
    count += 1;
  }
  return count;
}
