/**
 * Mentioning a task in chat (#6485, asked by Winston 2026-12-01;
 * `spec/behavior/chat/README.md` § Mentioning a task, an event or a document).
 *
 * The token, its boundaries and the picks a draft keeps are every record
 * kind's, in `./record-mention`. This file holds:
 *
 * - what is a task's alone: its reminders and its ranking in the `+` list;
 * - the task-only reads the legacy chat and the API's reminders use, since
 *   the legacy renderers draw only a task as a chip and only a task mention
 *   reminds anyone;
 * - the `+` query itself ({@link activeTaskMentionQuery}) and the draft a
 *   pick writes ({@link draftWithTaskPick}). Tasks had them first and the
 *   legacy composers call them by these names, but the new chat opens every
 *   kind's list and writes every kind's pick with them, so a change to
 *   either changes how events and documents are picked too.
 */

import {
  findRecordMentionSpans,
  hasRecordMention,
  mentionableProse,
  nameHoldsEveryWord,
  recordMentionToken,
  recordOfMentionHref,
  recordPickLabel,
  recordTokensAsLabels,
  RECORD_MENTION_HIDDEN_LABELS,
  withNewRecordPick,
  withRecordPicksApplied,
} from "./record-mention";

/**
 * At most this many task mentions in one message remind anyone; a chip still
 * draws for every token.
 */
export const TASK_MENTIONS_MAX = 10;

/** The most tasks one `GET /v1/tasks/mentions` names. */
export const TASK_MENTION_RESOLVE_MAX = 40;

/**
 * One counted reminder per task per sender per this many seconds: a further
 * mention inside it still draws the chip, but pings and counts nothing.
 */
export const TASK_REMINDER_WINDOW_SECONDS = 60 * 60;

/** What the legacy `+` list, which offers only tasks, says when none matches. */
export const TASK_MENTION_NO_MATCH = "No matching tasks";

/** What a reader who can't see the task reads in its place, and what previews say. */
export const TASK_MENTION_HIDDEN_LABEL = RECORD_MENTION_HIDDEN_LABELS.task;

/** The token that mentions a task. */
export function taskMentionToken(taskId: string): string {
  return recordMentionToken("task", taskId);
}

/** The task an address names, when the address is exactly a task mention. */
export function taskIdOfMentionHref(
  href: string,
  origins: readonly string[] = [],
): string | null {
  const target = recordOfMentionHref(href, origins);
  return target?.kind === "task" ? target.id : null;
}

/** Where one task token sits in a string. */
export interface TaskMentionSpan {
  start: number;
  end: number;
  /** The task's id, lower case. */
  taskId: string;
}

/** Every task token in `text`, in order. */
export function findTaskMentionSpans(
  text: string,
  origins: readonly string[] = [],
): TaskMentionSpan[] {
  return findRecordMentionSpans(text, origins)
    .filter((span) => span.kind === "task")
    .map((span) => ({ start: span.start, end: span.end, taskId: span.id }));
}

/**
 * The tasks a message body mentions, once each, in order, at most
 * {@link TASK_MENTIONS_MAX}: the tokens in its {@link mentionableProse}.
 */
export function extractTaskMentionIds(
  content: string,
  origins: readonly string[] = [],
): string[] {
  const prose = mentionableProse(content);
  const ids: string[] = [];
  for (const span of findTaskMentionSpans(prose, origins)) {
    if (!ids.includes(span.taskId)) ids.push(span.taskId);
    if (ids.length === TASK_MENTIONS_MAX) break;
  }
  return ids;
}

/**
 * Whether a body may hold a task mention in any shape a renderer chips (a bare
 * token, `<token>`, a token in emphasis): a cheap check before the walk.
 */
export function hasTaskMention(
  content: string,
  origins: readonly string[] = [],
): boolean {
  return hasRecordMention(content, ["task"], origins);
}

// ---------------------------------------------------------------------------
// The composer: `+` opens the task search
// ---------------------------------------------------------------------------

/** The `+`-query a caret sits in: where its `+` is, and what follows it. */
export interface ActiveTaskMentionQuery {
  /** Index of the `+`. */
  start: number;
  /** The text between the `+` and the caret. Empty right after typing `+`. */
  query: string;
  /** Index of the caret: a pick replaces `start` to `end`. */
  end: number;
}

/** Longest search a `+` keeps open; a longer run is prose, not a search. */
export const TASK_MENTION_QUERY_MAX = 40;

/**
 * A `+` at the start of the text or after whitespace, then nothing yet or a
 * run that opens on a letter, to the caret. Spaces may follow the first
 * letter, since titles have them ("+book the"). So `+1`, `+ 2`, `a+b`,
 * `C++` and `+$5` never open it, and a bare `+` does, as a bare `@` does.
 */
