"use client";

import { useSearchParams } from "next/navigation";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { CalendarPage } from "../calendar/calendar-page";
import { EventPage } from "./event-page";

/**
 * What `/events` shows in the new look: the event its address names
 * (`?event=<id>`), or Calendar (Schedule #7002, Month #7003).
 */
export function EventsPlace() {
  const eventId = useSearchParams().get(WEB_ADDRESS_PARAMS.events.event);
  return eventId ? (
    // A new event starts its page afresh: no dialog or filter carries over.
    <EventPage key={eventId} eventId={eventId} />
  ) : (
    <CalendarPage />
  );
}
