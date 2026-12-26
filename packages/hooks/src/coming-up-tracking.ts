import { useMemo } from "react";
import type { EventWhenFields } from "@repo/formatting";
import {
  EVENT_CREATE_PERMISSIONS,
  canAll,
  comingUpTracking,
  isModuleEnabled,
  type ComingUpDateTracking,
  type ComingUpEventCandidate,
  type ComingUpTaskCandidate,
} from "@repo/validation";
import { useEvents } from "./use-events";
import { useTasks } from "./use-tasks";
import { useChatOnly } from "./chapter-gates";
import { useCurrentChapter } from "./use-chapters";
import { usePermissionList } from "./use-user";
import { useCanManageTasks } from "./use-meetings";

/** An event a date can be matched to, with what its ticket says. */
export type ComingUpEvent = ComingUpEventCandidate & {
  event_type_id: string | null;
  when: EventWhenFields;
};

/**
 * What already tracks each of a minutes' Coming up dates (#5672), for both
 * apps' tickets: the event on that day and the tasks made for it, read
 * from the events and tasks the viewer can already open, and what the
 * viewer may make from a date. Nothing is read while the minutes have no
 * dates.
 */
export function useComingUpTracking(
  dates: readonly { date: string; text: string }[],
): {
  tracking: ComingUpDateTracking<ComingUpEvent, ComingUpTaskCandidate>[];
  /**
   * The event and task create routes' own checks, module and grants, as the
   * quick actions gate them, so the menu never offers a form whose save is
   * refused: `POST /v1/events` needs the events module, `events:create` and
   * the controller's `members:view`; `POST /v1/tasks` the tasks module and
   * `tasks:manage` under the same `members:view`.
   */
  canCreateEvents: boolean;
  canManageTasks: boolean;
  /** The events and tasks have answered, so `tracking` is what the chapter has. */
  ready: boolean;
  /** The events or tasks couldn't be read, so `tracking` may miss what exists. */
  failed: boolean;
} {
  const enabled = dates.length > 0;
  const eventsQuery = useEvents({ enabled });
  const tasksQuery = useTasks({ enabled });
  const permissions = usePermissionList();
  const canManageTasks = useCanManageTasks();
  const modules = useCurrentChapter().data?.enabled_modules;
  const chatOnly = useChatOnly();
  const tracking = useMemo(
    () =>
      comingUpTracking(dates, {
        events: readComingUpEvents(eventsQuery.data),
        tasks: readComingUpTasks(tasksQuery.data),
      }),
    [dates, eventsQuery.data, tasksQuery.data],
  );
  return {
    tracking,
    canCreateEvents:
      !chatOnly &&
      isModuleEnabled(modules, "events") &&
      canAll(EVENT_CREATE_PERMISSIONS, permissions),
    canManageTasks,
    // Fetching, not pending: a read its own rule holds off (no chapter
    // scope) never answers, and must not hold the review forever.
    ready: !eventsQuery.isFetching && !tasksQuery.isFetching,
    failed: eventsQuery.isError || tasksQuery.isError,
  };
}

/**
 * The rows a date can be matched to, from reads typed loosely; a row missing
 * a field is skipped rather than trusted. Exported for its spec.
 */
export function readComingUpEvents(rows: unknown): ComingUpEvent[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: unknown) => {
    const r = (row ?? {}) as Record<string, unknown>;
    return typeof r.id === "string" &&
      typeof r.name === "string" &&
      typeof r.start_time === "string"
      ? [
          {
            id: r.id,
            name: r.name,
            start_time: r.start_time,
            event_type_id:
              typeof r.event_type_id === "string" ? r.event_type_id : null,
            when: r,
          },
        ]
      : [];
  });
}

export function readComingUpTasks(rows: unknown): ComingUpTaskCandidate[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: unknown) => {
    const r = (row ?? {}) as Record<string, unknown>;
    if (
      typeof r.id !== "string" ||
      typeof r.title !== "string" ||
      typeof r.due_date !== "string" ||
      typeof r.assignee_id !== "string"
    ) {
      return [];
    }
    return [
      {
        id: r.id,
        title: r.title,
        due_date: r.due_date,
        assignee_id: r.assignee_id,
        group_id: typeof r.group_id === "string" ? r.group_id : null,
      },
    ];
  });
}
