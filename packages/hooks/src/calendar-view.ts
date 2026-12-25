"use client";

import { useCallback, useMemo } from "react";
import type { PictureName } from "@repo/theme/pictures";
import {
  addIsoDays,
  addIsoMonths,
  eventRunsIntoToday,
  eventsByDay,
  formatContinuingRowTime,
  formatDay,
  formatDayHeading,
  formatEventRowTime,
  formatPoints,
  formatTimeOfDay,
  formatWeekdayDay,
  localIsoDate,
  monthGrid,
  parseBareDateLocalNoon,
  parseInstant,
} from "@repo/formatting";
import {
  DEFAULT_POINT_WORDS,
  EVENT_ALL_DAY_LABEL,
  attendanceFieldsOf,
  eventIsDated,
  eventPagePhase,
  eventTimingFieldsOf,
  eventTypeColorKeyOrNull,
  minutesScheduleLine,
  type EventAttendanceFields,
  type EventTimingFields,
  type EventTypeColorKey,
  type PointWords,
  type StatusSymbolName,
} from "@repo/validation";
import {
  calendarBirthdayLabel,
  useCalendarBirthdays,
  type CalendarBirthday,
} from "./calendar-birthdays";
import {
  openTasksByMeeting,
  useCalendarTasks,
  type CalendarTask,
} from "./calendar-tasks";
import { useMeetingsOn } from "./chapter-gates";
import {
  COUNCIL_VISIT_WORDS,
  visitAsksMe,
  type CouncilVisit,
} from "./council-visits";
import { eventPicture } from "./event-picture";
import { onFirstTry } from "./first-try";
import { useKeptShell, useWhileOut } from "./kept-shell";
import { useKeptView } from "./kept-view";
import {
  useRequiredEvents,
  type RequiredEvent,
} from "./use-activity-required-events";
import { useAttendanceOfViewer } from "./use-event-excuses";
import { useCouncilVisits } from "./use-council-visits";
import { useEventTypes } from "./use-event-types";
import { useEvents } from "./use-events";
import { useMeetings, type MeetingSummary } from "./use-meetings";
import { useTasks } from "./use-tasks";
import { useViewerUserId } from "./use-user";
import { usePointWords } from "./use-point-words";

/**
 * The new Calendar's Schedule and Month (#7002, #7003; boards R2Schedule,
 * R2Month, R2Phones, R15Required): what each day lists, worked out once for
 * web and the phone, so both apps put the same rows on the same day in the
 * same order and say the same words.
 *
 * - **Mine and Whole chapter.** `GET /v1/events` already returns only what
 *   the viewer may see, and takes no filter, so the scope is worked out
 *   here. Mine is the events that ask the viewer to come, required or
 *   optional (`useAttendanceOfViewer`), and their own tasks. Whole chapter
 *   adds every other event they can see and the tasks they handed out
 *   (`selectCalendarTasks`' `assigned` groups).
 * - **Required** is the semester's required events from their own read
 *   (`useRequiredEvents`, the same rule as the standing's count): what is
 *   coming, then "Earlier this semester" with how each went. No count is
 *   drawn anywhere (R15Required). Tasks and birthdays leave while it is on.
 * - **Colour** is the event's type's `color_key`; an event with no type, or
 *   a type this build doesn't know, draws no colour.
 * - **Event types, Tasks and Birthdays** can each be hidden from the filter
 *   (R2Phones' "Shown on Calendar": the list of types is the legend and the
 *   filter).
 *
 * The picks hold for the app's life on this device ({@link useCalendarPicks}),
 * not across a restart, and open on Mine.
 */

/** The Calendar's views. Tasks is built in 3A5 (#7004). */
export type CalendarViewKey = "schedule" | "month" | "tasks";

/** Whose things the Calendar shows. */
export type CalendarScope = "mine" | "chapter";

export const CALENDAR_WORDS = {
  title: "Calendar",
  /**
   * What an outlined event row says to a screen reader only: the outline is
   * the sign on screen (Paul, 2026-12-14: "indicators over words").
   */
  rowNow: { live: "on now", soon: "starting soon" },
  /** On the ticket coming up, and on one that is on now. */
  until: (time: string) => `Until ${time}`,
  nowUntil: (time: string) => `Now, until ${time}`,
  views: "Calendar views",
  schedule: "Schedule",
  month: "Month",
  tasks: "Tasks",
  scope: "Whose",
  mine: "Mine",
  chapter: "Whole chapter",
  required: "Required",
  requiredOnly: "Required only",
  /** The phone's Required chip's X (R15Required: "The chip clears it"). */
  clearRequired: "Clear Required",
  /** The phone's filter sheet (R2Phones, R15Required). */
  shown: "Shown on Calendar",
  /** The web filter's link: "8 event types shown", "5 of 8 event types shown". */
  typesShown: (shown: number, total: number) =>
    shown === total
      ? `${total} event ${total === 1 ? "type" : "types"} shown`
      : `${shown} of ${total} event types shown`,
  showTasks: "Tasks",
  showBirthdays: "Birthdays",
  event: "event",
  task: "task",
  overdue: (count: number) =>
    `${count} overdue ${count === 1 ? "task" : "tasks"}`,
  /** Under the overdue row: when the oldest was due. */
  oldestDue: (day: string) => `The oldest was due ${day}`,
  onlyDue: (day: string) => `It was due ${day}`,
  dueToday: (time: string | null) =>
    time ? `Due today at ${time}` : "Due today",
  dueTomorrow: "Due tomorrow",
  due: (day: string) => `Due ${day}`,
  birthday: calendarBirthdayLabel,
  earlier: "Earlier this semester",
  nothingToday: "Nothing on today.",
  /** Filters are on, and hid everything. */
  nothingFits: "Nothing fits these filters.",
  clearFilters: "Clear filters",
  loading: "Loading the calendar",
  cantLoad: "The calendar couldn't load.",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  today: "Today",
  tasksDue: (count: number) => `${count} ${count === 1 ? "task" : "tasks"} due`,
  more: (count: number) => `+${count}`,
  filter: "Calendar filters",
  /** How the semester's required events went, by `RequiredEventDto.status`. */
  marks: {
    PRESENT: "Attended",
    LATE: "Late",
    EXCUSED: "Excused",
    ABSENT: "Missed",
  },
} as const;

