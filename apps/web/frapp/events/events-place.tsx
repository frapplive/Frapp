"use client";

import { useSearchParams } from "next/navigation";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { CalendarPage } from "../calendar/calendar-page";
import { TaskPage } from "../tasks/task-page";
import { EventPage } from "./event-page";
import { TakeAttendance } from "./take-attendance";

/**
 * What `/events` shows in the new look: the event its address names
 * (`?event=<id>`), its Take / Edit attendance (`&attend=1`), the task it
 * names (`?task=<id>`, 3A8 #7007), or Calendar (Schedule #7002, Month #7003,
 * Tasks #7004).
 */
export function EventsPlace() {
  const params = useSearchParams();
  const eventId = params.get(WEB_ADDRESS_PARAMS.events.event);
  const taskId = params.get(WEB_ADDRESS_PARAMS.events.task);
  if (eventId) {
    // Take / Edit attendance over the event (3A7, #7006): `&attend=1`.
    if (params.get(WEB_ADDRESS_PARAMS.events.attend) !== null) {
      return <TakeAttendance key={eventId} eventId={eventId} />;
    }
    // A new event or task starts its page afresh: no dialog carries over.
    return <EventPage key={eventId} eventId={eventId} />;
  }
  if (taskId) return <TaskPage key={taskId} taskId={taskId} />;
  return <CalendarPage />;
}
