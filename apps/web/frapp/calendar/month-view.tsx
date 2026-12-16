"use client";

import {
  CALENDAR_WORDS,
  useCalendarMonth,
  type CalendarData,
  type MonthDay,
} from "@repo/hooks";
import { monthCellSummary } from "@repo/hooks/month-cell";
import { formatWeekdayDay, parseBareDateLocalNoon } from "@repo/formatting";
import { eventWebHref, moreLabel } from "@repo/validation";
import { useEventPanel, useEventPanelHref } from "./calendar-panel";
import { useEventMenu } from "../events/event-menu";
import type { EventColor } from "../ui/chip";
import { MonthGrid, type MonthGridCell } from "../ui/month-grid";

/** Sunday first, as `calendarMonth`'s weeks are (`monthGrid` in `@repo/formatting`). */
function weekdayNames(): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 10, 1 + index).toLocaleDateString(undefined, {
      weekday: "long",
    }),
  );
}

/**
 * What one day's cell draws, by `monthCellSummary` (shared with today's
 * phone month): two events by title, a third when nothing else needs the
 * line under them, and under them "+N" and the tasks due.
 */
export function monthCell(
  day: MonthDay,
  now: Date,
  required: (
    event: MonthDay["events"][number]["event"]["attendance"],
  ) => boolean,
  dayHref?: (day: string) => string,
): MonthGridCell {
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
  const foot = [
    summary.hidden > 0 ? CALENDAR_WORDS.more(summary.hidden) : null,
    summary.taskCount > 0 ? CALENDAR_WORDS.tasksDue(summary.taskCount) : null,
  ]
    .filter(Boolean)
    .join(" · ");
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
            href: eventWebHref(line.key),
          }
        : {
            key: line.key,
            title: CALENDAR_WORDS.birthday({ title: line.title }),
            color: null,
          },
    ),
    foot: foot || undefined,
    label: said.length > 0 ? `${date}: ${said.join(", ")}` : date,
    href: dayHref?.(day.day),
  };
}

/**
 * Month (R2Month): the weeks holding the month, each day its events in
 * their type's colour and the tasks due. A day's number opens that day in
 * Schedule; an event opens its page, and its right click is the event's
 * own menu, as on Schedule's rows (#7925).
 */
export function MonthView({
  data,
  now,
  month,
  dayHref,
  onDay,
}: {
  data: CalendarData;
  now: Date;
  /** Any day in the month shown. */
  month: string;
  dayHref: (day: string) => string;
  /** A day's number was pressed. */
  onDay: (day: string) => void;
}) {
  const grid = useCalendarMonth(data, now, month);
  const menu = useEventMenu();
  // An event opens beside the month, as from Schedule (#8138).
  const openEventId = useEventPanel();
  const eventHref = useEventPanelHref();
  return (
    <>
      <MonthGrid
        label={grid.title}
        onDay={onDay}
        weekdays={weekdayNames()}
        weeks={grid.weeks.map((week) =>
          week.map((day) => {
            const cell = monthCell(day, now, data.attendance.required, dayHref);
            const events = new Map(
              day.events.map(({ event }) => [event.id, event]),
            );
            return {
              ...cell,
              chips: cell.chips.map((chip) => {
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
              }),
            };
          }),
        )}
      />
      {menu.dialogs}
    </>
  );
}
