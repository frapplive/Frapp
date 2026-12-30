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
  formatEventStart,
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
  attendanceFieldsOf,
  eventIsDated,
  CHANNELS_HOME_WORDS,
  eventOnAt,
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
import { dayInLine } from "./up-next";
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
 * What the Calendar lists on each day (#9143), worked out once for web and the
 * phone, so both put the same things on the same day in the same order and say
 * the same words. The days on the wall over the list are `wall-calendar.ts`.
 *
 * - **Mine and All.** `GET /v1/events` already returns only what the
 *   viewer may see, and takes no filter, so the scope is worked out here.
 *   Mine is the events that ask the viewer to come, required or optional
 *   (`useAttendanceOfViewer`), and their own tasks. All adds every
 *   other event they can see and the tasks they handed out
 *   (`selectCalendarTasks`' `assigned` groups).
 * - **Required** is the semester's required events from their own read
 *   (`useRequiredEvents`, the same rule as the standing's count): what is
 *   coming, then "Earlier this semester" with how each went. No count is
 *   drawn anywhere. Tasks and birthdays leave while it is on.
 * - **Color** is the event's type's `color_key`; an event with no type, or
 *   a type this build doesn't know, draws no color.
 * - **Event types, Tasks and Birthdays** can each be hidden: the list of them
 *   is the legend and the filter.
 *
 * The picks hold for the app's life on this device ({@link useCalendarPicks}),
 * not across a restart, and open on Mine.
 */

/** Whose things the Calendar shows. */
export type CalendarScope = "mine" | "chapter";

export const CALENDAR_WORDS = {
  /** Read out with an event's name while it is on. */
  onNow: "on now",
  /** On the ticket coming up, once it is on. */
  nowUntil: (when: string) => `Now, until ${when}`,
  tasks: "Tasks",
  mine: "Mine",
  chapter: "All",
  required: "Required",
  requiredOnly: "Required only",
  /** The menu its word opens, and the kinds of thing in it. */
  shown: "Shown on Calendar",
  whose: "Whose calendar",
  goToTasks: "Go to Tasks",
  seeAll: "See all",
  showTasks: "Tasks",
  showBirthdays: "Birthdays",
  event: "event",
  task: "task",
  overdue: (count: number) =>
    `${count} overdue ${count === 1 ? "task" : "tasks"}`,
  /** Under the overdue row: when the oldest was due. */
  oldestDue: (day: string) => `The oldest was due ${day}`,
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
  previousWeek: "Previous week",
  nextWeek: "Next week",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  /** The pull under the days. */
  openMonth: "Show the whole month",
  closeMonth: "Show one week",
  today: "Today",
  tasksDue: (count: number) => `${count} ${count === 1 ? "task" : "tasks"} due`,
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
  /**
   * On a council's own calendar, one of its events: the color its kind has,
   * for a council has no types, and what it asks of each chapter.
   */
  own?: { color: EventTypeColorKey; asks: string | null };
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

/**
 * What is showing, as Calendar's word says it: whose, or Required while only
 * that is. `lit` is while anything is left out.
 */
export function calendarShown(picks: CalendarPicks): {
  word: string;
  lit: boolean;
} {
  return {
    word: picks.required
      ? CALENDAR_WORDS.required
      : picks.scope === "mine"
        ? CALENDAR_WORDS.mine
        : CALENDAR_WORDS.chapter,
    lit: calendarFilterCount(picks) > 0,
  };
}

/** A kind of thing on Calendar: its picture, its dot, and whether it shows. */
export interface CalendarKind {
  key: string;
  name: string;
  picture: PictureName;
  dot: EventTypeColorKey | "plain";
  on: boolean;
  show: (on: boolean) => void;
}

/** Every kind of thing there is to show, which is also what the dots mean. */
export function calendarKinds({
  types,
  picks,
  setPicks,
}: Pick<CalendarData, "types" | "picks" | "setPicks">): CalendarKind[] {
  return [
    ...types.map(({ id, name, color }): CalendarKind => ({
      key: id,
      name,
      picture: eventPicture({ name }),
      dot: color ?? "plain",
      on: !picks.hiddenTypes.has(id),
      show: (on) => {
        const hiddenTypes = new Set(picks.hiddenTypes);
        if (on) hiddenTypes.delete(id);
        else hiddenTypes.add(id);
        setPicks({ hiddenTypes });
      },
    })),
    {
      key: "tasks",
      name: CALENDAR_WORDS.showTasks,
      picture: "taskCards",
      dot: "plain",
      on: picks.showTasks,
      show: (showTasks) => setPicks({ showTasks }),
    },
    {
      key: "birthdays",
      name: CALENDAR_WORDS.showBirthdays,
      picture: "cake",
      dot: "plain",
      on: picks.showBirthdays,
      show: (showBirthdays) => setPicks({ showBirthdays }),
    },
  ];
}

/** How many filters are on. */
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
      /** The one Schedule draws big: on now, or else the next to start. */
      next: boolean;
      until: string | undefined;
      color: EventTypeColorKey | null;
      /** Required of the viewer: its row says so, outside Required. */
      required: boolean;
      /** Under Required's "Earlier this semester": how it went. */
      mark: RequiredMark | null;
      /** On now (`eventOnAt`). */
      on: boolean;
    }
  | {
      kind: "task";
      key: string;
      task: CalendarTask;
      meta: string;
      /** Its day is past, or its hour is. */
      late: boolean;
    }
  | { kind: "birthday"; key: string; birthday: CalendarBirthday };

export interface ScheduleDay {
  /** `YYYY-MM-DD`. */
  day: string;
  /** "Today", "Tomorrow", "Saturday", "December 14". */
  heading: string;
  /** "Thursday, December 3", or "December 5" under a weekday heading. */
  date: string;
  rows: ScheduleRow[];
}

/** Two late tasks or more, under Today: one card, never a list. */
export interface ScheduleOverdue {
  count: number;
  line: string;
  /** The Tasks page's scope that lists them all. */
  whose: "mine" | "chapter";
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
  /** The day the list opens on, `YYYY-MM-DD`: the one picked, or today. */
  from?: string;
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

/** What an event's row says after its hours: where, for whom, for how much. */
function eventDetails(
  event: CalendarEvent,
  words: PointWords = DEFAULT_POINT_WORDS,
): string[] {
  return [
    event.location,
    event.own?.asks,
    event.council?.name,
    event.council?.needed
      ? COUNCIL_VISIT_WORDS.fromUs(event.council.needed)
      : null,
    event.point_value ? formatPoints(event.point_value, words) : null,
  ].filter((detail) => !!detail) as string[];
}

function eventMeta(
  event: CalendarEvent,
  now: Date,
  words?: PointWords,
): string {
  return [formatEventRowTime(event, now), ...eventDetails(event, words)]
    .filter(Boolean)
    .join(" · ");
}

function taskMeta(task: CalendarTask, now: Date): string {
  const today = localIsoDate(now);
  if (task.day < today) {
    const at = parseBareDateLocalNoon(task.day);
    const day = CALENDAR_WORDS.due(at ? dayInLine(at, now) : task.day);
    return task.kind === "assigned" ? `${day} · ${task.progress}` : day;
  }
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

const A_DAY_MS = 24 * 60 * 60_000;

/**
 * Until when: an hour, or the day once that hour comes round before it,
 * counted from now while it is on and from its own start otherwise. A dated
 * event has none: it says its days.
 */
export function eventUntil(
  event: Parameters<typeof eventIsDated>[0] & {
    start_time?: unknown;
    end_time?: unknown;
  },
  on: boolean,
  now: Date,
) {
  const start = parseInstant(event.start_time);
  const end = parseInstant(event.end_time);
  if (!start || !end || eventIsDated(event)) return undefined;
  const from = on ? now : start;
  const when =
    end.getTime() - from.getTime() < A_DAY_MS
      ? formatTimeOfDay(end)
      : (formatWeekdayDay(end, now) ?? formatTimeOfDay(end));
  return on ? CALENDAR_WORDS.nowUntil(when) : CHANNELS_HOME_WORDS.until(when);
}

/**
 * What a ticket says under the title and beside its stub, which has the hour.
 * Only the ticket coming up has a line for when it ends, so one that lasts for
 * days says it here, whichever ticket it is on.
 */
function eventWhere(
  event: CalendarEvent,
  on: boolean,
  now: Date,
  words?: PointWords,
): { place: string | undefined; until: string | undefined } {
  const until = eventUntil(event, on, now);
  const start = parseInstant(event.start_time)?.getTime() ?? 0;
  const end = parseInstant(event.end_time)?.getTime() ?? 0;
  const lasts = !!until && end - start >= A_DAY_MS;
  const place = [
    // "All day" is on the stub; the days it runs are not.
    ...(eventIsDated(event)
      ? (formatEventRowTime(event, now) ?? "").split(" · ").slice(1)
      : []),
    ...(lasts ? [until] : []),
    ...eventDetails(event, words),
  ]
    .join(" · ")
    // A ticket is narrow: "10 points" stays on one line.
    .replace(/(\d) (\S+)$/, "$1\u00a0$2");
  return { place: place || undefined, until: lasts ? undefined : until };
}

/**
 * The one ticket Schedule draws big: the first event that is on now, or else
 * the first timed one still to start.
 */
function withNext(days: ScheduleDay[], now: Date): ScheduleDay[] {
  const events = days
    .flatMap((day) => day.rows)
    .filter((row) => row.kind === "event");
  const next =
    events.find((row) => row.on) ??
    events.find(({ event }) => {
      const start = parseInstant(event.start_time);
      return !!start && start > now && !eventIsDated(event);
    });
  return days.map((day) => ({
    ...day,
    rows: day.rows.map((row) => (row === next ? { ...next, next: true } : row)),
  }));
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

/** Its type's color, or its kind's on a council's own calendar. */
function colorOf(
  event: CalendarEvent,
  types: ReadonlyMap<string, CalendarType>,
): EventTypeColorKey | null {
  if (event.own) return event.own.color;
  return event.event_type_id
    ? (types.get(event.event_type_id)?.color ?? null)
    : null;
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
  const on = eventOnAt(
    event.start_time,
    event.end_time,
    // A council's event has no check-in to open early: it is on once it
    // starts, as Now has it (`visitsOnNow`).
    event.council ? 0 : event.check_in_opens_minutes,
    now.getTime(),
    event,
  );
  const { place, until } = eventWhere(event, on, now, words);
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
    time: formatEventStart(event),
    meta: said ?? eventMeta(event, now, words),
    place: said ?? place,
    picture: eventPicture({
      name: event.name,
      typeName: type?.name,
      council: !!event.council,
    }),
    color: colorOf(event, types),
    required: input.required(event.attendance),
    mark,
    on,
    over: !!end && end <= now,
    next: false,
    // What it was carried over with already says when it ends.
    until: said ? undefined : until,
  };
}

/** The filters every view applies, by day: events, birthdays, open tasks. */
interface DayParts {
  events: Map<string, CalendarEvent[]>;
  birthdays: Map<string, CalendarBirthday[]>;
  tasks: Map<string, CalendarTask[]>;
  /** How each of the semester's required events went, by event. */
  marks: ReadonlyMap<string, RequiredMark>;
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
function dayParts(input: Omit<CalendarScheduleInput, "from">): DayParts {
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
    marks: new Map(
      (input.requiredEvents ?? []).flatMap(({ event, status }) => {
        const id = readCalendarEvent(event)?.id;
        const mark = requiredMark(status);
        return id && mark ? [[id, mark] as const] : [];
      }),
    ),
  };
}

/**
 * The order tasks sit in within a single day: due at a time first, by the
 * time, then by title. Shared between a day's rows and Month's unfolded
 * task chips so both agree.
 */
function compareCalendarDayTasks(a: CalendarTask, b: CalendarTask): number {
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
 * What a task's card has on its cream end on Calendar: a box when it is one's
 * own, else who has it.
 */
export function calendarTaskStub(
  task: CalendarTask,
): { box: "open" | "done" } | { people: string[] } {
  if (task.kind === "mine") {
    const done = task.state === "waiting" || task.state === "confirmed";
    return { box: done ? "done" : "open" };
  }
  return { people: [...new Set(task.assignees.map(({ userId }) => userId))] };
}

function taskScheduleRow(task: CalendarTask, now: Date): ScheduleRow {
  return {
    kind: "task",
    key: task.key,
    task,
    meta: taskMeta(task, now),
    late: isLate(task, now),
  };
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
  const row = (event: CalendarEvent) =>
    eventRow(event, types, input, parts.marks.get(event.id) ?? null, day);
  const tasks = [...(parts.tasks.get(day) ?? [])].sort(compareCalendarDayTasks);
  return [
    ...events.filter((event) => eventIsDated(event)).map(row),
    ...(parts.birthdays.get(day) ?? []).map((birthday): ScheduleRow => ({
      kind: "birthday",
      key: birthday.key,
      birthday,
    })),
    ...tasks.map((task) => taskScheduleRow(task, input.now)),
    ...events.filter((event) => !eventIsDated(event)).map(row),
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
 * Late when its day is past or the task reads Overdue: a timed task past its
 * time; one with only a date is read by this device's day, so it isn't late
 * until tomorrow.
 */
const isLate = (task: CalendarTask, now: Date) =>
  isOverdue(task, localIsoDate(now)) || task.state === "overdue";

/**
 * What the Calendar lists, day by day, from the day picked through
 * {@link SCHEDULE_DAYS_AHEAD} past it. From today, late tasks are one row
 * under Today.
 */
export function calendarSchedule(
  input: CalendarScheduleInput,
): CalendarSchedule {
  const { picks, now } = input;
  const today = localIsoDate(now);
  const first = input.from ?? today;
  const types = typesById(input.types);
  if (picks.required && first === today) {
    return requiredSchedule(input, types, today);
  }
  const last = addIsoDays(first > today ? first : today, SCHEDULE_DAYS_AHEAD);
  const parts = dayParts(input);
  const overdueTasks = [...parts.tasks.values()]
    .flat()
    .filter((task) => isOverdue(task, today));

  // The day picked is listed whatever is on it, and today when it is passed.
  const listed = new Set<string>([first, ...(first < today ? [today] : [])]);
  for (const map of [parts.events, parts.birthdays, parts.tasks]) {
    for (const [day, list] of map) {
      if (list.length > 0 && day >= first && day <= last) listed.add(day);
    }
  }

  let overdue: ScheduleOverdue | null = null;
  // On a day gone by each late task is on its own day, and ahead of today
  // there is no Today to put them under.
  const late = first === today && overdueTasks.length === 1;
  if (first === today && overdueTasks.length > 1) {
    const oldest = overdueTasks.reduce((a, b) => (b.day < a.day ? b : a));
    overdue = {
      count: overdueTasks.length,
      line: CALENDAR_WORDS.oldestDue(
        formatWeekdayDay(parseBareDateLocalNoon(oldest.day), now) ?? oldest.day,
      ),
      whose: overdueTasks.every(({ kind }) => kind === "mine")
        ? "mine"
        : "chapter",
    };
  }

  return {
    overdue,
    days: withNext(
      [...listed].sort().map((day) => ({
        day,
        ...dayHeading(day, now),
        rows: [
          // One late task is itself, over today's own.
          ...(late && day === today
            ? overdueTasks.map((task) => taskScheduleRow(task, now))
            : []),
          ...rowsOfDay(day, parts, types, input),
        ],
      })),
      now,
    ),
    earlier: [],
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
    days: withNext(toDays(ahead, false), now),
    earlier: toDays(behind, true),
  };
}

/** One day of the month, for the calendar on the wall. */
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
  input: Omit<CalendarScheduleInput, "from"> & {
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
        color: colorOf(event, types),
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
function monthTitle(month: string, now: Date): string {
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

/**
 * Everything both Calendars read, with the viewer's picks: the reads, the
 * rows they make, and whether they have arrived.
 */
export function useCalendarData(
  now: Date,
  /**
   * The days in view besides today (the wall's page and the day picked), so
   * their birthdays are drawn however far either is.
   */
  inView: readonly string[] = [],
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
  const birthdays = useCalendarBirthdays([localIsoDate(now), ...inView]);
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
    /** The same tasks as their read has them, for a note's box to tick. */
    taskRows,
    /** Those are this device's copy, and the first live read is on its way. */
    onlyKept: keptTasks !== undefined && onFirstTry(tasksQuery),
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

/** What a list of days or a month is drawn from: a chapter's, or a council's. */
export type CalendarDrawn = Omit<
  CalendarScheduleInput,
  "invited" | "required" | "from" | "now"
> & { attendance: Pick<CalendarScheduleInput, "invited" | "required"> };

/** Whether Schedule has nothing at all: no day with a row, nothing overdue. */
export function nothingOnSchedule(schedule: CalendarSchedule): boolean {
  return (
    schedule.overdue === null &&
    schedule.earlier.length === 0 &&
    schedule.days.every((entry) => entry.rows.length === 0)
  );
}

/** Schedule from {@link useCalendarData}'s answer, or a council's. */
export function useCalendarSchedule(
  data: CalendarDrawn,
  now: Date,
  /** The day it opens on. */
  from: string,
): CalendarSchedule {
  // What is on now, and which ticket is next, change by the minute.
  const minute = Math.floor(now.getTime() / 60_000);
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
        from,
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
      data.requiredEvents,
      data.minutesLines,
      data.words,
      from,
      minute,
    ],
  );
}

/** Month from {@link useCalendarData}'s answer, or a council's. */
export function useCalendarMonth(
  data: CalendarDrawn,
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
