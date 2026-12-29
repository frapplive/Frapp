import {
  MEETING_TEXT_MAX_LENGTH,
  type MeetingDraftOutput,
} from '@repo/validation';
import type { MinutesDraftRequest } from './minutes-draft';
import { interleavedBullets } from './minutes-text';

/**
 * Drafting a long meeting in parts (Paul, 2026-11-16: a 4-hour recording
 * came back as a five-sentence summary and a handful of the decisions).
 *
 * One pass over hours of transcript picks out the headline items and drops
 * the rest. Above `DRAFT_PART_CHARS`, the notes are cut into parts of about
 * twenty-five minutes of talk, and each part is drafted on its own (in
 * parallel). The review pass (`minutes-draft-review.ts`), which every draft
 * gets, then reads every part's candidates together and writes the minutes for the whole meeting;
 * `mergeParts` is what stands if that pass can't run.
 *
 * Every part is a stretch of the same notes, so a part's quotes
 * are checked against the whole notes exactly as a one-pass draft's are.
 *
 * Only a draft from one source is split. Several note-takers and a
 * recording don't line up by position, and a part of one beside the wrong
 * part of another would read as a disagreement that isn't one.
 */

/**
 * About twenty-five minutes of spoken transcript. Smaller parts are read
 * more closely: one pass over an hour of talk keeps the headline items and
 * drops the rest.
 */
const DRAFT_PART_CHARS = 24_000;

/** Where in the meeting a part sits, told to the model. */
export interface MinutesDraftPart {
  index: number;
  count: number;
}

/**
 * The notes cut into parts no longer than `max`, in order, each a run of the
 * notes' own text. A cut falls at a line break where one is near the limit,
 * else at the end of a sentence, else between words. A transcript is often
 * one line the whole meeting long (Paul's 4-hour recording was a single
 * 130,000-character line, so cutting only at line breaks never cut it).
 * Every part is a stretch of the source, so a quote from a part is a quote
 * of the source.
 */
export function splitIntoParts(text: string, max = DRAFT_PART_CHARS): string[] {
  const parts: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + max);
    if (end < text.length) end = cutBefore(text, start, end);
    const part = text.slice(start, end).trim();
    if (part.length > 0) parts.push(part);
    start = end;
  }
  return parts;
}

/** Where to cut a part that would run past `limit`: the last good break in its second half. */
function cutBefore(text: string, start: number, limit: number): number {
  const floor = start + Math.floor((limit - start) / 2);
  const window = text.slice(floor, limit);
  const newline = window.lastIndexOf('\n');
  if (newline >= 0) return floor + newline + 1;
  let sentence = -1;
  for (const match of window.matchAll(/[.?!]["'\u201d\u2019)]?\s/g)) {
    sentence = (match.index ?? 0) + match[0].length;
  }
  if (sentence >= 0) return floor + sentence;
  const space = window.lastIndexOf(' ');
  return space >= 0 ? floor + space + 1 : limit;
}

/**
 * The requests to draft a long meeting part by part, or null when one pass
 * reads it all (short notes, or several sources).
 */
export function partRequests(
  request: MinutesDraftRequest,
  max = DRAFT_PART_CHARS,
): (MinutesDraftRequest & { part: MinutesDraftPart })[] | null {
  if (request.sources && request.sources.length > 1) return null;
  const only = request.sources?.[0];
  const notes = only ? only.text : (request.notes ?? '');
  if (notes.length <= max) return null;
  const pieces = splitIntoParts(notes, max);
  if (pieces.length < 2) return null;
  return pieces.map((text, index) => {
    const part = { index: index + 1, count: pieces.length };
    return only
      ? { ...request, sources: [{ ...only, text }], notes: undefined, part }
      : { ...request, notes: text, part };
  });
}

/** A drafted item with the id the later passes name it by, and the part it is from. */
type Candidate<T> = T & { id: string; part: number };
export type DecisionCandidate = Candidate<
  MeetingDraftOutput['decisions'][number]
>;
export type TaskCandidate = Candidate<
  MeetingDraftOutput['action_items'][number]
>;

/** Every decision the first pass found, numbered D1, D2… in meeting order. */
export function decisionCandidates(
  parts: readonly MeetingDraftOutput[],
): DecisionCandidate[] {
  return numbered(
    'D',
    parts.map((part) => part.decisions),
  );
}

/** Every action item the first pass found, numbered A1, A2… in meeting order. */
export function taskCandidates(
  parts: readonly MeetingDraftOutput[],
): TaskCandidate[] {
  return numbered(
    'A',
    parts.map((part) => part.action_items),
  );
}

function numbered<T>(
  letter: string,
  perPart: readonly (readonly T[])[],
): Candidate<T>[] {
  return perPart
    .flatMap((items, index) => items.map((item) => ({ item, part: index + 1 })))
    .map(({ item, part }, at) => ({ ...item, id: `${letter}${at + 1}`, part }));
}

/** The candidates a pass named, in the order it named them, each once. */
export function namedCandidates<T extends { id: string }>(
  ids: readonly string[],
  candidates: readonly T[],
): T[] {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const found = ids.flatMap((id) => {
    const candidate = byId.get(id.toUpperCase().replace(/[^A-Z0-9]/g, ''));
    return candidate ? [candidate] : [];
  });
  return [...new Set(found)];
}

/** Identical items drafted twice are one. */
function distinct<T extends { text: string; quote: string }>(
  items: readonly T[],
): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.quote}\u0000${item.text}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function lines(texts: readonly string[]): string {
  return texts
    .map((text) => text.trim())
    .filter((text) => text.length > 0)
    .join('\n');
}

/**
 * Every part's notes as one outline: topic blocks keep their blank line
 * between parts, and a meeting whose notes pass the section's limit ends at
 * a whole line, never mid-point (the verifier's own cut is a plain slice).
 * These are the notes a draft keeps when the notes pass wrote none.
 */
function notesOfParts(parts: readonly MeetingDraftOutput[]): string {
  const joined = parts
    .map((part) => part.discussion_log.trim())
    .filter((text) => text.length > 0)
    .join('\n\n');
  if (joined.length <= MEETING_TEXT_MAX_LENGTH) return joined;
  const cut = joined.lastIndexOf('\n', MEETING_TEXT_MAX_LENGTH);
  return (cut > 0 ? joined.slice(0, cut) : joined).trimEnd();
}

/**
 * The parts' drafts as one draft, in meeting order, for when the review
 * pass can't run: the parts' summaries joined, every item kept once.
 */
export function mergeParts(
  parts: readonly MeetingDraftOutput[],
): MeetingDraftOutput {
  return {
    summary: parts
      .map((part) => part.summary.trim())
      .filter((text) => text.length > 0)
      .join(' '),
    announcements: lines(parts.map((part) => part.announcements)),
    decisions: distinct(parts.flatMap((part) => part.decisions)),
    action_items: distinct(parts.flatMap((part) => part.action_items)),
    tabled: distinct(parts.flatMap((part) => part.tabled ?? [])),
    dates: distinct(parts.flatMap((part) => part.dates ?? [])),
    officer_reports: lines(parts.map((part) => part.officer_reports)),
    old_business: lines(parts.map((part) => part.old_business)),
    new_business: lines(parts.map((part) => part.new_business)),
    discussion_log: notesOfParts(parts),
    // A bullet from each part in turn, so the verifier's first few cover the
    // whole meeting. The review pass, when it runs, writes one for all of it.
    tldr: interleavedBullets(parts.map((part) => part.tldr ?? '')),
    conflicts: parts.flatMap((part) => part.conflicts ?? []),
  };
}
