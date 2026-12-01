/**
 * Who Frapp suggests for a task the minutes left half-said, so an officer
 * confirms rather than types (Paul, 2026-11-18: "suggested person assigned ...
 * based on those minutes and just have one less thing to be entering in").
 * The guess shows as a suggestion beside its field on the one card the
 * officer is looking at, and nothing is a task until the officer creates it,
 * so a guess is never saved without someone seeing it (`meetings.md`
 * § Suggested tasks). The suggested due day lives with the other due-day
 * helpers in `@repo/formatting` (`suggestTaskDue`).
 */

import { TASK_TITLE_MAX_LENGTH } from "./field-limits";

/**
 * A line of the minutes as a task's title: whole when it fits, else cut at a
 * word with an ellipsis, the whole line then going in the description. The
 * API cuts a suggested task's title from its action item this way, and the
 * review at Post a Coming up date's (#5672), so the two never disagree.
 */
export function taskTitleFrom(text: string): string {
  if (text.length <= TASK_TITLE_MAX_LENGTH) return text;
  const cut = text.slice(0, TASK_TITLE_MAX_LENGTH - 1);
  const atWord = cut.replace(/\s+\S*$/u, "");
  return `${(atWord.length > TASK_TITLE_MAX_LENGTH / 2 ? atWord : cut).trimEnd()}…`;
}

/**
 * What a suggested task's card shows under its title: the task's
 * description, the context the minutes gave it (Paul, 2026-12-01: tasks
 * "short, clear, actionable" with the context in the description), less the
 * cut line the card already quotes. Null when there is nothing more to say.
 */
export function suggestionContext(
  description: string | null | undefined,
  quote: string | null | undefined,
): string | null {
  let text = description?.trim() ?? "";
  const line = quote?.trim();
  if (line && text.startsWith(line)) text = text.slice(line.length).trim();
  return text && text !== line ? text : null;
}

export interface GuessableMember {
  user_id?: string | null;
  display_name?: string | null;
}

interface Word {
  text: string;
  /** Lowercased, with a trailing possessive ('s) taken off. */
  key: string;
  /** Its token ended in a possessive: "Ryan Ellis's parents". */
  possessive: boolean;
  /** First word of a sentence, where a capital says nothing about a name. */
  opensSentence: boolean;
  /** Which sentence of the line it is in, from 0. */
  sentence: number;
  /** Its token ended in a colon: "Jake: book the bus". */
  colon: boolean;
  /** Its token opened a parenthesis: "(Jake)". */
  opensParen: boolean;
  /** Its token closed a parenthesis. */
  closesParen: boolean;
  /** A dash stood alone before it: "Book the bus - Jake". */
  afterDash: boolean;
}

