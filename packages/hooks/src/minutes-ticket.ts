"use client";

import {
  formatDayStub,
  formatEventStubWhen,
  formatStubDay,
} from "@repo/formatting";
import type { TicketColour } from "@repo/theme/paper";
import { eventIsDated, meetingDayLabel } from "@repo/validation";
import { useEventTypeColours } from "./use-event-types";
import {
  useMeetings,
  type MeetingMinutes,
  type MeetingSummary,
} from "./use-meetings";
import { useNow } from "./use-now";

/** Minutes on a page of their own, as the ticket of the meeting they are of. */
export interface MinutesTicket {
  /** Its event's type's color; plain with no event. */
  color: TicketColour;
  name: string;
  /** Null with no event, where its stub has a calendar on it. */
  day: { month: string; date: string } | null;
  /**
   * Null on a draft with no event, whose own start is only when it was
   * begun. Posted minutes whose event was deleted keep the day it was on.
   */
  when: string | null;
}

type EventWhen = Pick<
  MeetingSummary,
  "event_timing" | "event_start_date" | "event_end_date"
>;

export function minutesTicketOf(
  meeting: MeetingMinutes,
  /** Its event's, from the list; without it only the day is said. */
  event: EventWhen | null | undefined,
  color: TicketColour,
  now: Date,
): MinutesTicket {
  const at = meeting.event_start_time;
  const when = event && {
    start_time: at,
    timing: event.event_timing ?? undefined,
    start_date: event.event_start_date,
    end_date: event.event_end_date,
  };
  return {
    color,
    name: meeting.event_name,
    day: meeting.event_id
      ? formatDayStub(when && eventIsDated(when) ? when.start_date : at)
      : null,
    when: meeting.event_id
      ? when
        ? formatEventStubWhen(when, now)
        : formatStubDay(at, now)
      : meeting.status === "posted"
        ? meetingDayLabel(at) || null
        : null,
  };
}

export function useMinutesTicket(meeting: MeetingMinutes): MinutesTicket {
  const eventId = meeting.event_id;
  const rows = useMeetings({
    eventId: eventId ?? undefined,
    enabled: !!eventId,
    fromList: true,
  }).data;
  const { colourOf } = useEventTypeColours({ enabled: !!eventId });
  const row = rows?.find(({ id }) => id === meeting.id);
  return minutesTicketOf(
    meeting,
    row,
    eventId ? colourOf(row?.event_type_id) : "plain",
    new Date(useNow()),
  );
}
