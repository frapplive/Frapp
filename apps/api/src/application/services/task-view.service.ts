import { Inject, Injectable, Logger } from '@nestjs/common';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import type { ITaskRepository } from '#domain/repositories/task.repository.interface';
import type {
  Task,
  TaskGroup,
  TaskGroupCopyState,
  TaskGroupSummary,
  TaskPhoto,
  TaskSeries,
  TaskSeriesSummary,
  TaskSubtask,
  TaskView,
} from '#domain/entities/task.entity';
import { TaskStatus } from '#domain/entities/task.entity';
import { type TaskGroupAudience } from '@repo/validation';
import { NotificationService } from './notification.service';
import { TaskAudienceService } from './task-audience.service';
import { readTaskClock, type TaskClock } from './task-clock';
import { extensionSummary } from '#domain/utils/task-extension';
import { followerNameIn } from './task-audience.service';

/**
 * Rewrite a task's status to the value clients should render.
 *
 * `stored_status` travels alongside it and always carries the persisted value.
 * It is not cosmetic: the transition table above is checked against the stored
 * status, and `OVERDUE` collapses `TODO` and `IN_PROGRESS` into one indistinct
 * value, so a client holding only `status` cannot tell which transition is
 * legal — and therefore cannot offer the assignee any action at all (#1051).
 */
export function toDisplayStatus<
  T extends Pick<Task, 'assignee_id' | 'status' | 'due_date' | 'due_at'>,
>(task: T, clock: TaskClock): T & { stored_status: TaskStatus } {
  return {
    ...task,
    status: clock.statusOf(task),
    stored_status: task.status,
  };
}

/** How a series repeats, as a task read carries it (#5119). */
function seriesSummaryOf(series: TaskSeries): TaskSeriesSummary {
  return {
    recurrence_rule: series.recurrence_rule,
    next_due_date: series.next_due_date,
    ended: series.ended_at !== null,
  };
}

/**
 * Each task with its photos (#4635): reference photos, then proof photos,
 * each in order.
 */
function withPhotoRows(tasks: TaskView[], photos: TaskPhoto[]): TaskView[] {
  const byTask = new Map<string, TaskPhoto[]>();
  for (const photo of photos) {
    const list = byTask.get(photo.task_id) ?? [];
    list.push(photo);
    byTask.set(photo.task_id, list);
  }
  const order = (photo: TaskPhoto) => (photo.kind === 'reference' ? 0 : 1);
  return tasks.map((task) => ({
    ...task,
    photos: (byTask.get(task.id) ?? []).sort(
      (a, b) => order(a) - order(b) || a.position - b.position,
    ),
  }));
}

/**
 * How far each group is, by group id (#4295 step 3): its copies counted,
 * done (marked done, confirmed or not) and confirmed. `names` holds the
 * live names of the roles, groups and tiers the groups went to.
 */
function summarizeGroups(
  groups: TaskGroup[],
  copies: Pick<Task, 'group_id' | 'status' | 'points_awarded'>[],
  names: ReadonlyMap<string, string>,
): Map<string, TaskGroupSummary> {
  const summaries = new Map<string, TaskGroupSummary>();
  for (const group of groups) {
    summaries.set(group.id, {
      id: group.id,
      audience: group.audience,
      target_id: group.target_id ?? null,
      // A role's or group's name as it reads now; the one it had when the
      // task was made once it's deleted (2026-11-18).
      target_name: group.target_id
        ? (names.get(group.target_id) ?? group.target_name ?? null)
        : null,
      total: 0,
      done: 0,
      confirmed: 0,
    });
  }
  for (const copy of copies) {
    const summary = copy.group_id ? summaries.get(copy.group_id) : undefined;
    if (!summary) continue;
    summary.total += 1;
    if (copy.status === TaskStatus.COMPLETED) summary.done += 1;
    if (copy.points_awarded) summary.confirmed += 1;
  }
  return summaries;
}

/**
 * Turns task rows into what a reader is given: the status by the assignee's
 * own day, and the subtasks, photos, series and group progress beside it.
 * Which tasks a member may read is {@link TaskReadService}'s.
 */
@Injectable()
export class TaskViewService {
  private readonly logger = new Logger(TaskViewService.name);

  constructor(
    @Inject(TASK_REPOSITORY) private readonly taskRepo: ITaskRepository,
    private readonly notificationService: NotificationService,
    private readonly audiences: TaskAudienceService,
  ) {}

  /**
   * The days `tasks` are judged overdue by, each its assignee's own (#8008,
   * `readTaskClock`).
   */
  clockFor(
    tasks: Parameters<typeof readTaskClock>[2],
    now?: Date,
  ): Promise<TaskClock> {
    return readTaskClock(this.notificationService, this.logger, tasks, now);
  }

  /** Tasks as reads return them, with their display status. */
  async viewsOf(tasks: Task[]): Promise<TaskView[]> {
    const clock = await this.clockFor(tasks);
    return tasks.map((task) => toDisplayStatus(task, clock));
  }

  /** Whether an open task is past its due, by its assignee's day (#8008). */
  async isPastDue(task: Task): Promise<boolean> {
    return (await this.clockFor([task])).isPastDue(task);
  }