function words(text: string): Word[] {
  const out: Word[] = [];
  let opensSentence = true;
  let sentence = 0;
  let afterDash = false;
  for (const token of text.normalize("NFKC").split(/\s+/)) {
    if (!token) continue;
    const text =
      token === "&"
        ? "&"
        : token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'’-]+$/gu, "");
    if (text) {
      out.push({
        text,
        key: text.toLowerCase().replace(/['’]s$/u, ""),
        possessive: /['’]s$/iu.test(text),
        opensSentence,
        sentence,
        colon: /:$/.test(token),
        opensParen: token.startsWith("("),
        closesParen: /\)[.,;:!?]*$/.test(token),
        afterDash,
      });
    }
    afterDash = /^[-–—]+$/u.test(token);
    if (text || /[.!?:;]$/.test(token)) {
      opensSentence = /[.!?:;]$/.test(token);
      if (opensSentence) sentence += 1;
    }
  }
  return out;
}

/**
 * Words that follow the doer's name when an action item opens with it
 * ("Jake to call", "Sam will book"), and never follow an opening verb
 * ("Mark the date", "Chase down the sponsor", "Grant access").
 */
const AFTER_A_NAME = new Set([
  "to",
  "will",
  "should",
  "needs",
  "need",
  "can",
  "volunteered",
  "offered",
  "agreed",
  "said",
]);

/**
 * "Is" and "has" follow a doer only when more of the doing follows ("Sam is
 * booking", "Jake has to call", "Sam has agreed"); "Ryan is behind on
 * service" and "Ryan has not paid" are about Ryan.
 */
const HELPERS = new Set(["is", "has"]);
const AFTER_A_HELPER = new Set([
  "to",
  "going",
  "volunteered",
  "offered",
  "agreed",
]);

/** "Jake and Sam to sweep", "Jake or Sam": a second doer, so the officer picks. */
const AND = new Set(["and", "&", "or"]);

/** Labels a doer's name follows: "Owner: Jake". */
const LABELS = new Set([
  "owner",
  "owners",
  "who",
  "lead",
  "assignee",
  "assigned",
]);

/** A member's name as its words, for matching. */
interface NamedMember {
  id: string;
  name: string[];
}

/**
 * The members the name starting at `at` could be: one member's full name as
 * far as it matches, else a first name alone (with how many words it took).
 */
function nameAt(
  said: Word[],
  at: number,
  named: NamedMember[],
): { ids: Set<string>; length: number } | null {
  const word = said[at]!;
  if (!/^\p{Lu}/u.test(word.text)) return null;
  const full = named.filter(
    (member) =>
      member.name.length > 1 &&
      member.name.every((key, i) => said[at + i]?.key === key),
  );
  if (full.length > 0) {
    const length = Math.max(...full.map((member) => member.name.length));
    return {
      ids: new Set(
        full
          .filter((member) => member.name.length === length)
          .map((member) => member.id),
      ),
      length,
    };
  }
  if (word.key.length < 2) return null;
  const ids = new Set(
    named
      .filter((member) => member.name[0] === word.key)
      .map((member) => member.id),
  );
  return ids.size > 0 ? { ids, length: 1 } : null;
}

function namedMembers(members: readonly GuessableMember[]): NamedMember[] {
  return members
    .filter((member) => member.user_id && member.display_name?.trim())
    .map((member) => ({
      id: member.user_id!,
      name: words(member.display_name!).map((word) => word.key),
    }))
    .filter((member) => member.name.length > 0);
}

/** The one id every place found agrees on, or null. */
function oneOf(found: Set<string>[]): string | null {
  const all = new Set(found.flatMap((ids) => [...ids]));
  if (all.size !== 1 || all.has("")) return null;
  return [...all][0]!;
}

/** A capitalized word that is not part of the name: another surname. */
function isOtherSurname(next: Word | undefined): boolean {
  return next !== undefined && !AND.has(next.key) && /^\p{Lu}/u.test(next.text);
}

/**
 * The member an action item names as the one who does it, when exactly one
 * member fits (`spec/behavior/meetings.md` § Suggested tasks).
 *
 * Only the doer counts, never someone the item is about or sent to (Paul,
 * 2026-12-01: "Send both items to Mark Holloway" went to the chapter's one
 * Mark, Mark Reyes; "Ask Ryan Ellis whether…" would have gone to Ryan).
 * An action item is written as an instruction, so a name inside it is
 * nearly always who it is sent to or about. A name counts only where a doer
 * stands:
 *
 * - **opening a sentence,** followed by a doer's word ("Jake to call the
 *   caterer", "Reserve the hall. Mark to confirm.", "Sam is booking") or a
 *   colon ("Jake: book the bus"), or, in the line's first sentence, as a
 *   full name followed by any verb ("Marcus Hale hands in dues");
 * - **alone in parentheses** ("Book the bus (Jake)");
 * - **after a label or a closing dash** ("Owner: Jake", "Book the bus - Jake").
 *
 * The name is a member's full name, or a first name only one member has. A
 * first name followed by another surname is someone else ("Mark Holloway" is
 * never Mark Reyes), a possessive is who the item is about ("Ryan Ellis's
 * parents"), and a verb that opens the line is a verb ("Mark the formal on
 * the calendar"). Two doers ("Jake and Sam", "Jake or Sam"), two members who
 * answer to the name, or two different names are the officer's pick, never a
 * guess.
 */
export function suggestTaskOwner(
  text: string,
  members: readonly GuessableMember[],
): string | null {
  const said = words(text);
  const named = namedMembers(members);

  // Each place a doer stands, read as the members it could be.
  const doers: Set<string>[] = [];
  said.forEach((word, at) => {
    const before = said[at - 1];
    const labelled =
      before !== undefined && before.colon && LABELS.has(before.key);
    if (
      !word.opensSentence &&
      !word.opensParen &&
      !word.afterDash &&
      !labelled
    ) {
      return;
    }
    const found = nameAt(said, at, named);
    if (!found) return;
    const { ids, length } = found;
    const last = said[at + length - 1]!;
    const next = said[at + length];
    const after = said[at + length + 1];

    let asDoer: boolean;
    if (word.opensParen) asDoer = last.closesParen;
    else if (last.possessive) asDoer = false;
    else if (labelled || word.afterDash) asDoer = !isOtherSurname(next);
    else
      asDoer =
        last.colon ||
        (next !== undefined &&
          (AFTER_A_NAME.has(next.key) ||
            (HELPERS.has(next.key) &&
              after !== undefined &&
              (AFTER_A_HELPER.has(after.key) || /ing$/u.test(after.key))) ||
            // A full name opening the line is its subject whatever verb
            // follows ("Marcus Hale hands in dues"); a first name alone
            // could be a verb ("Mark the date"), and a later sentence is
            // usually about the person ("Ryan Ellis owes $50").
            (length > 1 &&
              word.sentence === 0 &&
              !AND.has(next.key) &&
              /^\p{Ll}/u.test(next.text))));

    if (asDoer) {
      doers.push(ids);
    } else if (!word.opensParen && next && AND.has(next.key)) {
      // "Jake and Sam to sweep": more than one doer.
      doers.push(new Set(["", ...ids]));
    }
  });

  return oneOf(doers);
}

/**
 * The member a Coming up date's words name, when exactly one member fits
 * ("Budget presentation by Marcus Hale", "Dues to Sam"). A date is a label,
 * not an instruction, so a name anywhere in it counts, unlike an action item
 * (`suggestTaskOwner`). A first name followed by another surname is still
 * someone else, and a sentence's opening word counts only when a name's
 * usual next word follows it, so "Mark the formal on the calendar" names
 * nobody.
 */
export function suggestDateOwner(
  text: string,
  members: readonly GuessableMember[],
): string | null {
  const said = words(text);
  const named = namedMembers(members);
  const found: Set<string>[] = [];
  said.forEach((word, at) => {
    const hit = nameAt(said, at, named);
    if (!hit) return;
    const next = said[at + hit.length];
    if (hit.length === 1 && isOtherSurname(next)) return;
    if (
      word.opensSentence &&
      hit.length === 1 &&
      next !== undefined &&
      !AFTER_A_NAME.has(next.key) &&
      !HELPERS.has(next.key) &&
      !AND.has(next.key)
    ) {
      return;
    }
    found.push(hit.ids);
  });
  return oneOf(found);
}
