import { Inject, Injectable, Logger } from '@nestjs/common';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { Task } from '#domain/entities/task.entity';
import { NotificationService } from './notification.service';
import type { NotifyPayload } from './notification.service';
import { TaskAudienceService } from './task-audience.service';
import {
  formatTaskDue,
  joinFacts,
  TASK_REVIEW_PUSH_THREAD,
  taskFollowedFinishedCopy,
  taskSubmittedCopy,
} from './push-copy';
import { displayNameFor, notifyQuietly } from './task-push';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/** Copies written or pushed at once when a group task is made or edited. */
export const GROUP_NOTIFY_CONCURRENCY = 10;

/**
 * Who hears about a task, and what they are told: its assignee when it is
 * given, its creator and followers when it is marked done. A push never
 * fails the write it follows.
 */
@Injectable()
export class TaskNoticeService {
  private readonly logger = new Logger(TaskNoticeService.name);

  constructor(
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly notificationService: NotificationService,
    private readonly audiences: TaskAudienceService,
  ) {}

  /**
   * Tell a task's assignee it is theirs, named for the task with who assigned
   * it, when it is due and its points. Assigning yourself a task is a note to
   * self, so the push would only echo the tap that made it. Also each new
   * copy of a repeating task (#5119), from its series' creator.
   */
  async notifyAssigned(task: Task, assignerId: string): Promise<void> {
    if (task.assignee_id === assignerId) return;
    const [assigner, creatorZone] = await Promise.all([
      this.displayNameOf(assignerId),
      // Only a timed task's push names a clock, so only it needs a zone.
      task.due_at
        ? this.notificationService.timeZoneFor(assignerId).catch(() => null)
        : null,
    ]);
    // A task with a time reads in the assignee's zone; one who has not
    // reported a zone reads it in the assigner's, labelled (push-copy.ts).
    const body = (timeZone: string | null, labelZone: boolean) =>
      joinFacts(
        // "Task" leads, so the line says what the title names (#8048:
        // members read a task's name alone as a mystery push).
        assigner ? `New task from ${assigner}` : 'New task',
        // A task with no due date (#5761) names no day.
        task.due_date === null
          ? null
          : `due ${formatTaskDue(task.due_date, task.due_at, { timeZone, labelZone })}`,
        task.point_reward ? `${task.point_reward} points` : null,
      );
    await this.safeNotifyUser(
      task.assignee_id,
      task.chapter_id,
      {
        // Named for the task, like every task push (notifications.md § What
        // a push says): "Book the venue" / "New task from Paul · due Friday, November 14".
        title: task.title,
        body: body(creatorZone, true),
        personalize: (recipient) => ({
          title: task.title,
          body: recipient.timeZone
            ? body(recipient.timeZone, false)
            : body(creatorZone, true),
        }),
        priority: 'NORMAL',
        category: 'tasks',
        data: { target: { screen: 'tasks', taskId: task.id } },
      },
      task.id,
      'assignment',
    );
  }

  /**
   * {@link notifyAssigned} for each of a group's new copies, a few at a time.
   * `notifyAssigned` reports its own failures, so one member's push can't
   * stop the rest.
   */
  async notifyEachAssigned(copies: Task[], assignerId: string): Promise<void> {
    for (let i = 0; i < copies.length; i += GROUP_NOTIFY_CONCURRENCY) {
      await Promise.all(
        copies
          .slice(i, i + GROUP_NOTIFY_CONCURRENCY)
          .map((copy) => this.notifyAssigned(copy, assignerId)),
      );
    }
  }

  /**
   * A completed task needs a `tasks:manage` holder to confirm it before
   * points are awarded (spec/behavior/tasks.md), so the task's creator is
   * notified rather than every `tasks:manage` holder in the chapter — the
   * same "notify the creator, not a fan-out" rule the OVERDUE sweep already
   * uses (`task-reminder-sweep.service.ts`'s `notifyTaskOverdue`), so completing
   * one task never turns into a broadcast to every officer. A followed task
   * (#5473) also tells its following tier, role or group, which its creator
   * chose and is in; that is the widest it goes.
   *
   * The creator's push no-ops when the creator is the one who just completed
   * it (self-assigned task, nothing to tell them) or has since left the
   * chapter.
   */
  async notifyTaskCompleted(
    task: Task,
    actorUserId: string,
    chapterId: string,
    submitted: { photoCount: number; resubmitted: boolean },
  ): Promise<void> {
    await Promise.all([
      this.notifyCreatorCompleted(task, actorUserId, chapterId, submitted),
      this.notifyFollowersCompleted(task, actorUserId, chapterId, submitted),
    ]);
  }

