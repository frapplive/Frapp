import {
  formatDayStub,
  formatEventStubWhen,
  type EventWhenFields,
} from "@repo/formatting";
import { EVENT_PAGE_COPY, eventIsDated } from "@repo/validation";
import type { MinutesPeople } from "./event-minutes";
import type { EventPage } from "./event-page";

/** The most faces a ticket stacks beside how many came. */
const FACES = 4;

/**
 * An event once it is over, as its day's ticket (Paul, 2026-12-26): its
 * month and date on the stub, when it was, and who came. Null while it is
 * still to come or on, when it is a ticket with its picture (`EventTicket`).
 */
export function eventOver(
  page: Pick<
    Extract<EventPage, { status: "ready" }>,
    "event" | "phase" | "ticket" | "count" | "countComing" | "people" | "labels"
  >,
  /** Who came as the minutes have it, for a reader with no roster. */
  minutesPeople: MinutesPeople | null,
  now: Date,
) {
  if (page.phase !== "past") return null;
  const event: EventWhenFields & { location?: string | null } = page.event;
  const came =
    minutesPeople?.came ??
    (page.people?.kind === "roster"
      ? page.people.rows.filter((person) => person.came)
      : []);
  return {
    color: page.ticket.color,
    day: formatDayStub(
      eventIsDated(event) ? event.start_date : event.start_time,
    ),
    when: formatEventStubWhen(event, now),
    place: event.location?.trim() || null,
    count: page.countComing
      ? ("coming" as const)
      : (page.count?.words ??
        (came.length > 0 ? EVENT_PAGE_COPY.cameCount(came.length) : null)),
    faces: came.slice(0, FACES),
    labels: page.labels,
  };
}

export type EventOver = NonNullable<ReturnType<typeof eventOver>>;

/**
 * The way into who came, where People is a page of its own: how many did, or
 * a row of its own (`minutesPageRows`) where nothing says how many. `null`
 * while that is read, so no row is drawn only to go.
 */
export function peopleOpenFrom(over: EventOver | null): "count" | "row" | null {
  if (!over?.count) return "row";
  return over.count === "coming" ? null : "count";
}
