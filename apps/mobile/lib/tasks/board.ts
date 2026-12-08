/**
 * The chapter's tasks grouped for Activity's Everyone's on the phone
 * (`selectEveryonesTasks`, #5948; the s08 board's My tasks until it folded
 * into Activity). Each row is `toTaskRow`'s (`@repo/hooks/task-page`), which
 * narrows `GET /v1/tasks` at the boundary.
 */

import { dayDelta } from "@repo/formatting";
import {
  rowSignedOffAutomatically,
  toTaskRow,
  type TaskRowModel,
} from "@repo/hooks/task-page";
import { records } from "@/lib/more/narrow";
import { daysSinceCompletion, parseTaskDate } from "./format";

/**
 * Days after **completion** that a finished task keeps its place on the board.
 *
 * Deliberately measured from `completed_at`, not from the due date. Keying it on
 * the deadline retires a task by how old its *deadline* is, so completing a
 * three-week-late task would drop the row in the same render as the tap that
 * closed it — the checkbox never filling, the row simply vanishing under the
 * member's finger, which reads as a delete rather than a completion.
 */
const COMPLETED_RETENTION_DAYS = 7;

/**
 * Days until this row is due, or `null` when it has no due date (#5761) or an
 * unreadable one. The row is still kept and sorted last rather than dropped,
 * because hiding a task the member owes is the worse failure.
 */
function dueInDays(row: TaskRowModel, now: Date): number | null {
  if (!row.dueDate) return null;
  const due = parseTaskDate(row.dueDate);
  return due ? dayDelta(now, due) : null;
}

/** A row paired with its due-day offset, computed once rather than per comparison. */
interface RankedRow {
  row: TaskRowModel;
  days: number | null;
}

/**
 * Rank inside a section: overdue first (most overdue leading), then open rows by
 * due date, then finished rows, then anything undateable.
 */
function compareRows(a: RankedRow, b: RankedRow): number {
  if (a.row.isDone !== b.row.isDone) return a.row.isDone ? 1 : -1;

  if (a.days === null || b.days === null) {
    if (a.days !== b.days) return a.days === null ? 1 : -1;
  } else if (a.days !== b.days) {
    return a.days - b.days;
  }

  // Ties break on title so the board does not reshuffle between renders of the
  // same data — two tasks due the same day is the ordinary case, not an edge.
  return a.row.title.localeCompare(b.row.title);
}

/**
 * Everyone's lanes on the phone (#5948 slice 3), in the order web's List
 * draws its status groups (`tasks-board.tsx` `LIST_STATUS_ORDER`): late
 * first, then To do, In progress, what waits on an officer's sign-off, and
 * what was confirmed in the last week.
 */
export const EVERYONES_TASK_LANES = [
  "overdue",
  "todo",
  "in_progress",
  "completed",
  "confirmed",
] as const;
export type EveryonesTaskLane = (typeof EVERYONES_TASK_LANES)[number];

export interface EveryonesTasks {
  lanes: Record<EveryonesTaskLane, TaskRowModel[]>;
  total: number;
}

/**
 * The chapter's tasks by status, for Activity's Everyone's view (#5948).
 *
 * Every row the viewer's read holds: a `tasks:manage` holder's read is the
 * chapter's whole board, and a member who follows tasks (#5473) reads their
 * own and the followed ones (`everyoneOffered`). A lane is the shown status
 * (the server's synthesized `OVERDUE` included); a finished task waits under
 * Completed until an officer confirms it (or it needed no sign-off), then
 * sits under Confirmed for `COMPLETED_RETENTION_DAYS`, as on My tasks.
 */
export function selectEveryonesTasks(data: unknown, now: Date): EveryonesTasks {
  const lanes: Record<EveryonesTaskLane, RankedRow[]> = {
    overdue: [],
    todo: [],
    in_progress: [],
    completed: [],
    confirmed: [],
  };
  for (const raw of records(data)) {
    const row = toTaskRow(raw);
    if (!row) continue;
    let lane: EveryonesTaskLane;
    if (row.isDone) {
      const confirmed = row.pointsAwarded || rowSignedOffAutomatically(row);
      if (confirmed) {
        const sinceDone = daysSinceCompletion(
          row.confirmedAt ?? row.completedAt,
          now,
        );
        if (sinceDone !== null && sinceDone > COMPLETED_RETENTION_DAYS) {
          continue;
        }
        lane = "confirmed";
      } else {
        lane = "completed";
      }
    } else if (row.isOverdue || row.displayStatus === "OVERDUE") {
      lane = "overdue";
    } else if (
      row.displayStatus === "IN_PROGRESS" ||
      row.storedStatus === "IN_PROGRESS"
    ) {
      lane = "in_progress";
    } else {
      lane = "todo";
    }
    lanes[lane].push({ row, days: dueInDays(row, now) });
  }
  const sorted = (rows: RankedRow[]) =>
    rows.sort(compareRows).map((entry) => entry.row);
  const out = {
    overdue: sorted(lanes.overdue),
    todo: sorted(lanes.todo),
    in_progress: sorted(lanes.in_progress),
    completed: sorted(lanes.completed),
    confirmed: sorted(lanes.confirmed),
  };
  return {
    lanes: out,
    total: EVERYONES_TASK_LANES.reduce((n, lane) => n + out[lane].length, 0),
  };
}
