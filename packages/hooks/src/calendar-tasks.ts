"use client";

import { useMemo } from "react";
import { formatClockShort, localIsoDate, parseInstant } from "@repo/formatting";
import { taskNeedsSignOff } from "@repo/validation";
import {
  isTaskStatus,
  localTaskStatus,
  TASK_CONFIRMED_LABEL,
  TASK_DONE_LABEL,
  TASK_NEEDS_CHANGES_LABEL,
  TASK_STATUS_LABELS,
} from "./task-card";
import type { CalendarBirthday } from "./calendar-birthdays";
import { useTasks } from "./use-tasks";
import { useViewerUserId } from "./use-user";

/**
 * Tasks on the Events calendar (#4144): the viewer's own tasks on their due
 * day, and the tasks the viewer assigned to others, each with where it
 * stands. Web's and mobile's calendars both draw from this, and so can the
 * Activity page if it grows a calendar view, so the rules live once.
 *
 * Fed by `GET /v1/tasks`, which already returns exactly what the calendar
 * may show: a member gets only their own rows, and a `tasks:manage` holder
 * (the only role that can assign) gets the chapter's whole set, from which
 * the rows they created are theirs to follow. No new endpoint.
 *
 * A due date is a calendar date (`tasks.due_date` is a `date` column), so a
 * task sits on that day for every viewer, with no time zone shift. A task
 * with no due date (#5761, "No due date") has no day, so the calendar leaves
 * it out.
 *
 * A task due at a time (`tasks.due_at`, #4003) sits on that moment's local
 * day instead, as the Tasks page files it (`taskDueBucket`), and says its
 * time; the Week and Day hour grids draw it at that time (#5116).
 */

/**
 * Where a task stands, as the calendar marks it. `waiting` is the
 * assignee's half done ("Waiting on an officer"); `confirmed` is an officer
 * having signed it off.
 */
export type CalendarTaskState = "open" | "overdue" | "waiting" | "confirmed";

/**
 * The calendar's per-item layers: `calendarTasksByDay` files a task by whose
 * it is. Both Calendars read every layer and switch whole kinds
 * ({@link CalendarKind}, through {@link calendarKindOf}), not layers.
 */
export type CalendarLayer = "events" | "mine" | "assigned" | "birthdays";

export const ALL_CALENDAR_LAYERS: ReadonlySet<CalendarLayer> = new Set([
  "events",
  "mine",
  "assigned",
  "birthdays",
]);

/**
 * A kind of thing on the Calendar (#5560; the phone's too since #5948): each has one hue
 * (`CALENDAR_KIND_HUE` in `activity-agenda.ts`), drawn the same on its rows,
 * its navigator dots and its colour key swatch. My tasks and Assigned by me
 * are both Tasks.
 */
export type CalendarKind = "events" | "tasks" | "birthdays";

/** The colour key's order and words. */
export const CALENDAR_KINDS: ReadonlyArray<{
  value: CalendarKind;
  label: string;
}> = [
  { value: "events", label: "Events" },
  { value: "tasks", label: "Tasks" },
  { value: "birthdays", label: "Birthdays" },
];

const KNOWN_KINDS = new Set<CalendarKind>(
  CALENDAR_KINDS.map((kind) => kind.value),
);

/** The kind a non-event item is drawn as. */
export function calendarKindOf(item: CalendarItem): CalendarKind {
  return item.kind === "birthdays" ? "birthdays" : "tasks";
}

/**
 * The kinds the Calendar hides for a member who has never touched its key:
 * Tasks (Paul, 2026-11-24, decision 1 on #5943: "Calendar is the chapter's
 * events and birthdays, tasks off unless their key is turned on"; #5948).
 * Activity is where a member's own tasks live. Before #5948 every kind showed.
 */
export const DEFAULT_HIDDEN_CALENDAR_KINDS: ReadonlySet<CalendarKind> =
  new Set<CalendarKind>(["tasks"]);

/**
 * The kinds a member switched off, read back from storage as
 * `{ "hidden": [...] }`, so a kind added later starts on. Unknown names are
 * dropped; `null` when nothing readable is stored, which means
 * {@link DEFAULT_HIDDEN_CALENDAR_KINDS}.
 */
export function parseHiddenCalendarKinds(
  raw: string | null | undefined,
): Set<CalendarKind> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !Array.isArray((parsed as { hidden?: unknown }).hidden)
    ) {
      return null;
    }
    return new Set(
      (parsed as { hidden: unknown[] }).hidden.filter(
        (value): value is CalendarKind =>
          KNOWN_KINDS.has(value as CalendarKind),
      ),
    );
  } catch {
    return null;
  }
}

