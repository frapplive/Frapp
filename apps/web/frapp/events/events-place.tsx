"use client";

import { useSearchParams } from "next/navigation";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { CalendarPage } from "../calendar/calendar-page";
import { TaskPage } from "../tasks/task-page";
import { EventPage } from "./event-page";

/**
 * What `/events` shows in the new look: the event its address names
 * (`?event=<id>`), the task it names (`?task=<id>`, 3A8 #7007), or Calendar
 * (Schedule #7002, Month #7003, Tasks #7004).
 */
export function EventsPlace() {
  const params = useSearchParams();
  const eventId = params.get(WEB_ADDRESS_PARAMS.events.event);
  const taskId = params.get(WEB_ADDRESS_PARAMS.events.task);
  // A new event or task starts its page afresh: no dialog carries over.
  if (eventId) return <EventPage key={eventId} eventId={eventId} />;
  if (taskId) return <TaskPage key={taskId} taskId={taskId} />;
  return <CalendarPage />;
}
