"use client";

import { useState } from "react";
import {
  CALENDAR_WORDS,
  useCalendarMonth,
  type CalendarData,
  type CalendarTask,
  type MonthDay,
} from "@repo/hooks";
import { monthCellSummary } from "@repo/hooks/month-cell";
import {
  formatWeekdayDay,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import { eventWebHref, moreLabel } from "@repo/validation";
import {
  useDayPanel,
  useDayPanelHref,
  useEventPanel,
  useEventPanelHref,
  useTaskPanel,
  useTaskPanelHref,
} from "./calendar-panel";
import { useEventMenu } from "../events/event-menu";
import type { EventColor } from "../ui/chip";
import {
  MonthGrid,
  type MonthGridCell,
  type MonthGridChip,
} from "../ui/month-grid";

/** Sunday first, as `calendarMonth`'s weeks are (`monthGrid` in `@repo/formatting`). */
function weekdayNames(): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 10, 1 + index).toLocaleDateString(undefined, {
      weekday: "long",
    }),
  );
}

function taskIdOf(task: CalendarTask): string | undefined {
  return task.kind === "mine" ? task.taskId : task.assignees[0]?.taskId;
}

function taskDueEmphasis(
  task: CalendarTask,
  today: string,
): "late" | "today" | "ahead" {
  if (task.day < today || task.state === "overdue") return "late";
  return task.day === today ? "today" : "ahead";
}

/**
 * What one day's cell draws, by `monthCellSummary` (shared with today's
 * phone month): two events by title, a third when nothing else needs the
 * line under them, and under them "+N" and "N tasks due" controls that
 * unfold the hidden events and tasks in place.
 */
export function monthCell(
  day: MonthDay,
  now: Date,
  required: (
    event: MonthDay["events"][number]["event"]["attendance"],
  ) => boolean,
  dayHref?: (day: string) => string,
): MonthGridCell {
  const today = localIsoDate(now);
  const colors = new Map<string, EventColor | null>(
    day.events.map(({ event, color }) => [event.id, color]),
  );
  const summary = monthCellSummary(
    day.events.map(({ event }) => ({
      id: event.id,
      name: event.name,
      attendance: event.attendance,
    })),
    [...day.birthdays, ...day.tasks],
    required,
  );
  const shownEvents = new Set(
    summary.lines
      .filter((line) => line.kind === "event")
      .map((line) => line.key),
  );
  const shownBirthdays = new Set(
    summary.lines
      .filter((line) => line.kind === "birthday")
      .map((line) => line.key),
  );
  const hiddenEventChips: MonthGridChip[] = [
    ...day.events
      .filter(({ event }) => !shownEvents.has(event.id))
      .map(
        ({ event, color }): MonthGridChip => ({
          key: event.id,
          title: event.name,
          color,
          kind: "event",
          href: eventWebHref(event.id),
        }),
      ),
    ...day.birthdays
      .filter((birthday) => !shownBirthdays.has(birthday.key))
      .map(
        (birthday): MonthGridChip => ({
          key: birthday.key,
          title: CALENDAR_WORDS.birthday({ title: birthday.title }),
          color: null,
          kind: "birthday",
        }),
      ),
  ];
  const sortedTasks = [...day.tasks].sort(
    (a, b) =>
      (a.dueMinute ?? 24 * 60) - (b.dueMinute ?? 24 * 60) ||
      a.title.localeCompare(b.title),
  );
  const taskChips: MonthGridChip[] = sortedTasks.map((task) => ({
    key: task.key,
    title: task.title,
    color: null,
    kind: "task",
    due: taskDueEmphasis(task, today),
  }));
  const date =
    formatWeekdayDay(parseBareDateLocalNoon(day.day), now) ?? day.day;
  const said = [
    ...summary.eventTitles,
    ...summary.birthdayNames.map((title) => CALENDAR_WORDS.birthday({ title })),
    summary.taskCount > 0 ? CALENDAR_WORDS.tasksDue(summary.taskCount) : null,
  ].filter(Boolean);
  return {
    day: day.day,
    number: day.number,
    inMonth: day.inMonth,
    today: day.today,
    chips: summary.lines.map((line) =>
      line.kind === "event"
        ? {
            key: line.key,
            title: line.title,
            color: colors.get(line.key) ?? null,
            kind: "event",
            href: eventWebHref(line.key),
          }
        : {
            key: line.key,
            title: CALENDAR_WORDS.birthday({ title: line.title }),
            color: null,
            kind: "birthday",
          },
    ),
    hiddenEvents:
      summary.hidden > 0
        ? {
            label: CALENDAR_WORDS.more(summary.hidden),
            chips: hiddenEventChips,
          }
        : undefined,
    tasks:
      summary.taskCount > 0
        ? {
            label: CALENDAR_WORDS.tasksDue(summary.taskCount),
            chips: taskChips,
          }
        : undefined,
    label: said.length > 0 ? `${date}: ${said.join(", ")}` : date,
    href: dayHref?.(day.day),
  };
}

