import { taskNeedsSignOff } from "@repo/validation";
import { pickFields } from "./kept-rows";
import { isAwaitingReview } from "./task-review";

/** What the Calendar reads of a task (`selectCalendarTasks`, `openTasksByMeeting`). */
export const KEPT_TASK_FIELDS = [
  "id",
  "title",
  "due_date",
  "due_at",
  "status",
  "stored_status",
  "sent_back_at",
  "confirmed_at",
  "points_awarded",
  "point_reward",
  "proof_kind",
  "assignee_id",
  "created_by",
  "group_id",
  "meeting_id",
] as const;

/**
 * A `GET /v1/tasks` answer cut to what the Calendar draws of it, for the copy
 * a device keeps (`kept-shell-parts.ts`): the member's own tasks still to do,
 * and the ones they gave while anyone has theirs left or to confirm, the
 * finished ones too, so "2 of 4 done" says the same before the live read lands. And what waits
 * on whoever confirms tasks, which the server sends only to them: its card
 * stands over the days, and arriving late would push them down. Undefined
 * when it isn't known whose they are.
 */
export function keptCalendarTasks(
  data: unknown,
  viewerUserId: string | null,
): unknown[] | undefined {
  if (!viewerUserId || !Array.isArray(data)) return undefined;
  const rows = (data as (Record<string, unknown> | null)[]).filter(
    (row) => row !== null && typeof row === "object",
  ) as Record<string, unknown>[];
  const own = (row: Record<string, unknown>) =>
    row.assignee_id === viewerUserId;
  const given = rows.filter(
    (row) => row.created_by === viewerUserId && !own(row),
  );
  const left = new Set(
    given
      .filter((row) => row.status !== "COMPLETED" || waitsOnManager(row))
      .map(givenTogether),
  );
  return rows
    .filter((row) =>
      own(row)
        ? row.status !== "COMPLETED"
        : (row.created_by === viewerUserId && left.has(givenTogether(row))) ||
          waitsOnManager(row),
    )
    .map((row) => ({
      ...pickFields(row, KEPT_TASK_FIELDS),
      // That they asked for more time, and not why.
      ...(asksForMoreTime(row) && {
        extension: pickFields(row.extension, KEPT_EXTENSION_FIELDS),
      }),
    }));
}

export const KEPT_EXTENSION_FIELDS = ["id", "status", "to_due_date"] as const;

const asksForMoreTime = (row: Record<string, unknown>) =>
  (row.extension as { status?: unknown } | null | undefined)?.status ===
  "pending";

/** A completion to confirm, or an ask for more time. */
const waitsOnManager = (row: Record<string, unknown>) => {
  const task = row as Parameters<typeof isAwaitingReview>[0] &
    Parameters<typeof taskNeedsSignOff>[0];
  return (
    asksForMoreTime(row) || (isAwaitingReview(task) && taskNeedsSignOff(task))
  );
};

/** One task handed to many, as the Calendar groups it (`selectCalendarTasks`): the same title at the same moment. */
function givenTogether(row: Record<string, unknown>): string {
  const title = typeof row.title === "string" ? row.title : "";
  return JSON.stringify([
    title.trim().toLowerCase(),
    row.due_date ?? null,
    row.due_at ?? null,
  ]);
}