/** What a Schedule or Month reads of one event. */
export interface CalendarEvent extends EventTimingFields {
  id: string;
  name: string;
  location: string | null;
  start_time: string;
  end_time: string;
  point_value: number | null;
  event_type_id: string | null;
  attendance: EventAttendanceFields;
  /** Its series, so its menu's Delete asks which events (#7897). */
  parent_event_id?: string | null;
  recurrence_rule?: string | null;
  /** When check-in opens, so the row can say it is on as the page does. */
  check_in_opens_minutes?: number | null;
  /**
   * Its council's, for an event the chapter was asked to (#8909): it opens
   * the council's event, and has no type and no menu. `mine` is whether it
   * asks the viewer to come, `needed` how many the chapter sends.
   */
  council?: { name: string; mine: boolean; needed: number };
  /** Who made it: its menu gives them Edit and Delete too (`eventGrantsFor`). */
  created_by?: string | null;
}

function text(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * One event off a loosely typed row (a `GET /v1/events` row, or a required
 * event's `event`), or `null` when it can't be drawn honestly: no id, name
 * or times.
 */
export function readCalendarEvent(value: unknown): CalendarEvent | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = text(row, "id");
  const name = text(row, "name");
  const start = text(row, "start_time");
  const end = text(row, "end_time");
  if (!id || !name || !start || !end || !parseInstant(start)) return null;
  return {
    id,
    name,
    location: text(row, "location"),
    start_time: start,
    end_time: end,
    point_value: typeof row.point_value === "number" ? row.point_value : null,
    event_type_id: text(row, "event_type_id"),
    attendance: attendanceFieldsOf(row),
    parent_event_id: text(row, "parent_event_id"),
    recurrence_rule: text(row, "recurrence_rule"),
    created_by: text(row, "created_by"),
    check_in_opens_minutes:
      typeof row.check_in_opens_minutes === "number"
        ? row.check_in_opens_minutes
        : null,
    ...eventTimingFieldsOf(row),
  };
}

/** The readable events of a list, soonest first. */
export function readCalendarEvents(data: unknown): CalendarEvent[] {
  if (!Array.isArray(data)) return [];
  return data
    .map(readCalendarEvent)
    .filter((event): event is CalendarEvent => event !== null)
    .sort(byStart);
}

function byStart(first: CalendarEvent, second: CalendarEvent): number {
  return (
    (parseInstant(first.start_time)?.getTime() ?? 0) -
    (parseInstant(second.start_time)?.getTime() ?? 0)
  );
}

/** The council's events on the days they fall, beside the chapter's own. */
function withCouncilVisits(
  events: CalendarEvent[],
  visits: readonly CouncilVisit[] | undefined,
): CalendarEvent[] {
  if (!visits || visits.length === 0) return events;
  const asked = visits.map((visit): CalendarEvent => ({
    id: visit.id,
    name: visit.name,
    location: visit.location,
    start_time: visit.starts_at,
    end_time: visit.ends_at,
    point_value: null,
    event_type_id: null,
    attendance: attendanceFieldsOf({ others_invited: false }),
    council: {
      name: visit.council.name,
      mine: visitAsksMe(visit),
      needed: visit.needed,
    },
    ...eventTimingFieldsOf({}),
  }));
  return [...events, ...asked].sort(byStart);
}

/** One of the chapter's event types, as the filter and the colours read it. */
export interface CalendarType {
  id: string;
  name: string;
  color: EventTypeColorKey | null;
}

export function readCalendarTypes(data: unknown): CalendarType[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((value: unknown) => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    const id = text(row, "id");
    const name = text(row, "name");
    if (!id || !name) return [];
    return [{ id, name, color: eventTypeColorKeyOrNull(row.color_key) }];
  });
}

/** What the viewer picked: whose, Required, and what is hidden. */
export interface CalendarPicks {
  scope: CalendarScope;
  required: boolean;
  /** Event type ids switched off. */
  hiddenTypes: ReadonlySet<string>;
  showTasks: boolean;
  showBirthdays: boolean;
}

