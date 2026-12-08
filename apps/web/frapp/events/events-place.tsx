"use client";

import { useSearchParams } from "next/navigation";
import { WEB_ADDRESS_PARAMS, isMinutesPart } from "@repo/validation";
import { CalendarPage } from "../calendar/calendar-page";
import { EventPage } from "./event-page";
import { MinutesPartPage } from "./minutes-part";

/**
 * What `/events` shows in the new look: a part of an event's minutes on its
 * own page (`&part=transcript`, #7287), the event its address names
 * (`?event=<id>`), or Calendar (Schedule #7002, Month #7003).
 */
export function EventsPlace() {
  const params = useSearchParams();
  const eventId = params.get(WEB_ADDRESS_PARAMS.events.event);
  const part = params.get(WEB_ADDRESS_PARAMS.events.part);
  if (eventId && isMinutesPart(part)) {
    return <MinutesPartPage key={`${eventId}-${part}`} eventId={eventId} part={part} />;
  }
  return eventId ? (
    // A new event starts its page afresh: no dialog or filter carries over.
    <EventPage key={eventId} eventId={eventId} />
  ) : (
    <CalendarPage />
  );
}
