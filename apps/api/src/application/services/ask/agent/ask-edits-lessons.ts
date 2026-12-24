import type { AiSuggestionChange } from '#domain/entities/ai-suggestion.entity';
import type { LanguageModelSource } from '#domain/adapters/language-model.interface';
import type { AiSuggestionChangeWords } from '../../ai-suggestion-change-log.service';

/**
 * What Ask reads, beside the question, about how this chapter changed the
 * cards it prepared before (Paul, 2026-12-01: "Also learn per chapter,
 * live"; `spec/behavior/ai.md` § Stored AI text). Two halves:
 *
 * - **The chapter's, counts only**: per kind of card, how many were
 *   confirmed, dismissed (and why) or left to expire, and which parts
 *   members changed. No names, ids or words, so it is the same for every
 *   member who may prepare cards.
 * - **The asker's own, in their words**: their recent questions and what
 *   they changed on the cards made for them, opened from the record. Never
 *   anyone else's words.
 *
 * It is data beside the question, never system text, so nothing in it is
 * an instruction (`frapp-internal/security/ai-injection-controls.mdx` C1).
 */

export const ASK_EDITS_SOURCE_ID = 'edits';
export const ASK_EDITS_SOURCE_TITLE = 'How members changed your recent cards';

/** How far back the record is read. */
export const ASK_EDITS_WINDOW_DAYS = 30;
/** At most this many rows are read. */
export const ASK_EDITS_ROWS_MAX = 80;
/** At most this many of the asker's own cards are given in their words. */
const OWN_CARDS_MAX = 4;
/** A word field is cut to this many characters. */
const WORDS_MAX = 160;

/** The card tool Ask offers, by the kind of suggestion its card is. */
const KIND_OF_TOOL: Readonly<Record<string, string>> = {
  create_event: 'new_event',
  create_task: 'task',
  give_points: 'points',
  add_agenda_items: 'agenda_items',
  edit_event: 'event_change',
};

/**
 * The kinds of card whose record a member is shown: only those they may be
 * offered now, so a member who can't give points never reads how the
 * chapter's points cards went.
 */
export function askEditsKindsFor(toolNames: readonly string[]): Set<string> {
  return new Set(
    toolNames.flatMap((name) =>
      KIND_OF_TOOL[name] ? [KIND_OF_TOOL[name]] : [],
    ),
  );
}

const KIND_LABEL: Readonly<Record<string, string>> = {
  new_event: 'Event cards',
  task: 'Task cards',
  points: 'Points cards',
  agenda_items: 'Agenda cards',
  event_change: 'Event change cards',
};

/**
 * A field as members would name it; fields that name one thing share it.
 * Every field a kind's change log compares needs one, or its changes are
 * left out of the counts (the spec checks it against each kind's list).
 */
export const FIELD_LABEL: Readonly<Record<string, string>> = {
  name: 'the name',
  title: 'the title',
  description: 'the description',
  location: 'the place',
  start_time: 'the start time',
  end_time: 'the length',
  length_minutes: 'the length',
  point_value: 'the points',
  point_reward: 'the points',
  amount: 'the points',
  event_type_id: 'the event type',
  is_mandatory: 'whether it is required',
  recurrence_rule: 'whether it repeats',
  timing: 'whether it has a time',
  start_date: 'the day',
  end_date: 'the last day',
  is_tentative: 'whether it is tentative',
  calendar_only: 'whether members attend',
  required_role_ids: 'who is invited',
  optional_role_ids: 'who is invited',
  excluded_role_ids: 'who is invited',
  required_user_ids: 'who is invited',
  optional_user_ids: 'who is invited',
  excluded_user_ids: 'who is invited',
  others_invited: 'who is invited',
  no_base_role: 'who is invited',
  assignee_ids: 'who it is for',
  audience: 'who it is for',
  audience_role_id: 'who it is for',
  audience_group_id: 'who it is for',
  audience_tier_id: 'who it is for',
  target_user_ids: 'who gets them',
  target_count: 'who gets them',
  event_id: 'the event',
  due_date: 'the due day',
  due_at: 'the due day',
  subtasks: 'the steps',
  subtask_count: 'the steps',
  proof_kind: 'the proof asked for',
  followed_by: 'who it is from',
  reason: 'the reason',
  item_count: 'the items',
  all_meetings: 'whether it is every meeting',
};

const REASON_LABEL: Readonly<Record<string, string>> = {
  not_a_task: 'not wanted',
  already_done: 'already done',
  already_doing: 'already done',
  wrong_details: 'wrong details',
  other: 'something else',
};

interface FieldChangeLike {
  verdict?: unknown;
  proposed?: unknown;
  saved?: unknown;
  delta_minutes?: unknown;
  guessed?: unknown;
}