export const DEFAULT_CALENDAR_PICKS: CalendarPicks = {
  scope: "mine",
  required: false,
  hiddenTypes: new Set(),
  showTasks: true,
  showBirthdays: true,
};

/** How many filters are on, for the phone's filter button. */
export function calendarFilterCount(picks: CalendarPicks): number {
  return (
    (picks.required ? 1 : 0) +
    (picks.hiddenTypes.size > 0 ? 1 : 0) +
    (picks.showTasks ? 0 : 1) +
    (picks.showBirthdays ? 0 : 1)
  );
}

/** The way back when the filters hid everything, or nothing with none on. */
export function clearCalendarFilters({
  picks,
  setPicks,
}: Pick<CalendarData, "picks" | "setPicks">): (() => void) | undefined {
  if (calendarFilterCount(picks) === 0) return undefined;
  return () => setPicks({ ...DEFAULT_CALENDAR_PICKS, scope: picks.scope });
}

/**
 * The Calendar's picks, kept while a member leaves the Calendar and comes
 * back, on web and the phone alike (`kept-view.ts`). A restart opens on Mine
 * with everything shown.
 */
function useCalendarPicks(): [
  CalendarPicks,
  (change: Partial<CalendarPicks>) => void,
] {
  const [picks, setPicks] = useKeptView(
    "calendar:picks",
    DEFAULT_CALENDAR_PICKS,
  );
  const change = useCallback(
    (next: Partial<CalendarPicks>) =>
      setPicks((current) => ({ ...current, ...next })),
    [setPicks],
  );
  return [picks, change];
}

/** A required event's mark, as its row's status symbol says it. */
export interface RequiredMark {
  status: StatusSymbolName;
  word: string;
}

const MARK_STATUS: Record<
  NonNullable<RequiredEvent["status"]>,
  StatusSymbolName
> = {
  PRESENT: "done",
  LATE: "late",
  EXCUSED: "excused",
  ABSENT: "absent",
};

/** How a required event went, or `null` while it isn't held against them. */
export function requiredMark(
  status: RequiredEvent["status"],
): RequiredMark | null {
  if (!status) return null;
  return { status: MARK_STATUS[status], word: CALENDAR_WORDS.marks[status] };
}

export type ScheduleRow =
  | {
      kind: "event";
      key: string;
      event: CalendarEvent;
      /** The time column: "7:00 PM", "All day". */
      time: string;
      /** "7:00 – 9:00 PM · Library · 5 points". */
      meta: string;
      /** The same without the hour its ticket's stub already says. */
      place: string | undefined;
      /** The thing drawn on its ticket. */
      picture: PictureName;
      /** Its end has passed. */
      over: boolean;
      /** The next to start, or on now: a bigger ticket, saying how long. */
      next: boolean;
      until: string | undefined;
      color: EventTypeColorKey | null;
      /** Required of the viewer: its row says so, outside Required. */
      required: boolean;
      /** Under Required's "Earlier this semester": how it went. */
      mark: RequiredMark | null;
      /**
       * On now (the event page's own `live`), or starting within the hour:
       * the row is outlined, no words added (Paul, 2026-12-14).
       */
      now: ScheduleNow;
    }
  | {
      kind: "task";
      key: string;
      task: CalendarTask;
      meta: string;
      /**
       * How its circle reads: `late` once it is overdue (red), `today` for
       * one due today and not yet late (brighter than the days ahead, so
       * today's tasks stand out), `ahead` otherwise.
       */
      due: ScheduleTaskDue;
    }
  | { kind: "birthday"; key: string; birthday: CalendarBirthday };

/** How a Schedule task's circle reads: see the task row's `due`. */
export type ScheduleTaskDue = "late" | "today" | "ahead";

/** An event row's outline: on now, starting soon, or neither. */
export type ScheduleNow = "live" | "soon" | null;

/** How soon "starting soon" is: within the hour. */
const SCHEDULE_SOON_MS = 60 * 60_000;

/**
 * Whether an event is on now, by the event page's own rule
 * (`eventPagePhase`: its check-in window, or its days for a dated one), or
 * starts within {@link SCHEDULE_SOON_MS}.
 */
export function scheduleNow(event: CalendarEvent, now: Date): ScheduleNow {
  const at = now.getTime();
  const phase = eventPagePhase(
    event.start_time,
    event.end_time,
    event.check_in_opens_minutes ?? null,
    at,
    event,
  );
  if (phase === "live") return "live";
  if (phase !== "upcoming" || eventIsDated(event)) return null;
  const start = parseInstant(event.start_time)?.getTime();
  if (start === undefined) return null;
  if (start <= at) {
    // Started, with no check-in to open (on the calendar only): on now
    // until it ends.
    const end = parseInstant(event.end_time)?.getTime();
    return end !== undefined && at < end ? "live" : null;
  }
  return start - at <= SCHEDULE_SOON_MS ? "soon" : null;
}

