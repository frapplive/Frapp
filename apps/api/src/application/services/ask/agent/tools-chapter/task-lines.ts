import { TaskStatus, type TaskView } from '#domain/entities/task.entity';
import { ascendingNullsLast } from '#domain/utils/nulls-last';
import { localDateIn } from '#domain/utils/zoned-time';
import {
  fitRows,
  longDateTime,
  longDay,
  quoted,
  type People,
} from './chapter-tool-kit';

/** How a task's due day and state are read, by both task tools (#4901). */

/** The day a task is due, as the asker sees it; null when it has none (#5761). */
export function dueDay(task: TaskView, timeZone: string): string | null {
  // `due_at` is an instant and `due_date` a calendar day, so the two are
  // never compared as strings: 8 PM Saturday in New York is already Sunday
  // in UTC.
  return task.due_at
    ? localDateIn(new Date(task.due_at), timeZone)
    : task.due_date;
}

/**
 * By the day, then by the time on that day, with a task that has no time
 * after the timed ones (it is due by the end of the day).
 */
export function dueFirst(timeZone: string) {
  return (a: TaskView, b: TaskView) =>
    // A task with no due date goes after every dated one (#5761).
    ascendingNullsLast(dueDay(a, timeZone), dueDay(b, timeZone)) ||
    (a.due_at && b.due_at
      ? Date.parse(a.due_at) - Date.parse(b.due_at)
      : a.due_at
        ? -1
        : b.due_at
          ? 1
          : 0);
}

/** "due Friday, November 20" or, for a task with none (#5761), "no due date". */
export function dueWords(task: TaskView, timeZone: string): string {
  if (task.due_at) return `due ${longDateTime(task.due_at, timeZone)}`;
  return task.due_date === null
    ? 'no due date'
    : `due ${longDay(task.due_date, timeZone)}`;
}

/** Marked done by its assignee and not yet confirmed by an officer. */
export function awaitsConfirm(task: TaskView): boolean {
  return task.stored_status === TaskStatus.COMPLETED && !task.confirmed_at;
}

export function isPastDue(task: TaskView): boolean {
  return task.status === TaskStatus.OVERDUE;
}

/** Latest finish first; a task with no finish time recorded goes last. */
export function latestFinishFirst(
  a: Pick<TaskView, 'confirmed_at'>,
  b: Pick<TaskView, 'confirmed_at'>,
): number {
  return (b.confirmed_at ?? '').localeCompare(a.confirmed_at ?? '');
}

/**
 * "Given to them by Avery Lin", or null for a task its owner gave themselves.
 * Both people are in the words: after "Assigned by", the one who gave a task
 * was read as the one who has it. `whose` is "you" in the asker's own list.
 */
export function assignedByPart(
  task: Pick<TaskView, 'created_by' | 'assignee_id'>,
  people: Pick<People, 'name'>,
  whose: 'you' | 'them',
): string | null {
  return task.created_by && task.created_by !== task.assignee_id
    ? `Given to ${whose} by ${people.name(task.created_by)}`
    : null;
}

/**
 * Beside a member's or the chapter's unfinished tasks: the list is what was
 * assigned, and a member who asks what they owe may have agreed to more.
 */
export const ASSIGNED_ONLY_NOTE =
  'These are assigned tasks only. What people agreed to in a meeting or a channel and nobody made a task is not here: search_records and search_messages hold it.';

/** The most of a task's description a list carries. */
const ABOUT_MAX = 1_000;
/** What it falls back to when long descriptions would push tasks out. */
const ABOUT_SHORT = 300;

/** `About: "…"`, the task's description up to `max`, or null for none. */
export function aboutPart(
  task: Pick<TaskView, 'description'>,
  max: number,
): string | null {
  const text = (task.description ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return `About: ${quoted(text, max)}${text.length > max ? ' (cut short; the Tasks page has the rest)' : ''}`;
}

/**
 * The task rows that fit, with as much of each description as leaves room
 * for every task: a list that names fewer tasks for the sake of longer
 * descriptions answers "what do I have to do" worse.
 */
export function fitTasks(
  rowsWith: (aboutMax: number) => string[],
  summary: readonly string[],
  limit: number,
): { rows: string[]; shown: string[] } {
  const rows = rowsWith(ABOUT_MAX);
  const shown = fitRows(summary, rows, limit);
  if (shown.length >= Math.min(rows.length, limit)) return { rows, shown };
  const shorter = rowsWith(ABOUT_SHORT);
  return { rows: shorter, shown: fitRows(summary, shorter, limit) };
}
