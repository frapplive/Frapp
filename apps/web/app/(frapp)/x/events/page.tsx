import type { Metadata } from "next";
import { Suspense } from "react";
import { EventsPlace } from "@/frapp/events/events-place";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/events";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Calendar in the new Frapp (Stage 3A, #6451), served at `/events` to an
 * account previewing the new app: an event's page when the address names
 * one (`?event=<id>`, 3A6 #7005), else Calendar (Schedule #7002, Month
 * #7003). The page reads its address (`?event=`, `?day=`), so it waits
 * inside a Suspense boundary.
 */
export default function NewFrappEventsPage() {
  return (
    <Suspense>
      <EventsPlace />
    </Suspense>
  );
}
