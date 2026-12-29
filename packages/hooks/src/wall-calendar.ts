"use client";

import { useEffect, useRef } from "react";
import {
  addIsoDays,
  formatWeekdayDay,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import type { EventTypeColorKey } from "@repo/validation";
import {
  CALENDAR_WORDS,
  shiftMonth,
  useCalendarMonth,
  type CalendarDrawn,
  type MonthDay,
} from "./calendar-view";
import { useKeptView } from "./kept-view";

/**
 * The calendar on the wall, atop Calendar on both apps: a week of it, or the
 * whole month pulled down. A day picked is where the list under it starts, and
 * turning the page picks nothing, so the list stays put while someone looks
 * ahead.
 */

/** One dot per event in its type's color, or `plain`. */
type WallDot = EventTypeColorKey | "plain";

export interface WallCell {
  /** `YYYY-MM-DD`. */
  day: string;
  number: string;
  /** Up to three: its events', then one for its tasks and birthdays. */
  dots: WallDot[];
  outside: boolean;
  today: boolean;
  picked: boolean;
  /** What the day says aloud: its date, then what is on it. */
  label: string;
}

const MOST_DOTS = 3;

function dotsOf(day: MonthDay): WallDot[] {
  const dots: WallDot[] = day.events.map(({ color }) => color ?? "plain");
  if (day.tasks.length > 0 || day.birthdays.length > 0) dots.push("plain");
  return dots.slice(0, MOST_DOTS);
}

function labelOf(day: MonthDay, now: Date): string {
  const date = formatWeekdayDay(parseBareDateLocalNoon(day.day), now);
  const said = [
    ...day.events.map(({ event }) => event.name),
    ...day.birthdays.map((birthday) => CALENDAR_WORDS.birthday(birthday)),
    ...(day.tasks.length > 0
      ? [CALENDAR_WORDS.tasksDue(day.tasks.length)]
      : []),
  ];
  return [date ?? day.day, said.join(", ")].filter(Boolean).join(": ");
}

/** The Sunday `day`'s week starts on. */
const startOfWeek = (day: string) =>
  addIsoDays(day, -(parseBareDateLocalNoon(day)?.getDay() ?? 0));

/**
 * Which page of the wall is showing, kept while a member is elsewhere: `page`
 * is a day on it, the day picked until someone turns to another. A day an
 * address opens (`asked`), and one it moves to since, is in sight at once.
 */
export function useWallPage(
  day: string,
  onDay: (day: string | null) => void,
  now: Date,
  { asked = false }: { asked?: boolean } = {},
) {
  const [turned, setTurned] = useKeptView<string | null>(
    "calendar:page",
    null,
    asked ? null : undefined,
  );
  const [open, setOpen] = useKeptView("calendar:open", false);
  const was = useRef(day);
  useEffect(() => {
    if (was.current === day) return;
    was.current = day;
    setTurned(null);
  }, [day, setTurned]);
  const page = turned ?? day;
  /** Whether the month (`whole`) or the week `on` is in has the day picked. */
  const holdsDay = (on: string, whole: boolean) =>
    whole
      ? on.slice(0, 7) === day.slice(0, 7)
      : startOfWeek(on) === startOfWeek(day);
  const today = localIsoDate(now);
  return {
    page,
    /** The whole month, or the week `page` is in. */
    open,
    setOpen,
    /** Turned back to the page the day picked is on, that day is on it. */
    turn: (by: 1 | -1, whole = open) => {
      const next = whole ? shiftMonth(page, by) : addIsoDays(page, by * 7);
      setTurned(holdsDay(next, whole) ? null : next);
    },
    pick: (next: string) => {
      setTurned(null);
      onDay(next === today ? null : next);
    },
    /** Back to today, or nothing while today is what's picked and in sight. */
    toToday:
      day === today && holdsDay(page, open)
        ? undefined
        : () => {
            setTurned(null);
            onDay(null);
          },
  };
}

export type WallPage = ReturnType<typeof useWallPage>;

/** The wall's month, its weeks, and which of them `page` is in. */
export function useWallCalendar(
  data: CalendarDrawn,
  now: Date,
  { page, day }: { page: string; day: string },
): { title: string; weeks: { shown: boolean; days: WallCell[] }[] } {
  const { title, weeks } = useCalendarMonth(data, now, page);
  return {
    title,
    weeks: weeks.map((week) => ({
      shown: week.some((cell) => cell.day === page),
      days: week.map((cell) => ({
        day: cell.day,
        number: cell.number,
        dots: dotsOf(cell),
        outside: !cell.inMonth,
        today: cell.today,
        picked: cell.day === day,
        label: labelOf(cell, now),
      })),
    })),
  };
}
