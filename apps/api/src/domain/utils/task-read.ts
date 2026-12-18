import { TaskStatus, type Task } from '../entities/task.entity';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The instant a task is due: its time when it has one, else the end of its
 * day (UTC), which is when `TaskService` starts calling it overdue. A task
 * with no due date (#5761) is due at `Infinity`: never overdue, never due
 * soon, and after every dated task in a sort.
 */
export function taskDueInstant(
  task: Pick<Task, 'due_date' | 'due_at'>,
): number {
  const dueAt = task.due_at ? Date.parse(task.due_at) : Number.NaN;
  if (!Number.isNaN(dueAt)) return dueAt;
  if (task.due_date === null) return Number.POSITIVE_INFINITY;
  return Date.parse(`${task.due_date}T00:00:00.000Z`) + DAY_MS;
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
 * The status a client renders: `OVERDUE` for an open task past its due. A
 * task with a time is past due from that minute; one without, from the day
 * after `due_date` (UTC), as it always was (#4003).
 */
export function taskDisplayStatus(
  task: Pick<Task, 'status' | 'due_date' | 'due_at'>,
  now: Date,
): TaskStatus {
  return (task.status === TaskStatus.TODO ||
    task.status === TaskStatus.IN_PROGRESS) &&
    taskDueInstant(task) <= now.getTime()
    ? TaskStatus.OVERDUE
    : task.status;
}