/** Lists that invite people: more saved than proposed widens. */
const INVITING = [
  'required_role_ids',
  'optional_role_ids',
  'required_user_ids',
  'optional_user_ids',
];
/** Lists that leave people out: more saved than proposed narrows. */
const EXCLUDING = ['excluded_role_ids', 'excluded_user_ids'];

function sizeOf(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/**
 * Which way a confirmed card's invite moved: the direction a member can act
 * on, with no id read. Whether everyone else is asked decides it when that
 * changed, since it is the whole rest of the chapter (asking one role
 * instead of everyone narrows); otherwise the lists' sizes do.
 */
function inviteDirection(
  changes: ReadonlyMap<string, FieldChangeLike>,
): 'narrowed' | 'widened' | null {
  const others = changes.get('others_invited');
  if (others && others.verdict !== 'kept' && others.proposed !== others.saved) {
    return others.saved === true ? 'widened' : 'narrowed';
  }
  let way = 0;
  for (const [name, change] of changes) {
    if (change.verdict === 'kept') continue;
    const grew = Math.sign(sizeOf(change.saved) - sizeOf(change.proposed));
    if (INVITING.includes(name)) way += grew;
    else if (EXCLUDING.includes(name)) way -= grew;
  }
  return way < 0 ? 'narrowed' : way > 0 ? 'widened' : null;
}

/** Per label, what a confirmed card's change to it says beyond "changed". */
function changeNotes(row: AiSuggestionChange): Map<string, string> {
  const changes = changesOf(row);
  const out = new Map<string, string>();
  const invite = inviteDirection(changes);
  if (invite) out.set('who is invited', `${invite} it`);
  const guessReplaced = [...changes.entries()].some(
    ([name, change]) =>
      change.guessed === true &&
      change.verdict !== 'kept' &&
      FIELD_LABEL[name] === 'who it is for',
  );
  if (guessReplaced) out.set('who it is for', 'replaced the guessed person');
  return out;
}

function changesOf(row: AiSuggestionChange): Map<string, FieldChangeLike> {
  const out = new Map<string, FieldChangeLike>();
  const fields = row.fields;
  for (const [name, change] of Object.entries(fields ?? {})) {
    if (change && typeof change === 'object') {
      out.set(name, change);
    }
  }
  return out;
}

/** The parts a confirmed card had changed, by label, each once. */
function changedLabels(row: AiSuggestionChange): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const [name, change] of changesOf(row)) {
    if (change.verdict === 'kept' || typeof change.verdict !== 'string') {
      continue;
    }
    const label = FIELD_LABEL[name];
    if (!label) continue;
    const shifts = out.get(label) ?? [];
    if (
      typeof change.delta_minutes === 'number' &&
      change.delta_minutes !== 0
    ) {
      shifts.push(Math.abs(change.delta_minutes));
    }
    out.set(label, shifts);
  }
  return out;
}

function shiftWords(minutes: number): string {
  if (minutes >= 2 * 24 * 60) return `${Math.round(minutes / (24 * 60))} days`;
  if (minutes >= 24 * 60) return 'a day';
  if (minutes >= 120) return `${Math.round(minutes / 60)} hours`;
  if (minutes >= 60) return 'an hour';
  return `${Math.round(minutes)} minutes`;
}

/** One line for one kind of card: how they ended, and what was changed. */
function kindLine(kind: string, rows: readonly AiSuggestionChange[]): string {
  const accepted = rows.filter((row) => row.decision === 'accepted');
  const dismissed = rows.filter((row) => row.decision === 'dismissed');
  const expired = rows.filter((row) => row.decision === 'expired');
  const ends = [
    accepted.length > 0 ? `${accepted.length} confirmed` : null,
    dismissed.length > 0 ? `${dismissed.length} dismissed` : null,
    expired.length > 0 ? `${expired.length} left to expire` : null,
  ].filter(Boolean);

  interface Seen {
    n: number;
    shifts: number[];
    notes: Map<string, number>;
  }
  const counts = new Map<string, Seen>();
  for (const row of accepted) {
    const notes = changeNotes(row);
    for (const [label, shifts] of changedLabels(row)) {
      const seen: Seen = counts.get(label) ?? {
        n: 0,
        shifts: [],
        notes: new Map<string, number>(),
      };
      seen.n += 1;
      seen.shifts.push(...shifts);
      const note = notes.get(label);
      if (note) seen.notes.set(note, (seen.notes.get(note) ?? 0) + 1);
      counts.set(label, seen);
    }
  }
  const changed = [...counts.entries()]
    .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
    .map(([label, { n, shifts, notes }]) => {
      const mean =
        shifts.length > 0
          ? `, by ${shiftWords(shifts.reduce((a, b) => a + b, 0) / shifts.length)} on average`
          : '';
      const how =
        notes.size > 0
          ? ` (${[...notes.entries()].map(([note, k]) => `${note} on ${k}`).join(', ')})`
          : '';
      return `${label} on ${n} of ${accepted.length}${how}${mean}`;
    });

  const reasons = new Map<string, number>();
  for (const row of dismissed) {
    const label = row.reason ? REASON_LABEL[row.reason] : undefined;
    if (label) reasons.set(label, (reasons.get(label) ?? 0) + 1);
  }
  const why = [...reasons.entries()].map(([label, n]) => `${label} (${n})`);

  return [
    `- ${KIND_LABEL[kind] ?? 'Other cards'}: ${ends.join(', ')}.`,
    changed.length > 0
      ? ` Members changed ${changed.join('; ')}.`
      : accepted.length > 0
        ? ' Members confirmed them as prepared.'
        : '',
    why.length > 0 ? ` Dismissed as ${why.join(', ')}.` : '',
  ].join('');
}