  /**
   * The members of a task's following tier, role or group (#5473), read now,
   * leaving out its assignee and creator (each hears about it already) and
   * whoever acted. A failed read is reported and reaches nobody: the push
   * never fails the write it follows.
   */
  async followerRecipients(
    task: Pick<Task, 'id' | 'assignee_id' | 'created_by'> & {
      followed_by?: string | null;
    },
    chapterId: string,
    exclude: readonly string[] = [],
  ): Promise<string[]> {
    if (!task.followed_by) return [];
    try {
      const skip = new Set([task.assignee_id, task.created_by, ...exclude]);
      return (
        await this.audiences.followerIds(chapterId, task.followed_by)
      ).filter((id) => !skip.has(id));
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'task-followers-resolve',
        message: `could not read who follows task ${task.id}`,
        error,
      });
      return [];
    }
  }

  /**
   * A followed task was marked done (#5473): its following group hears, a
   * follower who can confirm it with the review push the creator gets, the
   * rest with one that only tells them.
   */
  private async notifyFollowersCompleted(
    task: Task,
    actorUserId: string,
    chapterId: string,
    submitted: { photoCount: number; resubmitted: boolean },
  ): Promise<void> {
    const recipients = await this.followerRecipients(task, chapterId, [
      actorUserId,
    ]);
    if (recipients.length === 0) return;
    const [name, confirmers, followerName] = await Promise.all([
      this.displayNameOf(task.assignee_id),
      // A failed read sends the informational push to everyone, and says so.
      this.audiences.canConfirm(chapterId, recipients).catch((error) => {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'task-followers-confirmers',
          message: `could not read who may confirm task ${task.id}`,
          error,
        });
        return new Set<string>();
      }),
      this.audiences.followerNameOf(chapterId, task, 'task-followers-name'),
    ]);
    const who = name ?? 'A member';
    for (let i = 0; i < recipients.length; i += GROUP_NOTIFY_CONCURRENCY) {
      await Promise.all(
        recipients.slice(i, i + GROUP_NOTIFY_CONCURRENCY).map((userId) =>
          this.safeNotifyUser(
            userId,
            chapterId,
            confirmers.has(userId)
              ? {
                  ...taskSubmittedCopy(who, task, submitted),
                  priority: 'NORMAL',
                  category: 'tasks',
                  threadId: TASK_REVIEW_PUSH_THREAD,
                  data: {
                    target: {
                      screen: 'tasks',
                      taskId: task.id,
                      view: 'review',
                    },
                  },
                }
              : {
                  ...taskFollowedFinishedCopy(who, task, followerName),
                  priority: 'NORMAL',
                  category: 'tasks',
                  // A group task's copies finish one by one: they stack in
                  // one pile on iOS, as the review pushes do.
                  threadId: `task-follow-${task.group_id ?? task.id}`,
                  // Marked, so a take-back can clear it (#5732).
                  data: {
                    about: 'task-completed',
                    target: { screen: 'tasks', taskId: task.id },
                  },
                },
            task.id,
            'completion-follower',
          ),
        ),
      );
    }
  }

  private async notifyCreatorCompleted(
    task: Task,
    actorUserId: string,
    chapterId: string,
    submitted: { photoCount: number; resubmitted: boolean },
  ): Promise<void> {
    if (task.created_by === actorUserId) return;

    let creatorMembership: Awaited<
      ReturnType<typeof this.memberRepo.findByUserAndChapter>
    >;
    try {
      creatorMembership = await this.memberRepo.findByUserAndChapter(
        task.created_by,
        chapterId,
      );
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `findByUserAndChapter failed while checking task ${task.id} creator membership`,
        error,
      );
      return;
    }
    if (!creatorMembership) return;

    const name = (await this.displayNameOf(task.assignee_id)) ?? 'A member';
    await this.safeNotifyUser(
      task.created_by,
      chapterId,
      {
        ...taskSubmittedCopy(name, task, submitted),
        priority: 'NORMAL',
        category: 'tasks',
        // Every review stacks in one group on iOS, so a Sunday night of
        // chores is one pile on the lock screen, not twenty-five banners.
        threadId: TASK_REVIEW_PUSH_THREAD,
        // `view: 'review'` opens the review itself (Activity, with this
        // task's sheet up). A build that predates it reads only `screen`
        // and opens the task board, as it always has.
        data: {
          target: { screen: 'tasks', taskId: task.id, view: 'review' },
        },
      },
      task.id,
      'completion',
    );
  }

  /** An officer confirmed the task: its assignee hears, with the points paid. */
  async notifyConfirmed(
    task: Task,
    confirmerUserId: string,
    chapterId: string,
    pointsPaid: number | null,
  ): Promise<void> {
    const confirmer =
      (await this.displayNameOf(confirmerUserId)) ?? 'An officer';
    await this.safeNotifyUser(
      task.assignee_id,
      chapterId,
      {
        title: `${confirmer} confirmed: ${task.title}`,
        body: pointsPaid ? `+${pointsPaid} points` : 'Done',
        priority: 'NORMAL',
        category: 'tasks',
        data: { target: { screen: 'tasks', taskId: task.id } },
      },
      task.id,
      'confirmation',
    );
  }

  /** An officer sent the task back: its assignee hears, with the reason. */
  async notifySentBack(
    task: Task,
    senderUserId: string,
    chapterId: string,
    reason: string,
  ): Promise<void> {
    const sender = (await this.displayNameOf(senderUserId)) || 'An officer';
    await this.safeNotifyUser(
      task.assignee_id,
      chapterId,
      {
        title: `${sender} sent back: ${task.title}`,
        body: `"${reason}"`,
        priority: 'NORMAL',
        category: 'tasks',
        data: { target: { screen: 'tasks', taskId: task.id } },
      },
      task.id,
      'rejection',
    );
  }

  /** A member's display name for a push, or null when it cannot be read. */
  private displayNameOf(userId: string): Promise<string | null> {
    return displayNameFor(this.userRepo, userId);
  }

  private safeNotifyUser(
    assigneeId: string,
    chapterId: string,
    payload: NotifyPayload,
    taskId: string,
    notificationContext = 'update',
  ): Promise<void> {
    return notifyQuietly(this.notificationService, this.logger, {
      userId: assigneeId,
      chapterId,
      payload,
      site: 'task-notify',
      about: `task ${taskId} (${notificationContext})`,
    });
  }
}
