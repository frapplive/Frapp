import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarPlace } from "@/frapp/calendar/calendar-place";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/events";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Calendar in the new Frapp (Stage 3A, #6451), at `/events`: its days, or
 * Tasks. What its address opens over them (an event, a task, a form) the
 * shell draws (`frapp/shell/opens-as.ts`). The page reads its address, so it
 * waits inside a Suspense boundary.
 */
export default function NewFrappEventsPage() {
  return (
    <Suspense>
      <CalendarPlace />
    </Suspense>
  );
}
