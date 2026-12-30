"use client";

import { useMemo } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { birthdayDateInYear } from "@repo/validation";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/**
 * Birthdays on Events (#4959): every birthday a member shares with the
 * chapter, as an all-day item on its day each year, in the same per-day lists
 * as tasks so web's agenda and hour grid and the phone's Calendar all draw it.
 * Like Google Calendar's and Facebook's birthdays, it reads apart from an
 * event (on web a rose square, #5560) and the web colour key's "Birthdays"
 * hides it.
 *
 * Fed by `GET /v1/members/birthdays`, which lists only birthdays their
 * members chose to share, month and day only: a member who keeps theirs to
 * themselves never reaches a client, and no year is ever sent.
 */

export type MemberBirthday = components["schemas"]["MemberBirthdayDto"];

export interface CalendarBirthday {
  kind: "birthdays";
  /** Unique across the calendar: the member and the year. */
  key: string;
  /** The member's name, as the item's title. */
  title: string;
  userId: string;
  /** The day it falls on, `YYYY-MM-DD`, the key the calendar files events by. */
  day: string;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Each birthday on its day in each of `years`. A 29 February birthday falls
 * on 28 February outside leap years (`birthdayDateInYear`). A member with no
 * name is left out rather than drawn as an empty item.
 */
export function selectCalendarBirthdays(
  birthdays: readonly MemberBirthday[] | undefined,
  years: readonly number[],
): CalendarBirthday[] {
  if (!birthdays?.length) return [];
  const items: CalendarBirthday[] = [];
  for (const birthday of birthdays) {
    const title = birthday.display_name.trim();
    if (!title) continue;
    for (const year of years) {
      const { month, day } = birthdayDateInYear(
        birthday.birthday_month,
        birthday.birthday_day,
        year,
      );
      items.push({
        kind: "birthdays",
        key: `birthday:${birthday.id}:${year}`,
        title,
        userId: birthday.id,
        day: `${year}-${pad(month)}-${pad(day)}`,
      });
    }
  }
  return items;
}

/** "Dana Lowe's birthday", what a birthday item says on the grid and aloud. */
export function calendarBirthdayLabel(
  item: Pick<CalendarBirthday, "title">,
): string {
  return `${item.title}'s birthday`;
}

/** The read useMemberBirthdays makes, for a screen that loads it ahead (#7607). */
export function memberBirthdaysQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    // Under `["members", …]`, so a profile save (`PROFILE_QUERY_FILTERS`)
    // refreshes it with the directory.
    queryKey: ["members", chapterId, "birthdays"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/members/birthdays", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/** The chapter's shared birthdays, from `GET /v1/members/birthdays`. */
function useMemberBirthdays() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...memberBirthdaysQuery(client, chapterId),
    enabled: !!chapterId,
  });
}

/** The calendar's birthday items for the years `days` are in, and around them. */
export function useCalendarBirthdays(
  days: readonly string[],
): CalendarBirthday[] {
  const query = useMemberBirthdays();
  const years = calendarBirthdayYears(days);
  const first = years[0]!;
  const last = years.at(-1)!;
  return useMemo(
    () => selectCalendarBirthdays(query.data, calendarYears(first, last)),
    [query.data, first, last],
  );
}

/**
 * The years a calendar showing `days` draws birthdays for: from the one before
 * the first to the one after the last, so what crosses New Year shows both
 * sides.
 */
export function calendarBirthdayYears(days: readonly string[]): number[] {
  const years = days.map((day) => Number(day.slice(0, 4)));
  return calendarYears(Math.min(...years) - 1, Math.max(...years) + 1);
}

function calendarYears(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, at) => first + at);
}
