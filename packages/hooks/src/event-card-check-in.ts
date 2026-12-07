"use client";

import { useQuery } from "@tanstack/react-query";
import { parseInstant } from "@repo/formatting";
import {
  checkInOpenAt,
  eventTakesAttendance,
  type EventTimingFields,
} from "@repo/validation";
import { isCardReadMiss } from "./card-read-miss";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * Whether a chat event card offers check-in, judged by the event as it is now
 * rather than the card's creation-time snapshot (#3766).
 *
 * The card is an immutable copy of the event when it was posted. After an
 * officer moves the event or changes its check-in lead, the snapshot's window
 * disagrees with the one `AttendanceService.checkIn` enforces on the live row:
 * the card offers Check in while the server refuses it, or hides it while the
 * server would take it. So the card reads the event
 * ({@link useEventCardEvent}, which also tells it the check-in zone) under
 * {@link eventCardLiveReadId}, and {@link eventCardCheckIn} gates Check in on
 * what it read. An edit made after the card read the event reaches it on the
 * read's next refetch (30 s stale, on focus or remount); event edits push no
 * realtime change to other clients. The card still shows its snapshot's name, time and place.
 *
 * A role-limited event never gets a card, so the read can't reveal anything
 * the card didn't.
 */

/** The fields a card's check-in rule reads, snapshot or live. */
export interface EventCardCheckInFields extends EventTimingFields {
  start_time: string;
  end_time: string;
  check_in_opens_minutes?: unknown;
}

/**
 * Whether the event's check-in is open at `now`: never for one that takes no
 * attendance (on the calendar only, or time TBD, #6098), else its window
 * (`checkInOpenAt`, the rule the API enforces). The chat event cards and the
 * phone's event rows read it.
 */
export function checkInOpenFor(
  event: EventCardCheckInFields,
  now: Date,
): boolean {
  if (!eventTakesAttendance(event)) return false;
  const start = parseInstant(event.start_time);
  const end = parseInstant(event.end_time);
  return (
    !!start &&
    !!end &&
    checkInOpenAt(start, end, event.check_in_opens_minutes, now.getTime())
  );
}

/** A chat event card's payload, as far as these rules read it. */
export interface EventCardCheckInCard extends EventCardCheckInFields {
  event_id: string;
}

/**
 * The live event read, as far as these rules read it: `data` is `null` once
 * the read answered that the event is gone or not the viewer's to read.
 */
export interface EventCardLiveRead {
  data?: EventCardCheckInFields | null;
}

/**
 * How far either side of the card's own times the card reads the live event:
 * a week before its start to a week after its end. An event moved by more
 * than that after its card was posted is judged by the card alone; a channel
 * of past cards, or a semester of upcoming ones, reads nothing for them.
 */
export const EVENT_CARD_LIVE_READ_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The event id a card reads its live event under, or `""` (no read) outside
 * {@link EVENT_CARD_LIVE_READ_MS} of the card's own times, for a card whose
 * payload didn't read, or when `enabled` is false (the chapter has Events
 * off, so the server refuses a check-in either way).
 */
export function eventCardLiveReadId(
  card: EventCardCheckInCard | null,
  now: Date,
  enabled = true,
): string {
  if (!enabled || !card) return "";
  const start = parseInstant(card.start_time);
  const end = parseInstant(card.end_time);
  if (!start || !end) return "";
  const at = now.getTime();
  return at >= start.getTime() - EVENT_CARD_LIVE_READ_MS &&
    at <= end.getTime() + EVENT_CARD_LIVE_READ_MS
    ? card.event_id
    : "";
}

/**
 * A chat event card's read of its live event (`GET /v1/events/:id`). A miss
 * (`isCardReadMiss`: a 404 for an event deleted or no longer the viewer's, a
 * lasting 403) resolves to `null` rather than failing, as the rush and hours
 * cards' reads do, so a card for a deleted event is neither retried nor
 * reported, and a miss after an earlier good read replaces that read instead
 * of leaving it in place. Keyed under the event's own key, so an edit's
 * invalidation of `["events", chapterId]` reaches it.
 */
export function useEventCardEvent(id: string) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: ["events", chapterId, id, "card"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/events/{id}", {
        signal,
        params: { path: { id } },
      });
      if (error) {
        if (isCardReadMiss(error)) return null;
        throw error;
      }
      return data;
    },
    staleTime: 30_000,
    enabled: !!chapterId && !!id,
  });
}

/** Where a card's check-in window came from. */
export type EventCardCheckInSource = "live" | "snapshot" | "gone";

/**
 * A card's check-in window: the live event's once it has read, the card's
 * snapshot while that read is pending, off, or failed for a reason a retry
 * may clear (the tap's own refusal then explains itself), and none once the
 * read answered `null` (`useEventCardEvent`: the event is gone or no longer
 * the viewer's), since the server refuses a check-in then.
 *
 * `takesAttendance` is the same event's, so the card's points chip and
 * Can't make it? agree with its Check in; with the event gone it is the
 * snapshot's, for display.
 */
export function eventCardCheckIn(
  card: EventCardCheckInCard | null,
  live: EventCardLiveRead,
  now: Date,
): {
  fields: EventCardCheckInFields | null;
  source: EventCardCheckInSource;
  takesAttendance: boolean;
  windowOpen: boolean;
} {
  if (!card) {
    return {
      fields: null,
      source: "gone",
      takesAttendance: false,
      windowOpen: false,
    };
  }
  if (live.data === null) {
    return {
      fields: null,
      source: "gone",
      takesAttendance: eventTakesAttendance(card),
      windowOpen: false,
    };
  }
  const fields = live.data ?? card;
  return {
    fields,
    source: live.data ? "live" : "snapshot",
    takesAttendance: eventTakesAttendance(fields),
    windowOpen: checkInOpenFor(fields, now),
  };
}
