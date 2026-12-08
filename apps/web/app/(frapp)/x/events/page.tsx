import type { Metadata } from "next";
import { Suspense } from "react";
import { EventsPlace } from "@/frapp/events/events-place";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/events";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Calendar in the new Frapp (Stage 3, #6451), served at `/events` to an
 * account previewing the new app: an event's page when the address names
 * one (`?event=<id>`, 3A6 #7005), else Calendar's placeholder until 3A3
 * builds it. The page reads its address, so it waits inside a Suspense
 * boundary.
 */
export default function NewFrappEventsPage() {
  return (
    <Suspense>
      <EventsPlace path={PATH} />
    </Suspense>
  );
}