export interface ScheduleDay {
  /** `YYYY-MM-DD`. */
  day: string;
  /** "Today", "Tomorrow", "Saturday", "December 14". */
  heading: string;
  /** "Thursday, December 3", or "December 5" under a weekday heading. */
  date: string;
  rows: ScheduleRow[];
}

/** The overdue row under Today (R2Schedule): one row, never a list. */
export interface ScheduleOverdue {
  count: number;
  line: string;
}

export interface CalendarSchedule {
  overdue: ScheduleOverdue | null;
  /** Today first (always, even empty), then each later day with something. */
  days: ScheduleDay[];
  /** Under Required only: the semester's closed required events, newest first. */
  earlier: ScheduleDay[];
}

export interface CalendarScheduleInput {
  events: readonly CalendarEvent[];
  tasks: readonly CalendarTask[];
  birthdays: readonly CalendarBirthday[];
  types: readonly CalendarType[];
  picks: CalendarPicks;
  /** Whether an event asks the viewer to come at all. */
  invited: (event: EventAttendanceFields) => boolean;
  /** Whether it is required of them. */
  required: (event: EventAttendanceFields) => boolean;
  /** With Required on: the semester's required events and how each went. */
  requiredEvents?: readonly RequiredEvent[];
  /**
   * A meeting with posted minutes: its row's line, by event id, in place of
   * its time and place (R7Phones, {@link scheduleMinutesLines}).
   */
  minutesLines?: ReadonlyMap<string, string>;
  /** The chapter's word for points, on an event's line (#7551). */
  words?: PointWords;
  now: Date;
}

/**
 * Each event whose minutes are posted, with the line its Schedule row says
 * (3B12, #7290; board R7Phones): "Minutes posted · 2 tasks for you", the
 * count being the viewer's open tasks from those minutes
 * (`openTasksByMeeting`), left out at none. A draft says nothing yet.
 */
export function scheduleMinutesLines(
  meetings:
    readonly Pick<MeetingSummary, "id" | "event_id" | "status">[] | undefined,
  openTasks: ReadonlyMap<string, number>,
): Map<string, string> {
  const lines = new Map<string, string>();
  for (const meeting of meetings ?? []) {
    if (meeting.status !== "posted" || !meeting.event_id) continue;
    lines.set(
      meeting.event_id,
      minutesScheduleLine(openTasks.get(meeting.id) ?? 0),
    );
  }
  return lines;
}

/** How far ahead Schedule lists: twelve weeks, about the rest of a term. */
const SCHEDULE_DAYS_AHEAD = 84;

function dayHeading(day: string, now: Date): { heading: string; date: string } {
  const at = parseBareDateLocalNoon(day) ?? now;
  const heading = formatDayHeading(at, now) ?? day;
  const relative =
    heading === "Today" || heading === "Tomorrow" || heading === "Yesterday";
  // Under "Today" the whole date; any other day reads its weekday over its
  // date, near or far ("Thursday / December 17"), as R2Schedule draws them.
  if (relative) return { heading, date: formatWeekdayDay(at, now) ?? "" };
  return {
    heading: at.toLocaleDateString(undefined, { weekday: "long" }),
    date: formatDay(at, now) ?? "",
  };
}

