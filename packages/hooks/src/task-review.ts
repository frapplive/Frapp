import { formatActedLabel } from "@repo/formatting";
import { taskNeedsSignOff } from "@repo/validation";
import type { LiveTask } from "./task-card";

/**
 * Whether a live task is waiting on an officer's sign-off: marked done and
 * not yet confirmed. The persisted status decides, since the display status
 * can read OVERDUE.
 */
export function isAwaitingReview(
  task: Pick<LiveTask, "confirmed_at"> & {
    status?: string | null;
    stored_status?: string | null;
    points_awarded?: boolean | null;
  },
): boolean {
  const stored = task.stored_status ?? task.status;
  return stored === "COMPLETED" && !task.confirmed_at && !task.points_awarded;
}

/** Who is looking, for `taskAwaitsReview`. */
export interface TaskReviewer {
  viewerId: string | null;
  /** `tasks:manage`, read with `can`, so an owner's `*` counts. */
  canManage: boolean;
}

/**
 * Whether a task waits on this viewer's sign-off (#5492, #5513): awaiting
 * review (`isAwaitingReview`: marked done, not confirmed or paid), needing a
 * sign-off (`taskNeedsSignOff`: points or proof), held by someone else (the
 * API refuses a self-confirm), and the viewer holds `tasks:manage`. The
 * phone's task screen and long-press menu offer Confirm by it.
 */
export function taskAwaitsReview(
  task: {
    assignee_id: string | null;
    stored_status?: string | null;
    confirmed_at: string | null;
    points_awarded?: boolean | null;
    point_reward: number | null;
    proof_kind?: string | null;
  },
  reviewer: TaskReviewer,
): boolean {
  return (
    reviewer.canManage &&
    reviewer.viewerId !== null &&
    task.assignee_id !== reviewer.viewerId &&
    isAwaitingReview(task) &&
    taskNeedsSignOff(task)
  );
}

/**
 * Who marked a task done (#5732): `completed_by`, since an officer can mark
 * a member's task done for them, else the assignee, on a completion from
 * before the API kept it. Null when neither is known.
 */
export function taskCompletedBy(task: {
  completed_by?: string | null;
  assignee_id?: string | null;
}): string | null {
  return task.completed_by ?? task.assignee_id ?? null;
}

/**
 * Who handed a task in, and when (#5732): the line both apps' task screens
 * draw under the title while it stands done, so the state is the first thing
 * read. "Moiz Steenhuis marked it done today at 12:05 AM", or "… marked it
 * done again …" on a resubmission after a send-back. No line while the task
 * is open, which a take-back makes it again.
 *
 * Who is `completed_by` (an officer can mark a member's task done for them),
 * else the assignee, for a completion from before the API kept it. `nameOf`
 * names the viewer as they want to be named in a sentence ("You").
 */
export function taskHandedInLine(
  task: {
    status?: string | null;
    stored_status?: string | null;
    completed_at: string | null;
    completed_by?: string | null;
    assignee_id?: string | null;
    sent_back_at?: string | null;
  },
  nameOf: (userId: string) => string,
  now: Date = new Date(),
): string | null {
  const stored = task.stored_status ?? task.status;
  if (stored !== "COMPLETED" || !task.completed_at) return null;
  const who = taskCompletedBy(task);
  const name = who ? nameOf(who) : "Someone";
  // It opens the line: "you" from an in-sentence `nameOf` reads "You".
  const subject = name.charAt(0).toUpperCase() + name.slice(1);
  const verb = task.sent_back_at ? "marked it done again" : "marked it done";
  return formatActedLabel(`${subject} ${verb}`, task.completed_at, now);
}