/** Words on one line, quoted, cut. */
function inLine(text: string | null | undefined): string | null {
  if (typeof text !== 'string') return null;
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return null;
  const cut =
    flat.length > WORDS_MAX
      ? `${flat.slice(0, WORDS_MAX - 1).trimEnd()}…`
      : flat;
  return `"${cut.replace(/"/g, "'")}"`;
}

/** One of the asker's own cards, in their words, or null with nothing to say. */
function ownLine(
  row: AiSuggestionChange,
  words: AiSuggestionChangeWords,
): string | null {
  const kind = (KIND_LABEL[row.kind] ?? 'card')
    .replace(/ cards$/, '')
    .toLowerCase();
  const asked = inLine(words.request);
  const parts: string[] = [];
  if (row.decision === 'dismissed') {
    const proposed = inLine(words.proposed.title ?? words.proposed.name);
    const why = row.reason ? REASON_LABEL[row.reason] : undefined;
    parts.push(
      `You dismissed the ${kind} card${proposed ? ` ${proposed}` : ''}${why ? ` as ${why}` : ''}.`,
    );
  } else if (
    row.decision === 'accepted' &&
    Object.keys(words.saved).length === 0
  ) {
    // An accept that named a task the chapter already had keeps none of
    // that task's words: someone else may have written them.
    parts.push(`You said the chapter already had this as a task.`);
  } else if (row.decision === 'accepted') {
    for (const [name, proposed] of Object.entries(words.proposed)) {
      const saved = words.saved[name];
      if (saved === undefined || saved === proposed) continue;
      const label = FIELD_LABEL[name] ?? name.replace(/_/g, ' ');
      const from = inLine(proposed);
      const to = inLine(saved);
      if (from && to) parts.push(`You changed ${label} from ${from} to ${to}.`);
      else if (to) parts.push(`You added ${label}: ${to}.`);
      else if (from) parts.push(`You took out ${label} ${from}.`);
    }
    const others = [...changedLabels(row).keys()].filter(
      (label) => !parts.some((part) => part.includes(label)),
    );
    if (others.length > 0) parts.push(`You also changed ${others.join(', ')}.`);
    if (parts.length === 0) return null;
  } else {
    return null;
  }
  return `- ${asked ? `You asked ${asked}. ` : ''}${parts.join(' ')}`;
}

/**
 * The block, or null when the record holds nothing for this chapter's Ask
 * cards. `opened` gives a row's words, already opened, only for rows the
 * asker decided on a card made for them.
 */
export function askEditsSource(
  rows: readonly AiSuggestionChange[],
  opened: ReadonlyMap<string, AiSuggestionChangeWords>,
): LanguageModelSource | null {
  const byKind = new Map<string, AiSuggestionChange[]>();
  for (const row of rows) {
    if (!KIND_LABEL[row.kind]) continue;
    byKind.set(row.kind, [...(byKind.get(row.kind) ?? []), row]);
  }
  if (byKind.size === 0) return null;
  const lines = [
    `Cards you prepared in this chapter in the last ${ASK_EDITS_WINDOW_DAYS} days, and how they ended (counts only):`,
    ...[...byKind.entries()].map(([kind, list]) => kindLine(kind, list)),
  ];
  const own = rows
    .flatMap((row) => {
      const words = opened.get(row.suggestion_id);
      const line = words ? ownLine(row, words) : null;
      return line ? [line] : [];
    })
    .slice(0, OWN_CARDS_MAX);
  if (own.length > 0) {
    lines.push(
      'Cards prepared for the member asking now, and what they changed, newest first:',
      ...own,
    );
  }
  return {
    id: ASK_EDITS_SOURCE_ID,
    title: ASK_EDITS_SOURCE_TITLE,
    text: lines.join('\n'),
  };
}
