"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  formatDayStub,
  formatEventStubWhen,
  type EventWhenFields,
} from "@repo/formatting";
import type { TicketColour } from "@repo/theme/paper";
import {
  MEETING_ENTRY_COPY,
  MINUTES_NOT_YET_COPY,
  MINUTES_START_COPY,
  likelyMeeting,
  eventIsDated,
  looksLikeHearing,
  meetingIsOn,
  type MeetingEventLike,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import { minutesOpening, type MinutesOpening } from "./resources-minutes";
import { MinutesStartError, useStartMinutes } from "./start-minutes";
import { useEventTypeColours, type EventTypeColours } from "./use-event-types";
import { useEvents } from "./use-events";
import { useMeetings, type MeetingSummary } from "./use-meetings";

/**
 * New minutes in the new look (cutover #7713): one list of the calendar's
 * recent meetings, and No meeting yet under them
 * (`spec/behavior/meetings.md` § Writing minutes by hand). The likely meeting
 * comes picked (the one on now, else the newest without minutes), so a
 * calendar meeting is one press of Write minutes. Each says where it stands
 * and nothing more. Worked out here once so web's
 * Resources pane and a phone twin read one list.
 */

/** How far back the list reaches: through a semester (#5219). */
const NEW_MINUTES_RECENT_DAYS = 120;
/** And forward: minutes started at the top of a meeting that hasn't begun. */
const NEW_MINUTES_AHEAD_HOURS = 24;
/** Rows shown before Show older. */
export const NEW_MINUTES_FIRST_ROWS = 5;

/** No meeting, beside the events' ids. */
export const NO_MEETING = "none";

export const NEW_MINUTES_WORDS = {
  ...MINUTES_START_COPY,
  write: MEETING_ENTRY_COPY.write,
  /** The quiet button on a ticket whose minutes this member can open. */
  open: MINUTES_NOT_YET_COPY.open,
  openLabel: (name: string) => `${MEETING_ENTRY_COPY.open} for ${name}`,
  showOlder: "Show older",
  loading: "Loading meetings",
  cantLoad: "Meetings didn't load",
  /** Back goes to the Minutes folder it opened over. */
  backTo: "Minutes",
} as const;

/** One meeting in the list. */
export type NewMinutesRow = {
  eventId: string;
  name: string;
  /** What its ticket's stub says. */
  day: { month: string; date: string };
  /** "Today at 7:00 PM", "Wednesday at 7:00 PM", or a dated event's day. */
  when: string;
  color: TicketColour;
  /** Minutes this member can already open on it: pressing opens them. */
  opening: MinutesOpening | null;
  /** The quiet word after its time: Has minutes, On now. */
  mark: string | null;
  /** Someone else's minutes the server said exist: shown, never picked. */
  taken: boolean;
};

type EventLike = MeetingEventLike &
  EventWhenFields & {
    calendar_only?: boolean | null;
    event_type_id?: string | null;
  };

/**
 * The list and its first pick, from `GET /v1/events` and `GET /v1/meetings`:
 * the recent meetings newest first (never one only on the calendar, #6098,
 * nor one that reads as a Standards hearing, which has no minutes here, #9005),
 * and the likely one's id or {@link NO_MEETING}. `taken` holds the events a
 * start found already had minutes this member can't read.
 */
export function newMinutesChoices({
  events,
  meetings,
  taken,
  now,
  colourOf,
}: {
  events: readonly unknown[];
  meetings: readonly Pick<MeetingSummary, "id" | "event_id" | "status">[];
  taken: ReadonlySet<string>;
  now: number;
  colourOf: EventTypeColours;
}): { rows: NewMinutesRow[]; likely: string } {
  const from = now - NEW_MINUTES_RECENT_DAYS * 86_400_000;
  const to = now + NEW_MINUTES_AHEAD_HOURS * 3_600_000;
  const recent = (events as EventLike[])
    .filter((event) => {
      if (!event?.id || typeof event.name !== "string") return false;
      if (event.calendar_only === true) return false;
      if (looksLikeHearing(event.name)) return false;
      const at = Date.parse(event.start_time ?? "");
      return at >= from && at <= to;
    })
    .sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
  const byEvent = new Map<
    string,
    Pick<MeetingSummary, "id" | "event_id" | "status">
  >();
  for (const meeting of meetings) {
    if (meeting.event_id) byEvent.set(meeting.event_id, meeting);
  }
  const onNow = recent.find((event) => meetingIsOn(event, now))?.id ?? null;
  const rows = recent.map((event): NewMinutesRow => {
    const meeting = byEvent.get(event.id);
    const isTaken = taken.has(event.id);
    return {
      eventId: event.id,
      name: event.name,
      day: formatDayStub(
        eventIsDated(event) ? event.start_date : event.start_time,
      ),
      when: formatEventStubWhen(event, new Date(now)) ?? "",
      color: colourOf(event.event_type_id),
      opening: meeting ? minutesOpening(meeting.id, meeting) : null,
      mark: isTaken
        ? NEW_MINUTES_WORDS.hasMinutes
        : onNow === event.id
          ? NEW_MINUTES_WORDS.onNow
          : null,
      taken: isTaken,
    };
  });
  const likely = likelyMeeting(
    recent,
    new Set([...byEvent.keys(), ...taken]),
    now,
  );
  return { rows, likely: likely?.id ?? NO_MEETING };
}

/** Which rows show: the first few, and the picked one wherever it sits. */
export function shownNewMinutesRows(
  rows: readonly NewMinutesRow[],
  picked: string,
  older: boolean,
): NewMinutesRow[] {
  if (older) return [...rows];
  return rows.filter(
    (row, index) => index < NEW_MINUTES_FIRST_ROWS || row.eventId === picked,
  );
}

/**
 * New minutes' reads and pick: the list once both reads are in, what is
 * picked (the member's own pick, else the likely one), and `markTaken` for a
 * start that found the meeting already had minutes.
 */
export function useNewMinutes(enabled = true) {
  const events = useEvents({ enabled });
  const meetings = useMeetings({ enabled });
  const { colourOf } = useEventTypeColours({ enabled });
  const [now] = useState(() => Date.now());
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const choices = useMemo(
    () =>
      events.data && meetings.data
        ? newMinutesChoices({
            events: events.data as unknown[],
            meetings: meetings.data,
            taken,
            now,
            colourOf,
          })
        : null,
    [events.data, meetings.data, taken, now, colourOf],
  );
  const failed = !choices && (events.isError || meetings.isError);
  return {
    rows: choices?.rows ?? null,
    picked: chosen ?? choices?.likely ?? NO_MEETING,
    pick: setChosen,
    failed,
    error: events.error ?? meetings.error ?? undefined,
    retrying: events.isFetching || meetings.isFetching,
    retry: () => {
      if (events.isError) void events.refetch();
      if (meetings.isError) void meetings.refetch();
    },
    markTaken: (eventId: string) => {
      setTaken((before) => new Set([...before, eventId]));
      // The pick now, not the one this render saw: the member may have
      // picked another while the start was in flight.
      setChosen((now) => (now === eventId ? null : now));
      void meetings.refetch();
    },
  };
}

/**
 * What New minutes' two screens do with a press, once for both (web's pane
 * over Resources, `frapp/resources/new-minutes.tsx`, and the phone's
 * screen, `frapp/minutes/new-minutes-screen.tsx`, #8191): each passes where
 * its app opens a thing, and draws the rest.
 *
 * - **Write minutes** starts them on the picked meeting, and No meeting yet
 *   with none (`write(NO_MEETING)`, `useStartMinutes`), and each hands the
 *   new minutes' id to `onStarted`. One start at a time. When the meetings
 *   didn't load, No meeting yet still starts some: it needs nothing from that
 *   read. Someone who started them
 *   meanwhile marks the row Has minutes. A refusal's line goes to `onFailed`.
 * - **A meeting** whose minutes this member can already read opens them
 *   (`onOpen`); one someone else has is not picked; any other is.
 * - **`unmet`**: Write minutes' reason to wait: the meetings are loading, or
 *   none is picked.
 */
export function useNewMinutesActions(
  choices: ReturnType<typeof useNewMinutes>,
  {
    onStarted,
    onOpen,
    onFailed,
  }: {
    onStarted: (minutesId: string) => void;
    onOpen: (opening: MinutesOpening) => void;
    onFailed: (line: string) => void;
  },
) {
  const minutes = useStartMinutes();
  const [starting, setStarting] = useState(false);
  // The latch a second press reads before the first one's render lands.
  const busy = useRef(false);
  const ready = choices.rows !== null || choices.failed;

  const write = useCallback(
    async (picked: string = choices.picked) => {
      if (busy.current || !ready) return;
      const row =
        picked === NO_MEETING
          ? null
          : choices.rows?.find((one) => one.eventId === picked);
      if (picked !== NO_MEETING && !row) return;
      busy.current = true;
      setStarting(true);
      try {
        const started = await minutes.start(
          row
            ? { kind: "event", event: { id: row.eventId, name: row.name } }
            : { kind: "none" },
        );
        onStarted(started.id);
      } catch (error) {
        if (error instanceof MinutesStartError && error.alreadyStarted && row) {
          choices.markTaken(row.eventId);
        }
        onFailed(
          error instanceof MinutesStartError ? error.message : errorCopy(error),
        );
        busy.current = false;
        setStarting(false);
      }
    },
    [ready, choices, minutes, onStarted, onFailed],
  );

  const pick = useCallback(
    (value: string) => {
      const row = choices.rows?.find((one) => one.eventId === value);
      // Minutes already open to this member are what they came for.
      if (row?.opening) {
        onOpen(row.opening);
        return;
      }
      if (row?.taken) return;
      choices.pick(value);
    },
    [choices, onOpen],
  );

  return {
    write,
    pick,
    starting,
    unmet: !ready
      ? NEW_MINUTES_WORDS.loading
      : choices.picked === NO_MEETING
        ? NEW_MINUTES_WORDS.pickFirst
        : null,
  };
}

/** A meeting's line under its name: "Sunday at 6:48 PM · On now". */
export function newMinutesRowMeta(row: NewMinutesRow): string {
  return row.mark ? `${row.when} · ${row.mark}` : row.when;
}
