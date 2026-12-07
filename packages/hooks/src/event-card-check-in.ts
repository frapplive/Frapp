import { parseInstant } from "@repo/formatting";
import {
  checkInOpenAt,
  eventTakesAttendance,
  type EventTimingFields,
} from "@repo/validation";
import { isCardReadMiss } from "./card-read-miss";

/**
 * Whether a chat event card offers check-in, judged by the event as it is now
 * rather than the card's creation-time snapshot (#3766).
 *
 * The card is an immutable copy of the event when it was posted. After an
 * officer moves the event or changes its check-in lead, the snapshot's window
 * disagrees with the one `AttendanceService.checkIn` enforces on the live row:
 * the card offers Check in while the server refuses it, or hides it while the
 * server would take it. So the card reads the event (`useEvent`, the read both
 * cards already make for the check-in zone) under
 * {@link eventCardLiveReadId}, and {@link eventCardCheckIn} gates Check in on
 * what it read. The card still shows its snapshot's name, time and place.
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

/** A chat event card's payload, as far as these rules read it. */
export interface EventCardCheckInCard extends EventCardCheckInFields {
  event_id: string;
}

/** The live event read, as far as these rules read it. */
export interface EventCardLiveRead {
  data?: EventCardCheckInFields;
  isError: boolean;
  error?: unknown;
}

/**
 * How long after the card's own end the card still reads the live event: a
 * week. An event moved later than that after its card was posted is judged
 * by the card alone, which by then offers nothing, and a channel's scrollback
 * of past event cards reads nothing for them.
 */
export const EVENT_CARD_LIVE_READ_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The event id a card reads its live event under, or `""` (no read) once the
 * card's own end is more than {@link EVENT_CARD_LIVE_READ_MS} ago, for a card
 * whose payload didn't read, or when `enabled` is false (the chapter has
 * Events off, so the server refuses a check-in either way).
 */
export function eventCardLiveReadId(
  card: EventCardCheckInCard | null,
  now: Date,
  enabled = true,
): string {
  if (!enabled || !card) return "";
  const end = parseInstant(card.end_time);
  if (!end) return "";
  return now.getTime() <= end.getTime() + EVENT_CARD_LIVE_READ_MS
    ? card.event_id
    : "";
}

/** Where a card's check-in window came from. */
export type EventCardCheckInSource = "live" | "snapshot" | "gone";

/**
 * A card's check-in window: the live event's once it has read, the card's
 * snapshot while that read is pending, off, or failed for a reason a retry
 * may clear, and none once the read says the event is gone or no longer the
 * viewer's to read (`isCardReadMiss`), since the server refuses a check-in
 * then.
 */
export function eventCardCheckIn(
  card: EventCardCheckInCard | null,
  live: EventCardLiveRead,
  now: Date,
): {
  fields: EventCardCheckInFields | null;
  source: EventCardCheckInSource;
  windowOpen: boolean;
} {
  const { fields, source } = !card
    ? { fields: null, source: "gone" as const }
    : live.data
      ? { fields: live.data, source: "live" as const }
      : live.isError && isCardReadMiss(live.error)
        ? { fields: null, source: "gone" as const }
        : { fields: card, source: "snapshot" as const };
  if (!fields || !eventTakesAttendance(fields)) {
    return { fields, source, windowOpen: false };
  }
  const start = parseInstant(fields.start_time);
  const end = parseInstant(fields.end_time);
  const windowOpen =
    !!start &&
    !!end &&
    checkInOpenAt(start, end, fields.check_in_opens_minutes, now.getTime());
  return { fields, source, windowOpen };
}