  /**
   * Each task as reads return it, with its subtasks and photos, in order (#4003, #4635), its
   * series and group, the open task it was claimed from, who it is from, and
   * its assignee's request for more time: all of it from one request
   * (`task_read_details`, #5746), whatever the list's size.
   */
  async withSubtasks(chapterId: string, tasks: Task[]): Promise<TaskView[]> {
    if (tasks.length === 0) return [];
    const [details, views] = await Promise.all([
      this.taskRepo.readTaskDetails(
        chapterId,
        tasks.map((task) => task.id),
      ),
      this.viewsOf(tasks),
    ]);
    const names = new Map(details.names.map((row) => [row.id, row.name]));
    const byTask = new Map<string, TaskSubtask[]>();
    for (const subtask of details.subtasks) {
      const list = byTask.get(subtask.task_id) ?? [];
      list.push(subtask);
      byTask.set(subtask.task_id, list);
    }
    const series = new Map(
      details.series.map((row) => [row.id, seriesSummaryOf(row)]),
    );
    const groups = summarizeGroups(details.groups, details.copy_states, names);
    const claimedFrom = new Map(
      details.claimed_from.map((row) => [row.claimed_task_id, row.id]),
    );
    const extensions = new Map(
      details.extensions.map((row) => [row.task_id, row]),
    );
    return withPhotoRows(views, details.photos).map((task) => ({
      ...task,
      subtasks: byTask.get(task.id) ?? [],
      series: task.series_id ? (series.get(task.series_id) ?? null) : null,
      group: task.group_id ? (groups.get(task.group_id) ?? null) : null,
      open_task_id: claimedFrom.get(task.id) ?? null,
      followed_by_name: followerNameIn(task.followed_by, names),
      // Only the current assignee's own request (#6096): after a hand-over
      // the old assignee's reason and its answer aren't the new one's.
      extension: extensionSummary(
        extensions.get(task.id)?.requester_id === task.assignee_id
          ? extensions.get(task.id)
          : null,
      ),
    }));
  }

  /**
   * Each task with its photos (#4635): reference photos, then proof photos,
   * each in order. A status write returns these too, so the officer's card
   * shows the proof that came with a completion.
   */
  private async withPhotos(
    chapterId: string,
    tasks: Task[],
  ): Promise<TaskView[]> {
    if (tasks.length === 0) return [];
    const [photos, views] = await Promise.all([
      this.taskRepo.findPhotos(
        chapterId,
        tasks.map((task) => task.id),
      ),
      this.viewsOf(tasks),
    ]);
    return withPhotoRows(views, photos);
  }

  /** One task as a write returns it: display status and its photos. */
  async viewWithPhotos(chapterId: string, task: Task): Promise<TaskView> {
    const [view] = await this.withPhotos(chapterId, [task]);
    return view;
  }

  /**
   * How far each task's group is, by group id (#4295 step 3): its copies
   * counted, done (marked done, confirmed or not) and confirmed.
   */
  async groupSummaries(
    chapterId: string,
    tasks: Task[],
  ): Promise<Map<string, TaskGroupSummary>> {
    return (await this.readGroups(chapterId, tasks)).summaries;
  }

  /**
   * {@link groupSummaries}, with the copies it counted, for a caller that
   * also names a group's people (`doneMarks`, #6051).
   */
  async readGroups(
    chapterId: string,
    tasks: Task[],
  ): Promise<{
    summaries: Map<string, TaskGroupSummary>;
    copies: TaskGroupCopyState[];
  }> {
    const ids = [
      ...new Set(
        tasks.flatMap((task) => (task.group_id ? [task.group_id] : [])),
      ),
    ];
    if (ids.length === 0) return { summaries: new Map(), copies: [] };
    const [groups, copies] = await Promise.all([
      this.taskRepo.findGroups(chapterId, ids),
      this.taskRepo.findGroupCopyStates(chapterId, ids),
    ]);
    return {
      summaries: await this.summarize(chapterId, groups, copies),
      copies,
    };
  }

  /**
   * {@link groupSummaries} from groups and their copies already read, plus a
   * read of the live names when any group went to a role or chapter group.
   */
  async summarize(
    chapterId: string,
    groups: TaskGroup[],
    copies: Pick<Task, 'group_id' | 'status' | 'points_awarded'>[],
  ): Promise<Map<string, TaskGroupSummary>> {
    if (groups.length === 0) return new Map();
    const targetsOf = (audience: TaskGroupAudience) => [
      ...new Set(
        groups.flatMap((group) =>
          group.audience === audience && group.target_id
            ? [group.target_id]
            : [],
        ),
      ),
    ];
    const roleIds = targetsOf('role');
    const groupIds = targetsOf('group');
    const tierIds = targetsOf('tier');
    const names =
      roleIds.length > 0 || groupIds.length > 0 || tierIds.length > 0
        ? await this.audiences.liveNames(chapterId, {
            roleIds,
            groupIds,
            tierIds,
          })
        : new Map<string, string>();
    return summarizeGroups(groups, copies, names);
  }
}