function toggleSetKey(set: Set<string>, key: string): Set<string> {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/**
 * Month (R2Month): the weeks holding the month, each day its events in
 * their type's colour and the tasks due. A press anywhere on a day opens
 * that day beside the month and holds it; "+N" and "N tasks due" unfold in
 * place; an event or task opens beside the month, and an event chip's right
 * click is the event's own menu, as on Schedule's rows (#7925).
 */
export function MonthView({
  data,
  now,
  month,
}: {
  data: CalendarData;
  now: Date;
  /** Any day in the month shown. */
  month: string;
}) {
  const grid = useCalendarMonth(data, now, month);
  const menu = useEventMenu();
  const openDay = useDayPanel();
  const dayHref = useDayPanelHref();
  // An event or task opens beside the month, as from Schedule (#8138).
  const openEventId = useEventPanel();
  const eventHref = useEventPanelHref();
  const openTaskId = useTaskPanel();
  const taskHref = useTaskPanelHref();
  // Unfolded "+N" and "N tasks due" survive a side pane opening and closing.
  const [expandedEvents, setExpandedEvents] = useState<Set<string>>(
    () => new Set(),
  );
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(
    () => new Set(),
  );

  const wireEventChip = (
    chip: MonthGridChip,
    events: Map<string, MonthDay["events"][number]["event"]>,
  ): MonthGridChip => {
    const event = events.get(chip.key);
    return event
      ? {
          ...chip,
          href: eventHref(event.id),
          current: event.id === openEventId,
          menu: {
            entries: () => menu.entriesFor(event),
            label: moreLabel(event.name),
          },
        }
      : chip;
  };

  return (
    <>
      <MonthGrid
        label={grid.title}
        weekdays={weekdayNames()}
        weeks={grid.weeks.map((week) =>
          week.map((day) => {
            const cell = monthCell(day, now, data.attendance.required, dayHref);
            const events = new Map(
              day.events.map(({ event }) => [event.id, event]),
            );
            const tasksByKey = new Map(
              day.tasks.map((task) => [task.key, task]),
            );
            return {
              ...cell,
              current: day.day === openDay,
              chips: cell.chips.map((chip) => wireEventChip(chip, events)),
              hiddenEvents: cell.hiddenEvents
                ? {
                    ...cell.hiddenEvents,
                    chips: cell.hiddenEvents.chips.map((chip) =>
                      wireEventChip(chip, events),
                    ),
                    expanded: expandedEvents.has(day.day),
                    onToggle: () =>
                      setExpandedEvents((prev) => toggleSetKey(prev, day.day)),
                  }
                : undefined,
              tasks: cell.tasks
                ? {
                    ...cell.tasks,
                    chips: cell.tasks.chips.map((chip) => {
                      const task = tasksByKey.get(chip.key);
                      const taskId = task ? taskIdOf(task) : undefined;
                      return {
                        ...chip,
                        href: taskId ? taskHref(taskId) : undefined,
                        current:
                          taskId !== undefined && taskId === openTaskId,
                      };
                    }),
                    expanded: expandedTasks.has(day.day),
                    onToggle: () =>
                      setExpandedTasks((prev) => toggleSetKey(prev, day.day)),
                  }
                : undefined,
            };
          }),
        )}
      />
      {menu.dialogs}
    </>
  );
}
