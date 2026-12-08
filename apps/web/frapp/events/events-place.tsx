"use client";

import { useSearchParams } from "next/navigation";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { PlaceholderPage } from "../shell/placeholder-page";
import { EventPage } from "./event-page";

/**
 * What `/events` shows in the new look: the event its address names
 * (`?event=<id>`), or Calendar, a placeholder until 3A3 (#7002) builds it.
 */
export function EventsPlace({ path }: { path: string }) {
  const eventId = useSearchParams().get(WEB_ADDRESS_PARAMS.events.event);
  return eventId ? (
    // A new event starts its page afresh: no dialog or filter carries over.
    <EventPage key={eventId} eventId={eventId} />
  ) : (
    <PlaceholderPage path={path} />
  );
}
