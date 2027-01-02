import type { TaskViewScope } from "@repo/hooks/calendar-task-view";
import {
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
  tasksWebHref,
} from "@repo/validation";
import { PLACE_PATHS } from "../shell/pages";

const P = WEB_ADDRESS_PARAMS.events;

/** What `?view=` names: Calendar's Tasks page. */
export const CALENDAR_TASKS_VIEW = "tasks";

/** `/events?view=tasks`: Calendar's Tasks page (3A5, #7004). */
export const CALENDAR_TASKS_PATH = `${PLACE_PATHS.calendar}?${P.view}=${CALENDAR_TASKS_VIEW}`;

/** `/events?view=tasks&whose=<scope>`: the Tasks page on that scope. */
export function calendarTasksPath(whose: TaskViewScope): string {
  return tasksWebHref(whose);
}

/**
 * The posting the Tasks page highlights in Up for grabs
 * (`?posting=<id>`, #7713).
 */
export const CALENDAR_POSTING_PARAM = "posting";

/**
 * `/events?view=tasks&whose=chapter&posting=<id>`: the Tasks page on
 * All, where every posting up for grabs is listed, with that one
 * scrolled to and held (#7713).
 */
export function calendarPostingPath(postingId: string): string {
  return `${calendarTasksPath("chapter")}&${CALENDAR_POSTING_PARAM}=${encodeURIComponent(postingId)}`;
}

/** `/events?task=<id>`: a task (3A8, #7007). */
export function taskPagePath(taskId: string): string {
  return `${PLACE_PATHS.calendar}?${P.task}=${encodeURIComponent(taskId)}`;
}

/**
 * `/events?new=task`: New task, where `?new=1` is New event (3A9, #7008).
 * The one spelling, where `flip-map.js` sends the old `/activity?new=1`.
 */
export const NEW_TASK_INTENT = "task";

/** `/events?task=<id>&edit=1`: a task's Edit (3A9, #7008). */
export function taskEditPath(taskId: string): string {
  return `${taskPagePath(taskId)}&${P.edit}=1`;
}

/** `/events?view=tasks&posting=<id>&edit=1`: Edit on one up for grabs. */
export function postingEditPath(postingId: string): string {
  return `${calendarPostingPath(postingId)}&${P.edit}=1`;
}

/**
 * `/events?task=<id>&edit=1&who=1`: a task's Reassign (#8003), its Edit with
 * the people picker open.
 */
export function taskReassignPath(taskId: string): string {
  return `${taskEditPath(taskId)}&${P.who}=1`;
}

/** `/events?new=1&day=<day>`: New event on that day (3A9, #7008). */
export function newEventOnPath(day: string): string {
  return `${PLACE_PATHS.calendar}?${ONE_SHOT_ADDRESS_PARAMS.new}=1&${P.day}=${day}`;
}

/**
 * `/events?new=1&duplicate=<id>`: New event filled in from that event, an
 * event's Duplicate (#7897).
 */
export function duplicateEventPath(eventId: string): string {
  return `${PLACE_PATHS.calendar}?${ONE_SHOT_ADDRESS_PARAMS.new}=1&${P.duplicate}=${encodeURIComponent(eventId)}`;
}

/**
 * This time last year's Add to calendar or Create task (#7811):
 * `/events?new=1&suggestion=<id>` for an event, `?new=task&suggestion=<id>`
 * for a task, the form filled in from the suggestion.
 */
export function lastYearFormPath(
  what: "event" | "task",
  suggestionId: string,
): string {
  const intent = what === "task" ? NEW_TASK_INTENT : "1";
  return `${PLACE_PATHS.calendar}?${ONE_SHOT_ADDRESS_PARAMS.new}=${intent}&${P.suggestion}=${encodeURIComponent(suggestionId)}`;
}

/**
 * What a meeting's minutes fill a form in from, beside them: one of their
 * suggestions as a task or an event, `&minutes=<id>&suggestion=<id>`, or a
 * line of theirs as a task, `&minutes=<id>&item=<index>`.
 */
export function minutesFormPath(
  meetingId: string,
  from:
    | { what: "event" | "task"; suggestionId: string }
    | { what: "task"; item: number },
): string {
  const intent = from.what === "task" ? NEW_TASK_INTENT : "1";
  const filled =
    "item" in from
      ? `${P.item}=${from.item}`
      : `${P.suggestion}=${encodeURIComponent(from.suggestionId)}`;
  return `${PLACE_PATHS.calendar}?${ONE_SHOT_ADDRESS_PARAMS.new}=${intent}&${P.minutes}=${encodeURIComponent(meetingId)}&${filled}`;
}

/**
 * `/events?new=task&duplicate=<id>`: New task filled in from that task, a
 * task's Duplicate (#7897), as `duplicateEventPath` is an event's.
 */
export function duplicateTaskPath(taskId: string): string {
  return `${PLACE_PATHS.calendar}?${ONE_SHOT_ADDRESS_PARAMS.new}=${NEW_TASK_INTENT}&${P.duplicate}=${encodeURIComponent(taskId)}`;
}
