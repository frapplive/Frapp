import { WEB_ADDRESS_PARAMS } from "@repo/validation";
export const TASKS_TASK_PARAM = WEB_ADDRESS_PARAMS.activity.task;

/** `?view=everyone`: Activity opens on Everyone's (`activity-page.tsx`). */
export const ACTIVITY_VIEW_PARAM = WEB_ADDRESS_PARAMS.activity.view;
export const EVERYONES_VIEW = "everyone";

/** `/activity?task=<id>`: that task (or its group) open in the task panel. */
export function tasksTaskLink(taskId: string): string {
  const params = new URLSearchParams({ [TASKS_TASK_PARAM]: taskId });
  return `/activity?${params.toString()}`;
}

/** `/activity?view=everyone`: the chapter's tasks, for whoever is offered them. */
export function everyonesTasksLink(): string {
  const params = new URLSearchParams({ [ACTIVITY_VIEW_PARAM]: EVERYONES_VIEW });
  return `/activity?${params.toString()}`;
}
