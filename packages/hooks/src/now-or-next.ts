"use client";

import { useMemo } from "react";
import {
  formatDayHeading,
  formatEventRelativeWhen,
  formatEventStart,
  formatTimeOfDay,
  parseInstant,
} from "@repo/formatting";
import type { PictureName } from "@repo/theme/pictures";
import {
  CHANNELS_HOME_WORDS,
  eventIsDated,
  eventOnAt,
  eventTimingFieldsOf,
  eventTypeColorKeyOrNull,
  type EventTypeColorKey,
} from "@repo/validation";
import { eventPicture } from "./event-picture";
import { readsState, type ReadsState } from "./first-try";
import {
  nextVisit,
  visitsOnNow,
  visitWho,
  type CouncilVisit,
  type VisitCouncil,
} from "./council-visits";
import { records } from "./narrow";
import { selectNextEvent, type UpNextEvent } from "./up-next";
import {
  useCouncilVisits,
  useManagesCouncilVisits,
} from "./use-council-visits";
import { useEventTypes, type EventType } from "./use-event-types";
import { useEvents } from "./use-events";
import { eventsOnNow, useEventsNow, type EventNow } from "./use-events-now";
import { useKeptShell, useWhileOut } from "./kept-shell";
import { useNowDate } from "./use-now";

/** An event over the channel list, as the ticket either app draws. */
export interface HomeEventRow {
  eventId: string;
  title: string;
  /** What its stub says: "7:00 PM", "All day". */
  time: string;
  /** "Until 8:30 PM · Great Hall" while it is on, "Tomorrow · Library" before. */
  place: string;
  picture: PictureName;
  color: EventTypeColorKey | "plain";
  /** The member's own mark on one that is on, once it is taken. */
  marked: boolean;
  /** Whose it is, for a council's event (#8909); `null` for the chapter's. */
  council: VisitCouncil | null;
}

/**
 * The first section over the channel list, on both apps (#8304): Now while
 * something is on, a row for each event, else Up next with the chapter's next
 * event and its council's, soonest first, else nothing.
 */
export interface NowOrNext {
  kind: "now" | "next";
  rows: HomeEventRow[];
}

/** The council's events, and whether the viewer picks who goes to them. */
export interface VisitsAhead {
  visits: readonly CouncilVisit[] | undefined;
  manages: boolean;
}

/** The chapter's event types, for the color of each event's own. */
type Types = readonly EventType[] | undefined;

function clock(instant: string): string {
  const at = parseInstant(instant);
  return at ? formatTimeOfDay(at) : "";
}

const said = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(" · ");

/** What a chapter's event is drawn with: its kind's picture and color. */
function drawnAs(
  event: { name: string; event_type_id: string | null },
  types: Types,
) {
  const type = types?.find(({ id }) => id === event.event_type_id);
  return {
    picture: eventPicture({ name: event.name, typeName: type?.name }),
    color: eventTypeColorKeyOrNull(type?.color_key) ?? ("plain" as const),
  };
}

/** One event under way. */
function nowRow(event: EventNow, types: Types): HomeEventRow {
  return {
    eventId: event.id,
    title: event.name,
    time: formatEventStart(event),
    place: said(
      CHANNELS_HOME_WORDS.until(clock(event.end_time)),
      event.location?.trim(),
    ),
    ...drawnAs(event, types),
    marked: event.checked_in === true,
    council: null,
  };
}

/** The chapter's next event, its day in words. */
function nextRow(next: UpNextEvent, types: Types, now: Date): HomeEventRow {
  // A dated event by its days ("Friday", "June 3 – June 5"); its stub has the
  // "All day".
  const day = eventIsDated(next)
    ? formatEventRelativeWhen(next, now)?.split(" · ")[0]
    : formatDayHeading(next.start_time, now);
  return {
    eventId: next.id,
    title: next.name,
    time: formatEventStart(next),
    place: said(day, next.location),
    ...drawnAs(next, types),
    marked: false,
    council: null,
  };
}

/** A council's event, on or ahead. */
function visitRow(visit: CouncilVisit, on: boolean, now: Date): HomeEventRow {
  return {
    eventId: visit.id,
    title: visit.name,
    time: clock(visit.starts_at),
    place: on
      ? said(
          CHANNELS_HOME_WORDS.until(clock(visit.ends_at)),
          visit.location?.trim(),
        )
      : said(formatDayHeading(visit.starts_at, now), visitWho(visit)),
    picture: eventPicture({ name: visit.name, council: true }),
    color: "plain",
    marked: on && visit.my_check_in_at !== null,
    council: visit.council,
  };
}

/** Now or Up next from what was read; `null` when there is neither. */
export function nowOrNext(
  onNow: readonly EventNow[] | undefined,
  events: unknown,
  now: Date,
  {
    visits,
    manages = false,
    types,
  }: Partial<VisitsAhead> & { types?: Types } = {},
): NowOrNext | null {
  const on = [
    ...eventsOnNow(onNow, now.getTime()).map((event) => nowRow(event, types)),
    ...visitsOnNow(visits, now, manages).map((visit) =>
      visitRow(visit, true, now),
    ),
  ];
  if (on.length > 0) return { kind: "now", rows: on };
  const next = selectNextEvent(events, now);
  const visit = nextVisit(visits, now, manages);
  const ahead = [
    next && { at: next.start_time, row: nextRow(next, types, now) },
    visit && { at: visit.starts_at, row: visitRow(visit, false, now) },
  ].filter((entry) => !!entry);
  if (ahead.length === 0) return null;
  const when = (at: string) => parseInstant(at)?.getTime() ?? 0;
  return {
    kind: "next",
    rows: ahead
      .sort((a, b) => when(a.at) - when(b.at))
      .map((entry) => entry.row),
  };
}

/**
 * A row as a ticket (`@repo/ui`'s `Ticket`). A council's says whose it is
 * before its place, by the letters on the council's mark.
 */
export function homeEventTicket(row: HomeEventRow) {
  const { time, title, picture, color, council } = row;
  return {
    time,
    title,
    place: said(council && (council.mark_text || council.name), row.place),
    picture,
    color,
    stamp: row.marked
      ? ({ word: CHANNELS_HOME_WORDS.checkedIn, ink: "good" } as const)
      : undefined,
  } as const;
}

/** The same said aloud. */
export function homeEventLabel(row: HomeEventRow): string {
  return [
    row.title,
    row.council?.name,
    row.time,
    row.place,
    row.marked && CHANNELS_HOME_WORDS.checkedIn,
  ]
    .filter(Boolean)
    .join(", ");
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
  // An event with none asks for none. The color joins once they land.
  const { data: types } = useEventTypes({
    enabled: enabled && records(events).some((row) => !!row.event_type_id),
  });
  const now = useNowDate();
  const answered = onNow.data !== undefined || onNow.isError;
  return useMemo(() => {
    if (!enabled) return null;
    if (answered)
      return nowOrNext(onNow.data, events, now, { visits, manages, types });
    return drawsAhead && Array.isArray(events) && !anyOnNow(events, now)
      ? nowOrNext([], events, now, { types })
      : null;
  }, [
    enabled,
    answered,
    onNow.data,
    events,
    drawsAhead,
    now,
    visits,
    manages,
    types,
  ]);
}