const ACTIVE_TASK_MENTION = /(?<=^|\s)\+((?:\p{L}[^\n+@]*)?)$/u;

/**
 * The `+` mention being typed at `caret`, or `null` when there is none.
 * `picked` holds the labels a plain-text draft already picked
 * ({@link TaskMentionPick}): a `+` that starts one is that pick, not a new
 * search, so typing on after a pick never reopens the list.
 */
export function activeTaskMentionQuery(
  text: string,
  caret: number,
  picked: readonly string[] = [],
): ActiveTaskMentionQuery | null {
  if (caret < 1 || caret > text.length) return null;
  const match = ACTIVE_TASK_MENTION.exec(text.slice(0, caret));
  if (!match) return null;
  if (picked.some((label) => text.startsWith(label, match.index))) return null;
  const query = match[1] ?? "";
  if (query.length > TASK_MENTION_QUERY_MAX) return null;
  return { start: match.index, query, end: caret };
}

/** A task the composer can offer. */
export interface TaskMentionCandidate {
  id: string;
  title: string;
  /** Done (completed or confirmed) tasks sort after open ones. */
  done: boolean;
  /** For ties among open tasks: soonest due first, undated last. */
  due_date: string | null;
}

/** How many tasks the `+` list shows. */
export const TASK_MENTION_SUGGESTIONS_MAX = 8;

/**
 * The tasks to offer for a query: titles holding every word typed (any case),
 * open ones first, then by due date, at most
 * {@link TASK_MENTION_SUGGESTIONS_MAX}. A title starting with the query ranks
 * above one that only contains it.
 */
export function taskMentionSuggestions<T extends TaskMentionCandidate>(
  tasks: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  const matching = tasks.filter((task) =>
    nameHoldsEveryWord(task.title, query),
  );
  const rank = (task: T): number =>
    (task.done ? 2 : 0) +
    (q && !task.title.toLowerCase().startsWith(q) ? 1 : 0);
  return [...matching]
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      if (a.due_date !== b.due_date) {
        if (a.due_date === null) return 1;
        if (b.due_date === null) return -1;
        return a.due_date < b.due_date ? -1 : 1;
      }
      return a.title.localeCompare(b.title);
    })
    .slice(0, TASK_MENTION_SUGGESTIONS_MAX);
}

/**
 * A task pick as the legacy phone composer keeps it beside its plain-text
 * draft. The new chat keeps every kind's picks as `RecordMentionPick`.
 */
export interface TaskMentionPick {
  task_id: string;
  /** What the draft shows: `+` and the title. */
  label: string;
}

/** The label a pick writes into a plain-text draft. */
export function taskPickLabel(title: string): string {
  return recordPickLabel(title, "task");
}

/** A draft with the query at `active` replaced by the pick's label and a space. */
export function draftWithTaskPick(
  text: string,
  active: ActiveTaskMentionQuery,
  pick: { label: string },
): { text: string; caret: number } {
  const before = text.slice(0, active.start);
  const after = text.slice(active.end);
  const inserted = `${pick.label} `;
  const joined = `${before}${inserted}${after.replace(/^ /, "")}`;
  return { text: joined, caret: before.length + inserted.length };
}

/** `withRecordPicksApplied` for the legacy phone composer's task picks. */
export function withTaskPicksApplied(
  text: string,
  picks: readonly TaskMentionPick[],
): string {
  return withRecordPicksApplied(
    text,
    picks.map((pick) => ({
      kind: "task" as const,
      id: pick.task_id,
      label: pick.label,
    })),
  );
}

/** `withNewRecordPick` for the legacy phone composer's task picks. */
export function withNewTaskPick(
  picks: readonly TaskMentionPick[],
  text: string,
  pick: TaskMentionPick,
): TaskMentionPick[] {
  return withNewRecordPick(picks, text, pick);
}

/**
 * `recordTokensAsLabels` for the legacy phone composer: only task tokens
 * become labels there, since only a task draws as a chip in the legacy chat.
 */
export function taskTokensAsLabels(
  content: string,
  labelFor: (taskId: string) => string,
): { text: string; picks: TaskMentionPick[] } {
  const shown = recordTokensAsLabels(content, (target) => labelFor(target.id), [
    "task",
  ]);
  return {
    text: shown.text,
    picks: shown.picks.map((pick) => ({ task_id: pick.id, label: pick.label })),
  };
}

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

/** "Reminded 3 times", or null at 0, where nothing shows. */
export function remindedTimesLabel(
  count: number | null | undefined,
): string | null {
  if (!count || count < 1) return null;
  return count === 1 ? "Reminded 1 time" : `Reminded ${count} times`;
}

/** The reminder push's title: "{Sender} reminded you". */
export function taskReminderTitle(senderName: string | null): string {
  return `${senderName?.trim() || "Someone"} reminded you`;
}
