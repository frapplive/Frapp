import { TaskStatus, type Task } from '../entities/task.entity';

/**
 * Whether a task is past its due: from the minute of its time when it has
 * one (#4003), else once its day is over where its assignee is (#8008).
 * `today` is the assignee's own date, `YYYY-MM-DD`. A task with no due date
 * (#5761) never is.
 */
export function isTaskPastDue(
  task: Pick<Task, 'due_date' | 'due_at'>,
  now: Date,
  today: string,
): boolean {
  const dueAt = task.due_at ? Date.parse(task.due_at) : Number.NaN;
  if (!Number.isNaN(dueAt)) return dueAt <= now.getTime();
  return task.due_date !== null && task.due_date.slice(0, 10) < today;
}

/**
 * Who may read a task, and the status a reader is shown: the one rule each,
 * for `TaskService` and the chat chip's `TaskMentionService` (#6485), which
 * can't reach `TaskService` (TaskModule imports ChatModule).
 */

/**
 * Whether a member may read a task (#5473): its assignee, a `tasks:manage`
 * holder (`isAdmin`), or someone in the tier, role or group that follows it.
 * `follows` is read only when the first two don't decide it, since it costs
 * a read of the member's roles and groups.
 */
export async function mayReadTask(
  task: Pick<Task, 'assignee_id' | 'followed_by'>,
  userId: string,
  isAdmin: boolean | (() => Promise<boolean>),
  follows: () => Promise<readonly string[]>,
): Promise<boolean> {
  if (task.assignee_id === userId) return true;
  if (typeof isAdmin === 'boolean' ? isAdmin : await isAdmin()) return true;
  if (!task.followed_by) return false;
  return (await follows()).includes(task.followed_by);
}

/**
 * The status a client renders: `OVERDUE` for an open task past its due
 * ({@link isTaskPastDue}); `today` is its assignee's own date.
 */
export function taskDisplayStatus(
  task: Pick<Task, 'status' | 'due_date' | 'due_at'>,
  now: Date,
  today: string,
): TaskStatus {
  return (task.status === TaskStatus.TODO ||
    task.status === TaskStatus.IN_PROGRESS) &&
    isTaskPastDue(task, now, today)
    ? TaskStatus.OVERDUE
    : task.status;
}
