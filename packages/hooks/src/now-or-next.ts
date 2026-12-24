"use client";

import { useMemo } from "react";
import {
  formatEventRelativeWhen,
  formatEventWhenOr,
  formatTimeOfDay,
  parseInstant,
} from "@repo/formatting";
import {
  CHANNELS_HOME_WORDS,
  eventOnAt,
  eventTimingFieldsOf,
} from "@repo/validation";
import { readsState, type ReadsState } from "./first-try";
import {
  nextVisit,
  visitNowWords,
  visitsOnNow,
  visitUpNextLine,
  type CouncilVisit,
  type VisitCouncil,
} from "./council-visits";
import { records } from "./narrow";
import { formatEventTime, selectNextEvent, type UpNextEvent } from "./up-next";
import {
  useCouncilVisits,
  useManagesCouncilVisits,
} from "./use-council-visits";
import { useEvents } from "./use-events";
import { eventsOnNow, useEventsNow, type EventNow } from "./use-events-now";
import { useKeptShell, useWhileOut } from "./kept-shell";
import { useNowDate } from "./use-now";

/** An event that is on, as its row in Now says it. */
export interface NowRow {
  eventId: string;
  title: string;
  /** "Until 8:30 PM", drawn in green. */
  until: string;
  /** The member's own mark once it is taken, else where the event is. */
  rest: string | null;
  /** `rest` in web's narrower sidebar, where the mark's time would be cut. */
  narrowRest: string | null;
  /** Whose it is, for a council's event (#8909); `null` for the chapter's. */
  council: VisitCouncil | null;
}

/** An event ahead: "Tomorrow 5:00 PM · Chapter house". */
export interface NextRow {
  eventId: string;
  title: string;
  meta: string;
  council: VisitCouncil | null;
}

/**
 * The first section over the channel list, on both apps (#8304): Now while
 * something is on, a row for each event, else Up next with the chapter's next
 * event and its council's, soonest first, else nothing.
 */
export type NowOrNext =
  { kind: "now"; rows: NowRow[] } | { kind: "next"; rows: NextRow[] };

/** The council's events, and whether the viewer picks who goes to them. */
export interface VisitsAhead {
  visits: readonly CouncilVisit[] | undefined;
  manages: boolean;
}

function clock(instant: string): string {
  const at = parseInstant(instant);
  return at ? formatTimeOfDay(at) : "";
}

/** One event under way, in words. */
export function nowRow(event: EventNow): NowRow {
  const marked = event.checked_in === true;
  const place = event.location?.trim() || null;
  return {
    eventId: event.id,
    title: event.name,
    until: CHANNELS_HOME_WORDS.until(clock(event.end_time)),
    rest: marked
      ? CHANNELS_HOME_WORDS.checkedIn(
          event.checked_in_at ? clock(event.checked_in_at) : null,
        )
      : place,
    narrowRest: marked ? CHANNELS_HOME_WORDS.checkedIn(null) : place,
    council: null,
  };
}

/** Now or Up next from what was read; `null` when there is neither. */
export function nowOrNext(
  onNow: readonly EventNow[] | undefined,
  events: unknown,
  now: Date,
  { visits, manages }: VisitsAhead = { visits: undefined, manages: false },
): NowOrNext | null {
  const on = [
    ...eventsOnNow(onNow, now.getTime()).map(nowRow),
    ...visitsOnNow(visits, now, manages).map((visit) => ({
      eventId: visit.id,
      title: visit.name,
      ...visitNowWords(visit, clock),
      council: visit.council,
    })),
  ];
  if (on.length > 0) return { kind: "now", rows: on };
  const ahead: { at: number; row: NextRow }[] = [];
  const next = selectNextEvent(events, now);
  if (next) {
    ahead.push({
      at: parseInstant(next.start_time)?.getTime() ?? 0,
      row: nextRow(next, now),
    });
  }
  const visit = nextVisit(visits, now, manages);
  if (visit) {
    ahead.push({
      at: Date.parse(visit.starts_at),
      row: {
        eventId: visit.id,
        title: visit.name,
        meta: visitUpNextLine(visit, now),
        council: visit.council,
      },
    });
  }
  if (ahead.length === 0) return null;
  return {
    kind: "next",
    rows: ahead.sort((a, b) => a.at - b.at).map((entry) => entry.row),
  };
}

function nextRow(next: UpNextEvent, now: Date): NextRow {
  // A dated event by its day ("Tomorrow · All day"), never a midnight.
  const when = formatEventWhenOr(
    next,
    (start) => formatEventTime(start, now),
    (shape) => formatEventRelativeWhen(shape, now),
  );
  return {
    eventId: next.id,
    title: next.name,
    meta: [when, next.location].filter(Boolean).join(" · "),
    council: null,
  };
}

/** Where `useNowOrNext` stands with its reads, for the place it holds. */
export function useNowOrNextState({
  enabled = true,
}: { enabled?: boolean } = {}): ReadsState {
  const onNow = useEventsNow({ enabled });
  const events = useEvents({ enabled });
  // The council's events join when they land: they never hold the place.
  return enabled ? readsState([onNow, events]) : "in";
}

/** Whether one of these events is under way, by its own times. */
function anyOnNow(events: readonly unknown[], now: Date): boolean {
  return records(events).some((row) =>
    eventOnAt(
      row.start_time,
      row.end_time,
      0,
      now.getTime(),
      eventTimingFieldsOf(row),
    ),
  );
}

/**
 * `nowOrNext` over the chapter's events, moving with the clock: an event
 * takes the place as it starts and gives it back as it ends. Until what is on
 * is known it draws Up next from the events this device kept (#8691), and
 * `null` when it kept none or one of them is on now, so Up next never shows
 * for a moment over an event that is on. Pass `enabled: false` for a council, which has no events.
 */
export function useNowOrNext({
  enabled = true,
}: { enabled?: boolean } = {}): NowOrNext | null {
  const onNow = useEventsNow({ enabled });
  const eventsQuery = useEvents({ enabled });
  const { data: visits } = useCouncilVisits({ enabled });
  const manages = useManagesCouncilVisits({ enabled });
  const keptEvents = useKeptShell()?.events;
  const drawable = useWhileOut(eventsQuery, keptEvents);
  const events = eventsQuery.data ?? drawable;
  // Kept events drew it, so the live ones go on drawing it when they land
  // before what is on now does.
  const drawsAhead = Boolean(keptEvents);
  const now = useNowDate();
  const answered = onNow.data !== undefined || onNow.isError;
  return useMemo(() => {
    if (!enabled) return null;
    if (answered)
      return nowOrNext(onNow.data, events, now, { visits, manages });
    return drawsAhead && Array.isArray(events) && !anyOnNow(events, now)
      ? nowOrNext([], events, now)
      : null;
  }, [enabled, answered, onNow.data, events, drawsAhead, now, visits, manages]);
}
