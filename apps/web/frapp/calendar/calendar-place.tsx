"use client";

import { useState } from "react";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useSearchParams } from "@repo/ui/web/page-move";
import { PLACE_PATHS } from "../shell/pages";
import { CALENDAR_TASKS_VIEW } from "../tasks/task-paths";
import { CalendarPage } from "./calendar-page";
import { TasksPage } from "./tasks-page";

/**
 * Calendar's two pages, at `/events`: its days, and Tasks (`?view=tasks`).
 * What is open over either (an event, a form) is a pane of the shell's
 * (`events/calendar-record.tsx`).
 */
export function CalendarPlace() {
  const params = useSearchParams();
  const query = params.toString();
  const tasks =
    params.get(WEB_ADDRESS_PARAMS.events.view) === CALENDAR_TASKS_VIEW;
  // The days as they were left, which Tasks goes back to.
  const [days, setDays] = useState<string>(PLACE_PATHS.calendar);
  const here = query
    ? `${PLACE_PATHS.calendar}?${query}`
    : PLACE_PATHS.calendar;
  if (!tasks && days !== here) setDays(here);
  return tasks ? <TasksPage days={days} /> : <CalendarPage />;
}
