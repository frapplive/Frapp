"use client";

import { formatDayStub, formatEventStubWhen } from "@repo/formatting";
import type { TicketColour } from "@repo/theme/paper";
import { meetingDayLabel } from "@repo/validation";
import { useEventTypeColours } from "./use-event-types";
import { useMeetings, type MeetingMinutes } from "./use-meetings";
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

export function minutesTicketOf(
  meeting: MeetingMinutes,
  color: TicketColour,
  now: Date,
): MinutesTicket {
  const at = meeting.event_start_time;
  return {
    color,
    name: meeting.event_name,
    day: meeting.event_id ? formatDayStub(at) : null,
    when: meeting.event_id
      ? formatEventStubWhen({ start_time: at }, now)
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
  const typeId = rows?.find(({ id }) => id === meeting.id)?.event_type_id;
  return minutesTicketOf(
    meeting,
    eventId ? colourOf(typeId) : "plain",
    new Date(useNow()),
  );
}
