import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { PLACE_PATHS } from "../shell/pages";

const P = WEB_ADDRESS_PARAMS.events;

/** The view `?view=` names in Calendar: only Tasks has an address. */
export const CALENDAR_TASKS_VIEW = "tasks";

/** `/events?view=tasks`: Calendar's Tasks view (3A5, #7004). */
export const CALENDAR_TASKS_PATH = `${PLACE_PATHS.calendar}?${P.view}=${CALENDAR_TASKS_VIEW}`;

/**
 * The posting Calendar's Tasks view highlights in Up for grabs
 * (`?posting=<id>`, #7713): today's `/activity?posting=` in the new look.
 */
export const CALENDAR_POSTING_PARAM = "posting";

/**
 * `/events?view=tasks&whose=chapter&posting=<id>`: Calendar's Tasks view on
 * Whole chapter, where every posting up for grabs is listed, with that one
 * scrolled to and held (#7713).
 */
export function calendarPostingPath(postingId: string): string {
  return `${CALENDAR_TASKS_PATH}&${P.whose}=chapter&${CALENDAR_POSTING_PARAM}=${encodeURIComponent(postingId)}`;
}

/**
 * `/events?task=<id>`: a task's page in Calendar (3A8, #7007), beside the
 * list in a wide window (#8003).
 */
export function taskPagePath(taskId: string): string {
  return `${PLACE_PATHS.calendar}?${P.task}=${encodeURIComponent(taskId)}`;
}

/**
 * `/events?task=<id>&full=1`: a task's page on its own, the panel's expand
 * (#8003). Plain `taskPagePath` opens it beside Calendar's list.
 */
export function taskFullPagePath(taskId: string): string {
  return `${taskPagePath(taskId)}&${P.full}=1`;
}

/** `/events?task=<id>&full=1&edit=1`: Edit on the task's own page. */
export function taskFullEditPath(taskId: string): string {
  return `${taskFullPagePath(taskId)}&${P.edit}=1`;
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

/** `/events?new=task&day=<day>`: New task due on that day (#8480). */
export function newTaskOnPath(day: string): string {
  return `${PLACE_PATHS.calendar}?${ONE_SHOT_ADDRESS_PARAMS.new}=${NEW_TASK_INTENT}&${P.day}=${day}`;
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
 * `/events?new=task&duplicate=<id>`: New task filled in from that task, a
 * task's Duplicate (#7897), as `duplicateEventPath` is an event's.
 */
export function duplicateTaskPath(taskId: string): string {
  return `${PLACE_PATHS.calendar}?${ONE_SHOT_ADDRESS_PARAMS.new}=${NEW_TASK_INTENT}&${P.duplicate}=${encodeURIComponent(taskId)}`;
}