/** The stored form of the kinds switched off. */
export function serializeHiddenCalendarKinds(
  hidden: ReadonlySet<CalendarKind>,
): string {
  return JSON.stringify({
    hidden: CALENDAR_KINDS.map((kind) => kind.value).filter((kind) =>
      hidden.has(kind),
    ),
  });
}

export interface CalendarTaskAssignee {
  taskId: string;
  userId: string;
  /**
   * The group task this copy belongs to (#4295), or `null`. One Schedule
   * row merges by title and moment, not by group, so two groups (or a
   * group and a lone copy) can share a row (#8003).
   */
  groupId: string | null;
  state: CalendarTaskState;
  /** The shared task word for this assignee's copy ("To do", "Confirmed"). */
  label: string;
}

interface CalendarTaskBase {
  /** Unique across the calendar. */
  key: string;
  title: string;
  /**
   * The due day, `YYYY-MM-DD`, the same key the calendar files events by:
   * the local day of `dueAt` when the task has a time.
   */
  day: string;
  /** The due moment (`due_at`) for a task due at a time, else `null`. */
  dueAt: string | null;
  /** `dueAt` in minutes from the local day's midnight, for the hour grid. */
  dueMinute: number | null;
  /** `dueAt` as a due field writes it ("5 PM", "9:30 AM"). */
  timeLabel: string | null;
  state: CalendarTaskState;
}

/** A task assigned to the viewer. */
interface CalendarOwnTask extends CalendarTaskBase {
  kind: "mine";
  taskId: string;
  /** The shared task word for its status. */
  label: string;
  createdBy: string | null;
}

/**
 * Tasks the viewer assigned, one item per title and due day. An officer
 * hands the same task to a dozen members at once (each its own row), so a
 * day reads "Dues form, 4 of 12 done" rather than twelve identical lines.
 */
export interface CalendarAssignedTask extends CalendarTaskBase {
  kind: "assigned";
  assignees: CalendarTaskAssignee[];
  /** Assignees who have marked it done, confirmed or not. */
  doneCount: number;
  /** The short progress the row shows: the one assignee's word, or "4 of 12 done". */
  progress: string;
}

export type CalendarTask = CalendarOwnTask | CalendarAssignedTask;

/**
 * Anything on the calendar that isn't an event, filed by day: a task, or a
 * member's birthday (#4959). The day lists and the layer toggles take them
 * together, so every view that draws a task draws a birthday beside it.
 */
export type CalendarItem = CalendarTask | CalendarBirthday;

