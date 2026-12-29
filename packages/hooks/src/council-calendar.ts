"use client";

import { useMemo } from "react";
import { cardFacts } from "@repo/chat-core/card-lines";
import {
  formatDayHeading,
  formatTimeOfDay,
  localIsoDate,
} from "@repo/formatting";
import {
  attendanceFieldsOf,
  CHANNELS_HOME_WORDS,
  eventTimingFieldsOf,
} from "@repo/validation";
import {
  DEFAULT_CALENDAR_PICKS,
  useCalendarSchedule,
  type CalendarDrawn,
  type CalendarEvent,
} from "./calendar-view";
import {
  councilEventAsk,
  councilEventEnd,
  councilEventTotal,
  COUNCIL_EVENT_WORDS,
  councilCount,
  type CouncilEventRow,
} from "./council-events";
import { eventTicket, eventTicketLabel, type EventRow } from "./event-ticket";
import { readsState, useFirstHold, type ReadsState } from "./first-try";
import { useCouncilEvent, useCouncilEvents } from "./use-council-events";
import { useActiveChapterId } from "./use-frapp-client";
import { useNowDate } from "./use-now";

/**
 * A council's Calendar (#8909, #9148): its own events on the same wall, days
 * and tickets as a chapter's (`calendar-view.ts`). It has no types, tasks or
 * birthdays, and everyone in it sees all of it.
 */
function calendarEventOf(row: CouncilEventRow): CalendarEvent {
  return {
    id: row.id,
    name: row.name,
    location: row.location,
    start_time: row.starts_at,
    end_time: row.ends_at,
    point_value: null,
    event_type_id: null,
    attendance: attendanceFieldsOf({ others_invited: false }),
    // On from its start: an officer opens its check-in by hand.
    check_in_opens_minutes: 0,
    own: {
      color: councilEventEnd(row.name).color,
      asks: councilEventAsk(row),
    },
    ...eventTimingFieldsOf({}),
  };
}

const PLAIN: Omit<CalendarDrawn, "events"> = {
  picks: { ...DEFAULT_CALENDAR_PICKS, scope: "chapter" },
  types: [],
  tasks: [],
  birthdays: [],
  attendance: { invited: () => true, required: () => false },
};

export function useCouncilCalendarData({ enabled = true } = {}) {
  const query = useCouncilEvents({ enabled });
  const { data } = query;
  const events = useMemo(
    () =>
      (data ?? [])
        .map(calendarEventOf)
        .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time)),
    [data],
  );
  return {
    ...PLAIN,
    events,
    loading: data === undefined,
    failed: data === undefined && query.isError,
    error: query.error,
    retrying: query.isFetching,
    retry: () => void query.refetch(),
  };
}

export type CouncilCalendarData = ReturnType<typeof useCouncilCalendarData>;

export interface CouncilNext {
  /** The event, or `null` with none ahead. */
  row: EventRow | null;
  /** How many are here, once it is on and its check-in has opened. */
  here: string | null;
}

/**
 * The council's event that is on, or else its next one. `counted` also reads
 * who is at the one that is on, which lands with it.
 */
export function useCouncilNext({
  enabled = true,
  counted = false,
}: { enabled?: boolean; counted?: boolean } = {}): CouncilNext & {
  state: ReadsState;
} {
  const events = useCouncilEvents({ enabled });
  const data = useCouncilCalendarData({ enabled });
  const now = useNowDate();
  const { days } = useCalendarSchedule(data, now, localIsoDate(now));
  const row =
    days
      .flatMap((day) => day.rows)
      .find((each): each is EventRow => each.kind === "event" && each.next) ??
    null;
  const event = useCouncilEvent(counted && row?.on ? row.event.id : null);
  const state = enabled
    ? readsState(row?.on && counted ? [events, event] : [events])
    : "in";
  // An event going on is counted from then, under a page already drawn.
  const coming = useFirstHold(
    state === "coming",
    useActiveChapterId() ?? undefined,
  );
  return {
    state: state === "coming" && !coming ? "in" : state,
    row: enabled ? row : null,
    here: event.data?.check_in_used
      ? COUNCIL_EVENT_WORDS.hereCount(
          councilCount(councilEventTotal(event.data)),
        )
      : null,
  };
}

/** Its day, which nothing round it says while it is ahead. */
const dayAhead = ({ on, event }: EventRow, now: Date) =>
  on ? undefined : (formatDayHeading(event.start_time, now) ?? undefined);

/** The event at the top of the council's page: who is here once it is on. */
export function councilNextTicket(
  row: EventRow,
  here: string | null,
  now: Date,
) {
  const ticket = {
    ...eventTicket(row),
    day: dayAhead(row, now),
    ...(here && { place: cardFacts(row.event.location, here) }),
  };
  return {
    ticket,
    label: cardWords(ticket.day, eventTicketLabel(row), here),
  };
}

/** The same in web's sidebar, whose ticket is small. */
export function councilNextSmallTicket(row: EventRow, now: Date) {
  const { time, title, color, picture } = eventTicket(row);
  const place = cardFacts(
    row.on
      ? CHANNELS_HOME_WORDS.until(formatTimeOfDay(new Date(row.event.end_time)))
      : dayAhead(row, now),
    row.event.location,
  );
  return {
    ticket: { time, title, color, picture, place },
    label: cardWords(title, time, place),
  };
}

const cardWords = (...words: (string | null | undefined)[]) =>
  words.filter(Boolean).join(", ");
