import { FIND_TIME_ANSWERS, type FindTimeAnswer } from "./field-limits";

/**
 * How a Find a time card ends (#9181), decided once for the card both apps
 * draw and for the server that acts on it (`FindTimeEndingService`), so the
 * card never names one time while the event is made at another.
 */

/**
 * What happens once answers are in, picked by whoever posts the card
 * (`payload.on_end`): the event is made at the time that won, or they are
 * asked. A card without one was posted before the choice existed: nothing is
 * made for it and nobody is asked, as it was then.
 */
export const FIND_TIME_ENDINGS = ["make", "ask"] as const;
export type FindTimeEnding = (typeof FIND_TIME_ENDINGS)[number];

/** `value` as an ending, or `null` for anything else. */
export function readFindTimeEnding(value: unknown): FindTimeEnding | null {
  return FIND_TIME_ENDINGS.find((ending) => ending === value) ?? null;
}

const ANSWERS: ReadonlySet<unknown> = new Set(FIND_TIME_ANSWERS);

/** Who gave each answer for one time, in the order they first answered. */
export interface FindTimeOptionTally {
  yes: string[];
  maybe: string[];
  no: string[];
}

/** One member's stored answers (`chat_message_actions.payload`). */
export interface FindTimeAnswerRow {
  user_id: string;
  payload?: unknown;
  created_at?: string | null;
}

/**
 * One member's answers by time. Times the card doesn't list and answers it
 * doesn't know are dropped, as the server drops them on the way in.
 */
export function readFindTimeAnswers(
  payload: unknown,
  optionIds: readonly string[],
): Record<string, FindTimeAnswer> {
  const raw = (payload as { answers?: unknown } | null | undefined)?.answers;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const answers: Record<string, FindTimeAnswer> = {};
  for (const [optionId, answer] of Object.entries(raw)) {
    if (optionIds.includes(optionId) && ANSWERS.has(answer)) {
      answers[optionId] = answer as FindTimeAnswer;
    }
  }
  return answers;
}

/**
 * Everyone's answers by time, and who has answered at least one. Someone who
 * took every answer back hasn't answered.
 */
export function tallyFindTimeAnswers(
  optionIds: readonly string[],
  rows: readonly FindTimeAnswerRow[],
): { byOption: Record<string, FindTimeOptionTally>; answered: string[] } {
  const byOption: Record<string, FindTimeOptionTally> = {};
  for (const id of optionIds) byOption[id] = { yes: [], maybe: [], no: [] };
  const answered: string[] = [];
  const inOrder = [...rows].sort((a, b) =>
    (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  for (const row of inOrder) {
    const answers = Object.entries(readFindTimeAnswers(row.payload, optionIds));
    if (answers.length === 0) continue;
    answered.push(row.user_id);
    for (const [optionId, answer] of answers) {
      byOption[optionId]![answer].push(row.user_id);
    }
  }
  return { byOption, answered };
}

/** A proposed time, as the result reads it. */
interface FindTimeChoice {
  id: string;
  starts_at: string;
}

/**
 * What the answers say. `won` is the only one an event is made from by
 * itself; the rest need whoever posted the card:
 *
 * - `tied`: the most yeses, and the most if needed among those, are shared by
 *   times still ahead. The earliest doesn't win a tie: nobody said they would
 *   rather have it.
 * - `no_yes`: nobody said yes to any time.
 * - `passed`: the time that won has started, or a tie has only one time left.
 */
export type FindTimeVerdict = "won" | "tied" | "no_yes" | "passed";

export interface FindTimeResult<Option extends FindTimeChoice> {
  verdict: FindTimeVerdict;
  /**
   * The times an event can be made at: the one that won, or every one a pick
   * is between. Only times still ahead, so empty once they have all started.
   */
  best: Option[];
}

export function findTimeResult<Option extends FindTimeChoice>(
  options: readonly Option[],
  byOption: Readonly<Record<string, FindTimeOptionTally>>,
  now: number,
): FindTimeResult<Option> {
  const isAhead = (option: Option) => Date.parse(option.starts_at) > now;
  const top = topOf(options, byOption);
  const open = top.best.filter(isAhead);
  if (top.yes > 0 && open.length > 1) return { verdict: "tied", best: open };
  if (top.yes > 0 && open.length === 1 && top.best.length === 1) {
    return { verdict: "won", best: open };
  }
  return {
    verdict: top.yes > 0 ? "passed" : "no_yes",
    best: topOf(options.filter(isAhead), byOption).best,
  };
}

/** The most yeses any of `options` has, and every one no other beats. */
function topOf<Option extends FindTimeChoice>(
  options: readonly Option[],
  byOption: Readonly<Record<string, FindTimeOptionTally>>,
): { yes: number; best: Option[] } {
  let top = { yes: 0, maybe: 0 };
  let best: Option[] = [];
  for (const option of options) {
    const yes = byOption[option.id]?.yes.length ?? 0;
    const maybe = byOption[option.id]?.maybe.length ?? 0;
    if (yes > top.yes || (yes === top.yes && maybe > top.maybe)) {
      top = { yes, maybe };
      best = [option];
    } else if (yes === top.yes && maybe === top.maybe) {
      best.push(option);
    }
  }
  return { yes: top.yes, best };
}
