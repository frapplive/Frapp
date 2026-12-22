import type { Logger } from '@nestjs/common';
import { TaskStatus, type Task } from '#domain/entities/task.entity';
import { isTaskPastDue, taskDisplayStatus } from '#domain/utils/task-read';
import { localDateIn } from '#domain/utils/zoned-time';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import type { NotificationService } from './notification.service';
import { DEFAULT_PUSH_TIME_ZONE } from './push-copy';

/** What a task must carry to be judged by its assignee's day. */
type ClockedTask = Pick<Task, 'assignee_id' | 'status' | 'due_date' | 'due_at'>;

/** Whether each task it was read for is overdue, at one moment. */
export interface TaskClock {
  isPastDue(task: ClockedTask): boolean;
  /** `OVERDUE` for an open task past its due, else the stored status. */
  statusOf(task: ClockedTask): TaskStatus;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether zones disagree about this task right now. Every zone's date is
 * within a day of UTC's, so only an open task due by day, on UTC's today or
 * yesterday, can be over in one place and not in another.
 */
function dependsOnZone(task: ClockedTask, now: Date): boolean {
  if (task.status === TaskStatus.COMPLETED || task.due_at || !task.due_date) {
    return false;
  }
  const day = task.due_date.slice(0, 10);
  return (
    day === now.toISOString().slice(0, 10) ||
    day === new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10)
  );
}

/**
 * Reads the days `tasks` are judged by (#8008): a task due on a day is
 * overdue once that day ends for its **assignee**, whoever is looking, so each
 * copy of a task for several people goes by its own member's zone. The zone is
 * the one the overdue sweep uses (`timeZonesFor`), with the same stand-in for
 * a member who has none, so a task never reads overdue in one and not the
 * other.
 *
 * The zones are read only when a task's answer depends on them. A failed read
 * is reported and costs the zones, never the tasks: everyone then goes by the
 * stand-in.
 */
export async function readTaskClock(
  notifications: Pick<NotificationService, 'timeZonesFor'>,
  logger: Logger,
  tasks: readonly ClockedTask[],
  now: Date = new Date(),
): Promise<TaskClock> {
  const assignees = [
    ...new Set(
      tasks
        .filter((task) => dependsOnZone(task, now))
        .map((task) => task.assignee_id),
    ),
  ];
  let zones = new Map<string, string | null>();
  if (assignees.length > 0) {
    try {
      zones = await notifications.timeZonesFor(assignees);
    } catch (error) {
      reportCaughtFailure(logger, {
        level: 'warning',
        site: 'task-clock-zones',
        message: `task clock: time zones of ${assignees.length} assignee(s) could not be read`,
        error,
      });
    }
  }
  // One date per zone, however many tasks.
  const dates = new Map<string, string>();
  const todayOf = (userId: string): string => {
    const zone = zones.get(userId) ?? DEFAULT_PUSH_TIME_ZONE;
    let date = dates.get(zone);
    if (date === undefined) {
      date = localDateIn(now, zone);
      dates.set(zone, date);
    }
    return date;
  };
  return {
    isPastDue: (task) => isTaskPastDue(task, now, todayOf(task.assignee_id)),
    statusOf: (task) => taskDisplayStatus(task, now, todayOf(task.assignee_id)),
  };
}