function str(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * A row's state from what the server renders. `status` is the display
 * status (the server synthesizes `OVERDUE`); a confirm leaves it at
 * `COMPLETED` and sets `points_awarded` / `confirmed_at`.
 */
function calendarTaskState(
  row: Record<string, unknown>,
  now: Date,
): {
  state: CalendarTaskState;
  label: string;
} | null {
  const served = str(row, "status");
  const stored = str(row, "stored_status");
  // Overdue by the member's own day (#5774): the server calls a task with
  // only a date overdue once that date ends in UTC, the evening here.
  const status =
    served === "OVERDUE"
      ? localTaskStatus(
          {
            status: "OVERDUE",
            stored_status: isTaskStatus(stored) ? stored : undefined,
            due_date: str(row, "due_date"),
            due_at: str(row, "due_at"),
          },
          now,
        )
      : served;
  if (status === "COMPLETED") {
    const confirmed =
      row.points_awarded === true || str(row, "confirmed_at") !== null;
    // No points and no proof: Done as marked, no sign-off (#4635).
    const kind = str(row, "proof_kind");
    const done =
      kind !== null &&
      !taskNeedsSignOff({
        point_reward:
          typeof row.point_reward === "number" ? row.point_reward : null,
        proof_kind: kind,
      });
    return confirmed
      ? {
          state: "confirmed",
          label: done ? TASK_DONE_LABEL : TASK_CONFIRMED_LABEL,
        }
      : { state: "waiting", label: TASK_STATUS_LABELS.COMPLETED };
  }
  if (status === "OVERDUE") {
    return { state: "overdue", label: TASK_STATUS_LABELS.OVERDUE };
  }
  if (status === "TODO" || status === "IN_PROGRESS") {
    // A sent-back task reads Needs changes here too (#4635).
    return {
      state: "open",
      label:
        status === "IN_PROGRESS" && str(row, "sent_back_at") !== null
          ? TASK_NEEDS_CHANGES_LABEL
          : TASK_STATUS_LABELS[status],
    };
  }
  return null;
}

const STATE_ORDER: Record<CalendarTaskState, number> = {
  overdue: 0,
  open: 1,
  waiting: 2,
  confirmed: 3,
};

/** A group's state: the one most in need of attention among its assignees. */
function groupState(assignees: CalendarTaskAssignee[]): CalendarTaskState {
  let worst: CalendarTaskState = "confirmed";
  for (const assignee of assignees) {
    if (STATE_ORDER[assignee.state] < STATE_ORDER[worst]) {
      worst = assignee.state;
    }
  }
  return worst;
}

type DueTimeFields = Pick<
  CalendarTaskBase,
  "dueAt" | "dueMinute" | "timeLabel"
>;

const NO_TIME: DueTimeFields = {
  dueAt: null,
  dueMinute: null,
  timeLabel: null,
};

/**
 * A task's due moment on this device's clock: its local day, its minute of
 * that day and its time as the Tasks rows write it (`formatClockShort`: "5 PM"
 * on a 12-hour clock, "17" on a 24-hour one, as the grid's hours read).
 * `null` for a task with no time, or one whose time can't be read, which
 * falls back to its due day.
 */
function dueTimeOf(
  dueAt: string | null,
): { day: string; fields: DueTimeFields } | null {
  const at = dueAt ? parseInstant(dueAt) : null;
  if (!at) return null;
  return {
    day: localIsoDate(at),
    fields: {
      // One spelling per moment, so two copies of a task due at the same
      // time group together however the API wrote the offset.
      dueAt: at.toISOString(),
      dueMinute: at.getHours() * 60 + at.getMinutes(),
      timeLabel: formatClockShort(at),
    },
  };
}

/**
 * The calendar's tasks from a `GET /v1/tasks` body. A row that can't be
 * drawn honestly (no id, title, due date or known status) is dropped. A task
 * an officer assigned to themselves is theirs, so it shows once, as theirs.
 */
export function selectCalendarTasks(
  body: unknown,
  viewerUserId: string | null,
  now: Date = new Date(),
): CalendarTask[] {
  if (!viewerUserId || !Array.isArray(body)) return [];
  const items: CalendarTask[] = [];
  const groups = new Map<string, CalendarAssignedTask>();

  for (const value of body) {
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    const id = str(row, "id");
    const title = str(row, "title");
    const due = str(row, "due_date");
    const assigneeId = str(row, "assignee_id");
    const createdBy = str(row, "created_by");
    const status = calendarTaskState(row, now);
    if (!id || !title || !due || !status || !assigneeId) continue;
    const time = dueTimeOf(str(row, "due_at"));
    const day = time?.day ?? due.slice(0, 10);

    if (assigneeId === viewerUserId) {
      items.push({
        kind: "mine",
        key: `task:${id}`,
        taskId: id,
        title,
        day,
        ...(time ? time.fields : NO_TIME),
        state: status.state,
        label: status.label,
        createdBy,
      });
      continue;
    }
    if (createdBy !== viewerUserId) continue;

    // The same task handed to many is one item per moment: the same title
    // and day at another time is another task.
    const groupKey = `${day}\u0000${time?.fields.dueAt ?? ""}\u0000${title.trim().toLowerCase()}`;
    let group = groups.get(groupKey);
    if (!group) {
      group = {
        kind: "assigned",
        key: `assigned:${day}:${id}`,
        title,
        day,
        ...(time ? time.fields : NO_TIME),
        state: "confirmed",
        assignees: [],
        doneCount: 0,
        progress: "",
      };
      groups.set(groupKey, group);
      items.push(group);
    }
    group.assignees.push({
      taskId: id,
      userId: assigneeId,
      groupId: str(row, "group_id"),
      state: status.state,
      label: status.label,
    });
  }

  for (const group of groups.values()) {
    group.assignees.sort(
      (first, second) => STATE_ORDER[first.state] - STATE_ORDER[second.state],
    );
    group.state = groupState(group.assignees);
    group.doneCount = group.assignees.filter(
      (assignee) =>
        assignee.state === "waiting" || assignee.state === "confirmed",
    ).length;
    group.progress =
      group.assignees.length === 1
        ? group.assignees[0]!.label
        : `${group.doneCount} of ${group.assignees.length} done`;
  }

  return items;
}

/**
 * A day's birthdays first, all-day as Google Calendar lists them, then the
 * viewer's own tasks, then what they assigned.
 */
const KIND_ORDER: Record<CalendarItem["kind"], number> = {
  birthdays: 0,
  mine: 1,
  assigned: 2,
};

function itemStateOrder(item: CalendarItem): number {
  return item.kind === "birthdays" ? 0 : STATE_ORDER[item.state];
}

/**
 * Birthdays first, then the tasks due at a time by their minute, then the
 * tasks due by the end of the day, as the Tasks views order a day
 * (`spec/behavior/tasks.md`, #4003).
 */
function timedOrder(item: CalendarItem): number {
  if (item.kind === "birthdays") return -1;
  return item.dueMinute ?? MINUTES_IN_DAY;
}

const MINUTES_IN_DAY = 24 * 60;

/** A task's minute of its day when it is due at a time, else `null`. */
export function calendarItemDueMinute(item: CalendarItem): number | null {
  return item.kind === "birthdays" ? null : item.dueMinute;
}

/**
 * The items shown, by day, in the order a day lists them: birthdays, then
 * the tasks due at a time, earliest first (#5116), then the tasks due by the
 * end of the day, the order the Tasks views give a day
 * (`spec/behavior/tasks.md`). Within each, the viewer's own before what they
 * assigned, each most in need of attention first (overdue, open, waiting,
 * confirmed), then by title.
 */
export function calendarTasksByDay(
  items: readonly CalendarItem[],
  layers: ReadonlySet<CalendarLayer>,
): Map<string, CalendarItem[]> {
  const map = new Map<string, CalendarItem[]>();
  for (const item of items) {
    if (!layers.has(item.kind)) continue;
    const bucket = map.get(item.day);
    if (bucket) bucket.push(item);
    else map.set(item.day, [item]);
  }
  for (const bucket of map.values()) {
    bucket.sort(
      (first, second) =>
        timedOrder(first) - timedOrder(second) ||
        KIND_ORDER[first.kind] - KIND_ORDER[second.kind] ||
        itemStateOrder(first) - itemStateOrder(second) ||
        first.title.localeCompare(second.title),
    );
  }
  return map;
}

/**
 * The words a task item says to a screen reader, and on web as its title:
 * "Dues form, your task, overdue" / "Dues form, assigned by you, 4 of 12 done",
 * with its time after the title when it has one ("Dues form, due 5 PM, …").
 */
export function calendarTaskAccessibleLabel(item: CalendarTask): string {
  const title = item.timeLabel
    ? `${item.title}, due ${item.timeLabel}`
    : item.title;
  return item.kind === "mine"
    ? `${title}, your task, ${item.label.toLowerCase()}`
    : `${title}, assigned by you, ${item.progress.toLowerCase()}`;
}

/**
 * The viewer's open tasks (to do, in progress or overdue, with a due date or
 * without) counted by the minutes they came from (`meeting_id`, #5562), from
 * a `GET /v1/tasks` body: Schedule's "Minutes posted · 2 tasks for you"
 * (3B12, #7290; `minutesScheduleLine`). Counted from the rows, not from the
 * calendar's tasks, because a task taken from minutes often has no due date
 * and so never reaches a day.
 */
export function openTasksByMeeting(
  body: unknown,
  viewerUserId: string | null,
): Map<string, number> {
  const counts = new Map<string, number>();
  if (!viewerUserId || !Array.isArray(body)) return counts;
  for (const value of body) {
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    const meetingId = str(row, "meeting_id");
    if (!meetingId || str(row, "assignee_id") !== viewerUserId) continue;
    const state = calendarTaskState(row, new Date())?.state;
    if (state !== "open" && state !== "overdue") continue;
    counts.set(meetingId, (counts.get(meetingId) ?? 0) + 1);
  }
  return counts;
}

/** The calendar's tasks for the signed-in member, from the shared tasks query. */
export function useCalendarTasks(): { items: CalendarTask[] } {
  const tasksQuery = useTasks();
  const viewerUserId = useViewerUserId();
  // A task with only a date turns overdue when the day changes here.
  const day = localIsoDate(new Date());
  return useMemo(
    () => ({ items: selectCalendarTasks(tasksQuery.data, viewerUserId) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasksQuery.data, viewerUserId, day],
  );
}

/**
 * What a Schedule task row's menu acts on (#8003): the one task, or the
 * group every copy on the row belongs to. A row that merged copies from
 * more than one group, or lone copies, by title and moment has no one thing
 * to act on, so it has no menu; each copy's is on its page.
 */
export function calendarTaskMenuTarget(
  task: CalendarTask,
): { taskId: string; group: boolean } | null {
  if (task.kind === "mine") return { taskId: task.taskId, group: false };
  const [first] = task.assignees;
  if (!first) return null;
  if (task.assignees.length === 1) {
    return { taskId: first.taskId, group: false };
  }
  return first.groupId !== null &&
    task.assignees.every((one) => one.groupId === first.groupId)
    ? { taskId: first.taskId, group: true }
    : null;
}
