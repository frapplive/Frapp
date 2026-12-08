import { WEB_ADDRESS_PARAMS } from "@repo/validation";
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
