import {
  taskFormDraftOf,
  taskFormSave,
  withTaskFormDue,
  type TaskFormSave,
} from "@repo/chat-core/task-form";
import {
  addIsoDays,
  formatWeekdayDay,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import {
  taskFormStoredOfRow,
  type TaskRowModel,
  type TaskScreenControls,
} from "./task-page";

/**
 * A task row's menu (#8003; Paul, 2026-12-15: "we need right click options
 * for tasks in the calendar"): what right click opens on web and a long
 * press opens on the phone, on every task row in Calendar's Tasks view.
 * The rows are the task page's own controls (`taskScreenControls`), so the
 * menu and the page can't disagree, and each row does what the page does.
 * Only what the viewer may do is listed (R4Menus).
 *
 * At most three groups, a line between each (R4Menus): what you do with a
 * task (Mark done, Confirm, Start, More time, Nudge); then the rest,
 * changing it (Due date, Reassign, Edit) before the rare rows (Give it
 * back, Duplicate, Copy link); then the deletes, red and last. On someone
 * else's open task, Nudge leads for an officer or whoever gave it (#8003),
 * and Mark done for them waits in the rare rows: an officer's main action
 * on a member's task is not marking it done for them, and that one can't
 * be taken back (only Send back, which tells the member).
 */
export type TaskActionKey =
  | "markDone"
  | "markDoneForThem"
  | "confirm"
  | "start"
  | "askForMoreTime"
  | "nudge"
  | "dueDate"
  | "reassign"
  | "edit"
  | "release"
  | "duplicate"
  | "copyLink"
  | "sendInChat"
  | "delete"
  | "deleteForEveryone";

export const TASK_MENU_WORDS = {
  dueDate: "Due date",
  today: "Today",
  tomorrow: "Tomorrow",
  nextWeek: "Next week",
  pickDate: "Pick a date",
  reassign: "Reassign",
  /** Said once a quick due date lands. */
  dueMoved: "Due date changed",
} as const;

/**
 * The rows, in groups. `group` is a Calendar row that stands for every copy
 * of a task given to many (an officer's "50 people · 31 done"), whose
 * controls are its first copy's: only what acts on the whole group shows
 * there (Duplicate, Copy link, Delete for everyone); each copy's own rows
 * are on the task's page.
 */
export function taskRowMenuGroups(
  controls: TaskScreenControls,
  { group = false }: { group?: boolean } = {},
): TaskActionKey[][] {
  const one = !group;
  const act: TaskActionKey[] = [];
  if (one && controls.markDoneHere) act.push("markDone");
  if (one && controls.confirmInMenu) act.push("confirm");
  if (one && controls.start) act.push("start");
  if (one && controls.askForMoreTime) act.push("askForMoreTime");
  if (one && controls.nudge) act.push("nudge");
  const change: TaskActionKey[] = [];
  if (one && controls.edit) change.push("dueDate");
  if (one && controls.reassign) change.push("reassign");
  if (one && controls.edit) change.push("edit");
  const rare: TaskActionKey[] = [];
  if (one && controls.markDoneForThem) rare.push("markDoneForThem");
  if (one && controls.release) rare.push("release");
  if (controls.duplicate) rare.push("duplicate");
  rare.push("copyLink");
  // One task's card: a group row stands for many copies.
  if (one) rare.push("sendInChat");
  const red: TaskActionKey[] = [];
  if (one && controls.delete) red.push("delete");
  if (controls.deleteForEveryone) red.push("deleteForEveryone");
  const groups =
    act.length > 0 ? [act, [...change, ...rare], red] : [change, rare, red];
  return groups.filter((keys) => keys.length > 0);
}

/** Groups as one menu's entries, with a line between each group. */
export function menuWithLines<K, E>(
  groups: readonly (readonly K[])[],
  entryFor: (key: K) => E,
): (E | "separator")[] {
  const entries: (E | "separator")[] = [];
  for (const keys of groups) {
    if (entries.length > 0) entries.push("separator");
    entries.push(...keys.map(entryFor));
  }
  return entries;
}

/**
 * Entries with a row put last before their first line, or last when they
 * have none: "Ask Frapp Intelligence" on a page's ⋯. Null adds nothing.
 */
export function beforeTheLine<E>(
  entries: readonly (E | "separator")[],
  row: E | null,
): (E | "separator")[] {
  if (row === null) return [...entries];
  const line = entries.indexOf("separator");
  return line < 0
    ? [...entries, row]
    : [...entries.slice(0, line), row, ...entries.slice(line)];
}

/** One of Due date's quick days. */
export interface TaskQuickDue {
  key: "today" | "tomorrow" | "nextWeek";
  label: string;
  /** `YYYY-MM-DD`, the viewer's own day. */
  day: string;
  /** The day written out, under the label ("Monday, December 22"). */
  detail: string;
}

/**
 * Due date's quick days, as Todoist's: Today, Tomorrow, and Next week,
 * which is next Monday (Todoist's, Things' and Linear's "next week").
 */
export function taskQuickDues(now: Date): TaskQuickDue[] {
  const today = localIsoDate(now);
  // The next Monday: from a Sunday that is tomorrow, from a Monday a week on.
  const toMonday = (8 - now.getDay()) % 7 || 7;
  const days: Omit<TaskQuickDue, "detail">[] = [
    { key: "today", label: TASK_MENU_WORDS.today, day: today },
    {
      key: "tomorrow",
      label: TASK_MENU_WORDS.tomorrow,
      day: addIsoDays(today, 1),
    },
    {
      key: "nextWeek",
      label: TASK_MENU_WORDS.nextWeek,
      day: addIsoDays(today, toMonday),
    },
  ];
  return days.map((item) => ({
    ...item,
    detail: formatWeekdayDay(parseBareDateLocalNoon(item.day), now) ?? item.day,
  }));
}

/**
 * The edit a quick due day sends: the task form's own save
 * (`taskFormSave`), so a quick day keeps the task's time and refuses a time
 * already past, exactly as Edit does.
 */
export function taskQuickDueSave(
  task: TaskRowModel,
  day: string,
  now: Date,
): TaskFormSave {
  const stored = taskFormStoredOfRow(task);
  return taskFormSave(
    stored,
    withTaskFormDue(taskFormDraftOf(stored), day),
    { status: task.displayStatus ?? "TODO", series: task.series },
    now,
  );
}
