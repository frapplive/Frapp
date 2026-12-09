import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { PLACE_PATHS } from "../shell/pages";

const P = WEB_ADDRESS_PARAMS.events;

/** The view `?view=` names in Calendar: only Tasks has an address. */
export const CALENDAR_TASKS_VIEW = "tasks";

/** `/events?view=tasks`: Calendar's Tasks view (3A5, #7004). */
export const CALENDAR_TASKS_PATH = `${PLACE_PATHS.calendar}?${P.view}=${CALENDAR_TASKS_VIEW}`;

/** `/events?task=<id>`: a task's page in Calendar (3A8, #7007). */
export function taskPagePath(taskId: string): string {
  return `${PLACE_PATHS.calendar}?${P.task}=${encodeURIComponent(taskId)}`;
}

/**
 * `/events?new=task`: New task, where `?new=1` is New event (3A9, #7008).
 * The one spelling, which `preview.js` routes `/activity?new=1` to.
 */
export { NEW_TASK_INTENT } from "../preview";

/** `/events?task=<id>&edit=1`: a task's Edit (3A9, #7008). */
export function taskEditPath(taskId: string): string {
  return `${taskPagePath(taskId)}&${P.edit}=1`;
}

/** `/events?new=1&day=<day>`: New event on that day (3A9, #7008). */
export function newEventOnPath(day: string): string {
  return `${PLACE_PATHS.calendar}?${ONE_SHOT_ADDRESS_PARAMS.new}=1&${P.day}=${day}`;
}
