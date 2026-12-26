import { cardFacts } from "@repo/chat-core/card-lines";
import {
  formatEventDay,
  formatEventStart,
  type EventWhenFields,
} from "@repo/formatting";
import {
  EVENT_TENTATIVE_LABEL,
  eventTypeColorKeyOrNull,
} from "@repo/validation";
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

/**
 * One event with nothing round it that says its day: posted in a
 * conversation, or suggested in one. The ticket says the whole day, and
 * `says` stands with its place.
 */
export function eventOwnTicket(
  event: EventWhenFields & {
    name: string;
    location?: string | null;
    is_tentative?: boolean;
  },
  {
    color,
    required = false,
    before,
    after,
  }: {
    /** Its type's color, as the type keeps it. */
    color: string | null | undefined;
    /** Required of whoever is looking. */
    required?: boolean;
    /** What stands before its place, and after it. */
    before?: string | null;
    after?: string | null;
  },
  now: Date,
) {
  const tentative = !!event.is_tentative && EVENT_TENTATIVE_LABEL;
  return {
    time: formatEventStart(event),
    title: event.name,
    day: formatEventDay(event, now) ?? undefined,
    place:
      cardFacts(required && tentative, before, event.location?.trim(), after) ||
      undefined,
    color: eventTypeColorKeyOrNull(color) ?? ("plain" as const),
    label: required
      ? ({ word: CALENDAR_WORDS.required, ink: "bad" } as const)
      : tentative
        ? ({ word: tentative, ink: "plain" } as const)
        : undefined,
  };
}

export type EventOwnTicket = ReturnType<typeof eventOwnTicket>;

/** The same said aloud: "Formal, Friday, December 4, 7 PM, Hilton". */
export const eventOwnTicketLabel = ({
  title,
  day,
  time,
  place,
  label,
}: EventOwnTicket): string =>
  [title, day, time, place, label?.word].filter(Boolean).join(", ");
