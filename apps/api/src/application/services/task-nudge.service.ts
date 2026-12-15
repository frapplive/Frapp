import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import {
  mayNudgeTask,
  nudgedRecently,
  TASK_NUDGE_WINDOW_SECONDS,
  taskNudgeBody,
  taskNudgeTitle,
  type TaskNudgeFacts,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { TaskStatus, type Task } from '#domain/entities/task.entity';
import {
  TASK_REPOSITORY,
  type ITaskRepository,
} from '#domain/repositories/task.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';
import { displayNameFor, notifyQuietly } from './task-push';

/** What `nudgeMany` did: the tasks nudged about, and how many people. */
export interface TaskNudgesOutcome {
  nudged_task_ids: string[];
  people: number;
}

/** The facts `mayNudgeTask` reads, off a task row. */
function nudgeFacts(task: Task): TaskNudgeFacts {
  return {
    assigneeId: task.assignee_id ?? null,
    createdBy: task.created_by ?? null,
    done: task.status === TaskStatus.COMPLETED || task.confirmed_at !== null,
    lastNudgedAt: task.last_nudged_at ?? null,
  };
}

/**
 * Nudges (#8003, `spec/behavior/tasks.md` § Nudges): whoever gave a task, or
 * an officer (`tasks:manage`), sends its assignee one push about it, at most
 * once a day per task by anyone. Nudge all on the Overdue heading is an
 * officer's, and sends each person one push however many of their tasks it
 * names. A nudge is a row of `task_reminders` (kind `nudge`), so the task's
 * reminder count holds it and its History reads the latest.
 */
@Injectable()
export class TaskNudgeService {
  private readonly logger = new Logger(TaskNudgeService.name);

  constructor(
    @Inject(TASK_REPOSITORY) private readonly tasks: ITaskRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationService,
  ) {}

  private managesTasks(chapterId: string, userId: string): Promise<boolean> {
    return this.rbac.memberHasAnyPermission(chapterId, userId, [
      SystemPermissions.TASKS_MANAGE,
    ]);
  }

  /**
   * Nudge one task's assignee. 404 for a task that isn't the chapter's; 403
   * unless the caller gave it or holds `tasks:manage`; 409 `task.not_nudgeable`
   * for their own, a done or an unassigned task, and 409 `task.already_nudged`
   * inside the day after any nudge.
   */
  async nudge(
    chapterId: string,
    senderId: string,
    taskId: string,
  ): Promise<{ task_id: string; nudged_at: string }> {
    const task = await this.tasks.findById(taskId, chapterId);
    if (!task) throw new NotFoundError('Task not found');
    const facts = nudgeFacts(task);
    const canManage = await this.managesTasks(chapterId, senderId);
    if (!canManage && facts.createdBy !== senderId) {
      throw new NotAllowedError(
        'Only whoever gave a task, or an officer, may nudge about it',
      );
    }
    if (!mayNudgeTask(facts, senderId, canManage)) {
      throw new ConflictError({
        code: 'task.not_nudgeable',
        message: 'This task is done, unassigned, or your own',
      });
    }
    const already = new ConflictError({
      code: 'task.already_nudged',
      message: 'This task was nudged in the last day',
    });
    if (nudgedRecently(facts.lastNudgedAt, Date.now())) throw already;
    const counted = await this.tasks.recordNudge({
      chapter_id: chapterId,
      task_id: task.id,
      sender_id: senderId,
      assignee_id: task.assignee_id,
      window_seconds: TASK_NUDGE_WINDOW_SECONDS,
    });
    if (!counted) throw already;
    await this.push(chapterId, senderId, task.assignee_id, [task]);
    return { task_id: task.id, nudged_at: new Date().toISOString() };
  }

  /**
   * Nudge all (an officer's, the controller holds `tasks:manage`): each task
   * among `taskIds` that may be nudged and wasn't in the last day is counted,
   * and each person gets one push naming their tasks. The rest are skipped.
   */
  async nudgeMany(
    chapterId: string,
    senderId: string,
    taskIds: string[],
  ): Promise<TaskNudgesOutcome> {
    const unique = [...new Set(taskIds.map((id) => id.toLowerCase()))];
    const found = await this.tasks.findByIds(chapterId, unique);
    const now = Date.now();
    const waiting = new Map<string, Task[]>();
    for (const task of found) {
      const facts = nudgeFacts(task);
      if (!mayNudgeTask(facts, senderId, true)) continue;
      if (nudgedRecently(facts.lastNudgedAt, now)) continue;
      const theirs = waiting.get(task.assignee_id) ?? [];
      theirs.push(task);
      waiting.set(task.assignee_id, theirs);
    }
    // Person by person: each person's nudges are recorded, then their push
    // goes out, so a failure part way never leaves a recorded nudge without
    // its push (it would hold the task for a day with nothing sent).
    const nudged: string[] = [];
    let people = 0;
    let failure: Error | null = null;
    for (const [assigneeId, theirs] of waiting) {
      const counted: Task[] = [];
      for (const task of theirs) {
        try {
          const ok = await this.tasks.recordNudge({
            chapter_id: chapterId,
            task_id: task.id,
            sender_id: senderId,
            assignee_id: assigneeId,
            window_seconds: TASK_NUDGE_WINDOW_SECONDS,
          });
          if (ok) counted.push(task);
        } catch (error) {
          failure ??= error instanceof Error ? error : new Error(String(error));
          this.logger.warn(
            `Nudge all couldn't record the nudge about task ${task.id}: ${String(error)}`,
          );
        }
      }
      if (counted.length === 0) continue;
      await this.push(chapterId, senderId, assigneeId, counted);
      nudged.push(...counted.map((task) => task.id));
      people += 1;
    }
    // Nothing went out and something failed: say so rather than "0 people".
    if (people === 0 && failure !== null) throw failure;
    return { nudged_task_ids: nudged, people };
  }

  /**
   * "{Sender} nudged you" / the task's title (or the first and how many
   * more), on the member's Tasks switch, opening the task.
   */
  private async push(
    chapterId: string,
    senderId: string,
    assigneeId: string,
    tasks: Task[],
  ): Promise<void> {
    const senderName = await displayNameFor(this.users, senderId);
    const [first] = tasks;
    await notifyQuietly(this.notifications, this.logger, {
      userId: assigneeId,
      chapterId,
      payload: {
        title: taskNudgeTitle(senderName),
        body: taskNudgeBody(tasks.map((task) => task.title)),
        priority: 'NORMAL',
        category: 'tasks',
        data: {
          target: { screen: 'tasks', taskId: first.id },
          senderId,
          taskId: first.id,
        },
      },
      site: 'task-nudge-notify',
      about: `the nudge about task ${first.id}`,
    });
  }
}
