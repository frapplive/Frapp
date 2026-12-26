import { eventTypeColorKeyOrNull } from "@repo/validation";
import {
  CALENDAR_WORDS,
  type RequiredMark,
  type ScheduleRow,
} from "./calendar-view";
import { eventPicture } from "./event-picture";

export type EventRow = Extract<ScheduleRow, { kind: "event" }>;

/** The label on an event's ticket: how it went, or that it is required. */
function labelOf(row: { mark: RequiredMark | null; required: boolean }) {
  if (row.mark) {
    const { status, word } = row.mark;
    const ink =
      status === "done" ? "good" : status === "absent" ? "bad" : "plain";
    return { word, ink } as const;
  }
  return row.required
    ? ({ word: CALENDAR_WORDS.required, ink: "bad" } as const)
    : undefined;
}

/**
 * What stands under the title. The big ticket has a line of its own for when
 * it ends; another says it here while it is on, and says its hours where there
 * is nothing else to say.
 */
function placeOf({ next, on, place, until, meta }: EventRow) {
  if (next || !until) return place;
  return on ? [until, place].filter(Boolean).join(" · ") : (place ?? meta);
}

/** An event's row as the ticket either app draws (`@repo/ui`'s `Ticket`). */
export function eventTicket(row: EventRow) {
  return {
    time: row.time,
    title: row.event.name,
    place: placeOf(row),
    until: row.until,
    color: row.color ?? "plain",
    picture: row.picture,
    next: row.next,
    over: row.over,
    label: labelOf(row),
  } as const;
}

/** The same said aloud, whole: its hours, and that it is on now. */
export function eventTicketLabel(row: EventRow): string {
  return [
    row.event.name,
    row.on && CALENDAR_WORDS.onNow,
    row.meta,
    labelOf(row)?.word,
  ]
    .filter(Boolean)
    .join(", ");
}

/** The end of an event's ticket, opened: its type's color and its picture. */
export const eventTicketEnd = (
  name: string,
  type: { name: string; color_key?: string | null } | null | undefined,
) =>
  ({
    color: eventTypeColorKeyOrNull(type?.color_key) ?? "plain",
    picture: eventPicture({ name, typeName: type?.name }),
  }) as const;
