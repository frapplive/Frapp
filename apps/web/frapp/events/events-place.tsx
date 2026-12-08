"use client";

import { useSearchParams } from "next/navigation";
import { WEB_ADDRESS_PARAMS, isMinutesPart } from "@repo/validation";
import { CalendarPage } from "../calendar/calendar-page";
import { MinutesEditorPage } from "../minutes/minutes-editor";
import { TaskPage } from "../tasks/task-page";
import { EventPage } from "./event-page";
import { MinutesPartPage } from "./minutes-part";
import { TakeAttendance } from "./take-attendance";

/**
 * What `/events` shows in the new look: minutes in the one-page editor
 * (`?minutes=<id>`, #7288), a part of an event's minutes on its own page
 * (`&part=transcript`, #7287), an event's Take / Edit attendance
 * (`&attend=1`, #7006), the event its address names (`?event=<id>`), the
 * task it names (`?task=<id>`, 3A8 #7007), or Calendar (Schedule #7002,
 * Month #7003, Tasks #7004).
 */
export function EventsPlace() {
  const params = useSearchParams();
  const eventId = params.get(WEB_ADDRESS_PARAMS.events.event);
  const part = params.get(WEB_ADDRESS_PARAMS.events.part);
  const minutesId = params.get(WEB_ADDRESS_PARAMS.events.minutes);
  const taskId = params.get(WEB_ADDRESS_PARAMS.events.task);
  if (minutesId) {
    // Other minutes start the page afresh: no typing carries over.
    return <MinutesEditorPage key={minutesId} meetingId={minutesId} />;
  }
  if (eventId) {
    if (isMinutesPart(part)) {
      return <MinutesPartPage key={`${eventId}-${part}`} eventId={eventId} part={part} />;
    }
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
