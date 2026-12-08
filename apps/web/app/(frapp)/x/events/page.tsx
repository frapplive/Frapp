import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarPage } from "@/frapp/calendar/calendar-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/events";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Calendar in the new Frapp (Stage 3A, #6451: Schedule #7002, Month #7003).
 * Served at `/events` to an account previewing the new app. The page reads
 * its address (`?day=`), so it waits inside a Suspense boundary.
 */
export default function NewFrappEventsPage() {
  return (
    <Suspense>
      <CalendarPage />
    </Suspense>
  );
}