function eventMeta(
  event: CalendarEvent,
  now: Date,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  return [
    formatEventRowTime(event, now),
    event.location,
    event.council?.name,
    event.council?.needed
      ? COUNCIL_VISIT_WORDS.fromUs(event.council.needed)
      : null,
    event.point_value ? formatPoints(event.point_value, words) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The time column: a timed event's start, else "All day" or "Time TBD". */
function eventTime(event: CalendarEvent, now: Date): string {
  if (!eventIsDated(event)) {
    const start = parseInstant(event.start_time);
    if (start) return formatTimeOfDay(start);
  }
  return formatEventRowTime(event, now)?.split(" · ")[0] ?? EVENT_ALL_DAY_LABEL;
}

function taskMeta(task: CalendarTask, now: Date): string {
  const today = localIsoDate(now);
  const due =
    task.day === today
      ? CALENDAR_WORDS.dueToday(task.timeLabel)
      : task.day === addIsoDays(today, 1)
        ? CALENDAR_WORDS.dueTomorrow
        : CALENDAR_WORDS.due(
            formatWeekdayDay(parseBareDateLocalNoon(task.day), now) ?? task.day,
          );
  return task.kind === "assigned" ? `${due} · ${task.progress}` : due;
}

/** What a ticket says under the title, its stub having said the hour. */
function eventPlace(
  event: CalendarEvent,
  now: Date,
  words?: PointWords,
): string | undefined {
  const [when = "", ...rest] = eventMeta(event, now, words).split(" · ");
  // The hours themselves, where there is nothing else to say.
  if (rest.length === 0 && eventIsDated(event)) return undefined;
  // A ticket is narrow: "10 points" stays on one line.
  return rest.join(" · ").replace(/(\d) (\S+)$/, "$1\u00a0$2") || when;
}

/** Until when, on the ticket coming up. */
function eventUntil(event: CalendarEvent, on: ScheduleNow): string | undefined {
  const end = eventIsDated(event) ? null : parseInstant(event.end_time);
  if (!end) return undefined;
  const time = formatTimeOfDay(end);
  return on === "live"
    ? CALENDAR_WORDS.nowUntil(time)
    : CALENDAR_WORDS.until(time);
}

/**
 * What is on now is already drawn big. While nothing is, the first timed event
 * still to come is.
 */
function withNext(days: ScheduleDay[]): ScheduleDay[] {
  const all = days.flatMap((day) => day.rows);
  const next =
    !all.some((row) => row.kind === "event" && row.next) &&
    all.find(
      (row) => row.kind === "event" && !row.over && !eventIsDated(row.event),
    );
  return next
    ? days.map((day) =>
        day.rows.includes(next)
          ? {
              ...day,
              rows: day.rows.map((row) =>
                row === next && row.kind === "event"
                  ? { ...row, next: true }
                  : row,
              ),
            }
          : day,
      )
    : days;
}

function typesById(
  types: readonly CalendarType[],
): ReadonlyMap<string, CalendarType> {
  return new Map(types.map((type) => [type.id, type]));
}

/** Whether a type filter lets the event through: an untyped one always shows. */
function typeShown(event: CalendarEvent, hidden: ReadonlySet<string>): boolean {
  return !event.event_type_id || !hidden.has(event.event_type_id);
}

/** The events a scope shows, before the type filter. */
export function eventsInScope(
  events: readonly CalendarEvent[],
  scope: CalendarScope,
  invited: (event: EventAttendanceFields) => boolean,
): CalendarEvent[] {
  return scope === "chapter"
    ? [...events]
    : events.filter((event) =>
        event.council ? event.council.mine : invited(event.attendance),
      );
}

/** The tasks a scope shows: Mine is the viewer's own. */
function tasksInScope(
  tasks: readonly CalendarTask[],
  scope: CalendarScope,
): CalendarTask[] {
  return scope === "chapter"
    ? [...tasks]
    : tasks.filter((task) => task.kind === "mine");
}

/** A task still to do: open or overdue. Done ones leave Schedule. */
function stillOpen(task: CalendarTask): boolean {
  return task.state === "open" || task.state === "overdue";
}

function eventRow(
  event: CalendarEvent,
  types: ReadonlyMap<string, CalendarType>,
  input: Pick<
    CalendarScheduleInput,
    "required" | "now" | "minutesLines" | "words"
  >,
  mark: RequiredMark | null,
  day: string,
): ScheduleRow {
  const { now, words } = input;
  const type = event.event_type_id ? types.get(event.event_type_id) : undefined;
  const on = scheduleNow(event, now);
  const end = parseInstant(event.end_time);
  // The minutes posted, or that it was carried onto today from yesterday
  // (`eventsByDay`'s `now`), as today's agenda says it ("Started yesterday ·
  // until 1:00 AM"): said whole on the row and the ticket.
  const said =
    input.minutesLines?.get(event.id) ??
    (day === localIsoDate(now) && eventRunsIntoToday(event, now)
      ? [formatContinuingRowTime(event, now), event.location]
          .filter(Boolean)
          .join(" · ")
      : undefined);
  return {
    kind: "event",
    key: `event:${event.id}:${day}`,
    event,
    time: eventTime(event, input.now),
    meta: said ?? eventMeta(event, now, words),
    place: said ?? eventPlace(event, now, words),
    picture: eventPicture({
      name: event.name,
      typeName: type?.name,
      council: !!event.council,
    }),
    color: type?.color ?? null,
    required: input.required(event.attendance),
    mark,
    now: mark ? null : on,
    over: on !== "live" && !!end && end < now,
    next: on === "live",
    until: eventUntil(event, on),
  };
}

/** The filters every view applies, by day: events, birthdays, open tasks. */
interface DayParts {
  events: Map<string, CalendarEvent[]>;
  birthdays: Map<string, CalendarBirthday[]>;
  tasks: Map<string, CalendarTask[]>;
}

function fileBy<T>(items: readonly T[], dayOf: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(dayOf(item));
    if (list) list.push(item);
    else map.set(dayOf(item), [item]);
  }
  return map;
}

/**
 * What the viewer's picks show, filed by day: the one rule Schedule, Month
 * and a single day all read, so the dots, the cells and the lists agree.
 * Required keeps only the events required of the viewer, and no tasks or
 * birthdays.
 */
function dayParts(
  input: Omit<CalendarScheduleInput, "requiredEvents">,
): DayParts {
  const { picks, now } = input;
  const events = eventsInScope(input.events, picks.scope, input.invited).filter(
    (event) =>
      typeShown(event, picks.hiddenTypes) &&
      (!picks.required || input.required(event.attendance)),
  );
  const tasks =
    picks.showTasks && !picks.required
      ? tasksInScope(input.tasks, picks.scope).filter(stillOpen)
      : [];
  const birthdays =
    picks.showBirthdays && !picks.required ? input.birthdays : [];
  return {
    events: eventsByDay(events, now),
    birthdays: fileBy(birthdays, (birthday) => birthday.day),
    tasks: fileBy(tasks, (task) => task.day),
  };
}

/**
 * The order tasks sit in within a single day: due at a time first, by the
 * time, then by title. Shared between a day's rows and Month's unfolded
 * task chips so both agree.
 */
export function compareCalendarDayTasks(
  a: CalendarTask,
  b: CalendarTask,
): number {
  return (
    (a.dueMinute ?? 24 * 60) - (b.dueMinute ?? 24 * 60) ||
    a.title.localeCompare(b.title)
  );
}

/**
 * The task id a calendar task row or chip opens: the member's own task on a
 * `mine` row, or the first assignee's copy on an `assigned` row.
 */
export function calendarTaskOpenId(task: CalendarTask): string | undefined {
  return task.kind === "mine" ? task.taskId : task.assignees[0]?.taskId;
}

/**
 * One day's rows, in the order every list gives a day: its all-day events,
 * its birthdays, its tasks (due at a time first, by the time), then its
 * timed events by start (R2Phones: "Tasks sit on the day they are due,
 * above that day's events").
 */
function rowsOfDay(
  day: string,
  parts: DayParts,
  types: ReadonlyMap<string, CalendarType>,
  input: Pick<
    CalendarScheduleInput,
    "required" | "now" | "minutesLines" | "words"
  >,
): ScheduleRow[] {
  const events = parts.events.get(day) ?? [];
  const tasks = [...(parts.tasks.get(day) ?? [])].sort(compareCalendarDayTasks);
  return [
    ...events
      .filter((event) => eventIsDated(event))
      .map((event) => eventRow(event, types, input, null, day)),
    ...(parts.birthdays.get(day) ?? []).map((birthday): ScheduleRow => ({
      kind: "birthday",
      key: birthday.key,
      birthday,
    })),
    ...tasks.map((task): ScheduleRow => ({
      kind: "task",
      key: task.key,
      task,
      meta: taskMeta(task, input.now),
      due: taskDue(task, input.now),
    })),
    ...events
      .filter((event) => !eventIsDated(event))
      .map((event) => eventRow(event, types, input, null, day)),
  ];
}

/**
 * The overdue row under Today holds only tasks due before today, by this
 * device's date. A task due today stays a row under Today, even once its time
 * has passed: folding today's tasks away hid the ones a member is finishing
 * that day (Paul, 2026-12-15).
 */
function isOverdue(task: CalendarTask, today: string): boolean {
  return task.day < today;
}

/**
 * A task row's circle: late when its day is past or the task reads Overdue
 * (a timed task past its time; a task with only a date is read by this
 * device's day, so it isn't late until tomorrow), the same word its label
 * and Calendar's Tasks give it.
 */
export function taskDue(task: CalendarTask, now: Date): ScheduleTaskDue {
  const today = localIsoDate(now);
  if (task.day < today || task.state === "overdue") return "late";
  return task.day === today ? "today" : "ahead";
}

/**
 * What Schedule lists, day by day, from today through
 * {@link SCHEDULE_DAYS_AHEAD}. Overdue tasks are one row under Today.
 */
export function calendarSchedule(
  input: CalendarScheduleInput,
): CalendarSchedule {
  const { picks, now } = input;
  const today = localIsoDate(now);
  const types = typesById(input.types);
  if (picks.required) {
    return requiredSchedule(input, types, today);
  }
  const first = today;
  const last = addIsoDays(today, SCHEDULE_DAYS_AHEAD);
  const parts = dayParts(input);
  const overdueTasks = [...parts.tasks.values()]
    .flat()
    .filter((task) => isOverdue(task, today));

  const listed = new Set<string>([today]);
  for (const map of [parts.events, parts.birthdays, parts.tasks]) {
    for (const [day, list] of map) {
      if (list.length > 0 && day >= first && day <= last) listed.add(day);
    }
  }

  let overdue: ScheduleOverdue | null = null;
  if (overdueTasks.length > 0) {
    const oldest = overdueTasks.reduce((a, b) => (b.day < a.day ? b : a));
    const when =
      formatWeekdayDay(parseBareDateLocalNoon(oldest.day), now) ?? oldest.day;
    overdue = {
      count: overdueTasks.length,
      line:
        overdueTasks.length === 1
          ? CALENDAR_WORDS.onlyDue(when)
          : CALENDAR_WORDS.oldestDue(when),
    };
  }

  return {
    overdue,
    days: withNext(
      [...listed].sort().map((day) => ({
        day,
        ...dayHeading(day, now),
        rows: rowsOfDay(day, parts, types, input),
      })),
    ),
    earlier: [],
  };
}

/**
 * One day's rows by the viewer's picks, overdue tasks on their own day: the
 * day the phone's Month lists under its dots (R2Phones), by the same rule
 * the dots are drawn from.
 */
export function calendarDay(
  input: Omit<CalendarScheduleInput, "requiredEvents">,
  day: string,
): ScheduleDay {
  return {
    day,
    ...dayHeading(day, input.now),
    rows: rowsOfDay(day, dayParts(input), typesById(input.types), input),
  };
}

function requiredSchedule(
  input: CalendarScheduleInput,
  types: ReadonlyMap<string, CalendarType>,
  today: string,
): CalendarSchedule {
  const { now, picks } = input;
  const ahead = new Map<string, ScheduleRow[]>();
  const behind = new Map<string, ScheduleRow[]>();
  for (const item of input.requiredEvents ?? []) {
    const event = readCalendarEvent(item.event);
    if (!event || !typeShown(event, picks.hiddenTypes)) continue;
    const end = parseInstant(event.end_time);
    // Coming is anything that hasn't ended. A mark can stand before the
    // event (an excuse approved ahead), so it shows on a coming row too.
    const coming = !end || end.getTime() >= now.getTime();
    const day = eventsByDay([event]).keys().next().value ?? today;
    const target = coming ? ahead : behind;
    const row = eventRow(
      event,
      types,
      { ...input, required: () => false },
      requiredMark(item.status),
      day,
    );
    const list = target.get(day);
    if (list) list.push(row);
    else target.set(day, [row]);
  }
  const toDays = (map: Map<string, ScheduleRow[]>, newestFirst: boolean) =>
    [...map.keys()]
      .sort((a, b) => (newestFirst ? b.localeCompare(a) : a.localeCompare(b)))
      .map((day) => ({
        day,
        ...dayHeading(day, now),
        rows: map.get(day) ?? [],
      }));
  return {
    overdue: null,
    days: withNext(toDays(ahead, false)),
    earlier: toDays(behind, true),
  };
}

/** One day of the month, for web's grid and the phone's dots. */
export interface MonthDay {
  day: string;
  /** The day of the month: "14". */
  number: string;
  /** In the month shown, rather than the weeks either side. */
  inMonth: boolean;
  today: boolean;
  /** The day's events, all-day first, then by start. */
  events: { event: CalendarEvent; color: EventTypeColorKey | null }[];
  birthdays: CalendarBirthday[];
  /** Open tasks due that day. */
  tasks: CalendarTask[];
}

/**
 * The weeks web's Month draws and the phone's dots stand on: from the
 * Sunday on or before the 1st, through the week holding the month's last
 * day, as Google Calendar's month leaves off a week with none of the month.
 */
export function calendarMonth(
  input: Omit<CalendarScheduleInput, "from" | "requiredEvents"> & {
    /** Any day in the month: `YYYY-MM-DD`. */
    month: string;
  },
): { title: string; weeks: MonthDay[][] } {
  const { now } = input;
  const anchor = parseBareDateLocalNoon(input.month) ?? now;
  const today = localIsoDate(now);
  const types = typesById(input.types);
  const parts = dayParts(input);
  const days = monthGrid(anchor).map((at): MonthDay => {
    const day = localIsoDate(at);
    return {
      day,
      number: String(at.getDate()),
      inMonth: at.getMonth() === anchor.getMonth(),
      today: day === today,
      events: (parts.events.get(day) ?? []).map((event) => ({
        event,
        color: event.event_type_id
          ? (types.get(event.event_type_id)?.color ?? null)
          : null,
      })),
      birthdays: parts.birthdays.get(day) ?? [],
      tasks: parts.tasks.get(day) ?? [],
    };
  });
  const weeks: MonthDay[][] = [];
  for (let start = 0; start < days.length; start += 7) {
    const week = days.slice(start, start + 7);
    // `monthGrid` draws six weeks; a week with none of the month is left off.
    if (start > 0 && !week.some((day) => day.inMonth)) break;
    weeks.push(week);
  }
  return { title: monthTitle(input.month, now), weeks };
}

/** "December", or "January 2027" outside this year. */
export function monthTitle(month: string, now: Date): string {
  const at = parseBareDateLocalNoon(month) ?? now;
  return at.toLocaleDateString(undefined, {
    month: "long",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** The first of the month `months` from `month`'s, as `YYYY-MM-DD`. */
export function shiftMonth(month: string, months: number): string {
  return `${addIsoMonths(month, months).slice(0, 8)}01`;
}

/** Whether `month` is the one `now` is in: Today shows only on the others. */
export function isThisMonth(month: string, now: Date): boolean {
  return month.slice(0, 7) === localIsoDate(now).slice(0, 7);
}

/**
 * Everything both Calendars read, with the viewer's picks: the reads, the
 * rows they make, and whether they have arrived.
 */
export function useCalendarData(
  now: Date,
  /** The month shown, so its birthdays are drawn however far it is paged. */
  anchor: Date = now,
) {
  const [current, setPicks] = useCalendarPicks();
  const eventsQuery = useEvents();
  const typesQuery = useEventTypes();
  const tasksQuery = useTasks();
  // Until the reads answer, what this device kept (#8691), drawn as theirs by
  // the roles it kept with them.
  const kept = useKeptShell();
  const viewerUserId = useViewerUserId() ?? kept?.me?.id ?? null;
  const keptTasks = useWhileOut(tasksQuery, kept?.tasks);
  const taskRows = tasksQuery.data ?? keptTasks;
  const tasks = useCalendarTasks(taskRows, viewerUserId);
  // Posted minutes say so on their meeting's row (3B12, R7Phones): one read
  // of the chapter's minutes, while the meetings module is on.
  const meetingsQuery = useMeetings({ enabled: useMeetingsOn() });
  const minutesLines = useMemo(
    () =>
      scheduleMinutesLines(
        meetingsQuery.data,
        openTasksByMeeting(taskRows, viewerUserId),
      ),
    [meetingsQuery.data, taskRows, viewerUserId],
  );
  const birthdays = useCalendarBirthdays(anchor);
  const keptEvents = useWhileOut(eventsQuery, kept?.events);
  const eventRows = eventsQuery.data ?? keptEvents;
  const attendance = useAttendanceOfViewer(kept);
  // The chapter's word for points (#7551), held while it is the same words.
  const { point, points } = usePointWords();
  const words = useMemo(() => ({ point, points }), [point, points]);
  const requiredQuery = useRequiredEvents({ enabled: current.required });
  // They land on their days when read: a failed read leaves the chapter's own.
  const { data: visits } = useCouncilVisits();
  const events = useMemo(
    () => withCouncilVisits(readCalendarEvents(eventRows), visits),
    [eventRows, visits],
  );
  const types = useMemo(
    () => readCalendarTypes(typesQuery.data),
    [typesQuery.data],
  );
  // Tasks and events share the days, so they land together: a day's tasks
  // stand over its events, and would push them down.
  const loading =
    eventRows === undefined ||
    (current.showTasks &&
      !current.required &&
      taskRows === undefined &&
      onFirstTry(tasksQuery)) ||
    (current.required && requiredQuery.data === undefined);
  const failed =
    (eventsQuery.data === undefined && eventsQuery.isError) ||
    (current.required &&
      requiredQuery.data === undefined &&
      requiredQuery.isError);
  return {
    picks: current,
    setPicks,
    events,
    types,
    tasks,
    birthdays,
    attendance,
    requiredEvents: requiredQuery.data,
    minutesLines,
    words,
    /**
     * The tasks these picks show aren't read yet, after a try that failed: the
     * events no longer wait for them, but no day may say it has nothing on it.
     */
    tasksLoading:
      current.showTasks &&
      !current.required &&
      taskRows === undefined &&
      tasksQuery.isPending &&
      tasksQuery.fetchStatus !== "idle",
    loading,
    failed,
    retrying: eventsQuery.isFetching || requiredQuery.isFetching,
    retry: () => {
      void eventsQuery.refetch();
      if (current.required) void requiredQuery.refetch();
    },
  };
}

export type CalendarData = ReturnType<typeof useCalendarData>;

/** Whether Schedule has nothing at all: no day with a row, nothing overdue. */
export function nothingOnSchedule(schedule: CalendarSchedule): boolean {
  return (
    schedule.overdue === null &&
    schedule.earlier.length === 0 &&
    schedule.days.every((entry) => entry.rows.length === 0)
  );
}

/** Schedule from {@link useCalendarData}'s answer. */
export function useCalendarSchedule(
  data: CalendarData,
  now: Date,
): CalendarSchedule {
  const day = localIsoDate(now);
  return useMemo(
    () =>
      calendarSchedule({
        events: data.events,
        tasks: data.tasks,
        birthdays: data.birthdays,
        types: data.types,
        picks: data.picks,
        invited: data.attendance.invited,
        required: data.attendance.required,
        requiredEvents: data.requiredEvents,
        minutesLines: data.minutesLines,
        words: data.words,
        now,
      }),
    // `now` moves every render; the day is what changes the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      data.events,
      data.tasks,
      data.birthdays,
      data.types,
      data.picks,
      data.attendance,
      data.requiredEvents,
      data.minutesLines,
      data.words,
      day,
    ],
  );
}

/** One day's rows from {@link useCalendarData}'s answer. */
export function useCalendarDay(
  data: CalendarData,
  now: Date,
  selected: string,
): ScheduleDay {
  const today = localIsoDate(now);
  return useMemo(
    () =>
      calendarDay(
        {
          events: data.events,
          tasks: data.tasks,
          birthdays: data.birthdays,
          types: data.types,
          picks: data.picks,
          invited: data.attendance.invited,
          required: data.attendance.required,
          minutesLines: data.minutesLines,
          words: data.words,
          now,
        },
        selected,
      ),
    // `now` moves every render; the day is what changes the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      data.events,
      data.tasks,
      data.birthdays,
      data.types,
      data.picks,
      data.attendance,
      data.minutesLines,
      data.words,
      selected,
      today,
    ],
  );
}

/** Month from {@link useCalendarData}'s answer. */
export function useCalendarMonth(
  data: CalendarData,
  now: Date,
  month: string,
): ReturnType<typeof calendarMonth> {
  const day = localIsoDate(now);
  return useMemo(
    () =>
      calendarMonth({
        events: data.events,
        tasks: data.tasks,
        birthdays: data.birthdays,
        types: data.types,
        picks: data.picks,
        invited: data.attendance.invited,
        required: data.attendance.required,
        month,
        now,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      data.events,
      data.tasks,
      data.birthdays,
      data.types,
      data.picks,
      data.attendance,
      month,
      day,
    ],
  );
}
