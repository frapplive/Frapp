import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  extractTaskMentionIds,
  isModuleEnabled,
  TASK_MENTION_RESOLVE_MAX,
  TASK_REMINDER_WINDOW_SECONDS,
  taskReminderTitle,
} from '@repo/validation';
import { TaskStatus, type Task } from '#domain/entities/task.entity';
import {
  TASK_REPOSITORY,
  type ITaskRepository,
} from '#domain/repositories/task.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import { SystemPermissions } from '#domain/constants/permissions';
import { mayReadTask } from '#domain/utils/task-read';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { ownMentionOrigins } from './chat-push-preview';
import { ChannelAccessService } from './channel-access.service';
import { ChatBlockService } from './chat-block.service';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';
import { TaskAudienceService } from './task-audience.service';
import { readTaskClock } from './task-clock';

/** How a task mention reads for one member (`GET /v1/tasks/mentions`). */
export type TaskMentionState = 'ok' | 'hidden' | 'removed';

/**
 * One mentioned task as its chip draws it, for the member asking. Everything
 * but `task_id` and `state` is null unless `state` is `ok`: a reader who can't
 * see the task learns only that it is there.
 */
export interface ResolvedTaskMention {
  task_id: string;
  state: TaskMentionState;
  title: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  due_date: string | null;
  due_at: string | null;
  /** `OVERDUE` for an open task past its due, as task reads say it. */
  status: TaskStatus | null;
  /** Completed or confirmed. */
  done: boolean | null;
  reminder_count: number | null;
}

/** A message that has just committed, as the reminder pass reads it. */
export interface PostedMessage {
  id: string;
  chapter_id: string;
  channel_id: string;
  sender_id: string;
  content: string;
  thread_root_id: string | null;
  /** The chapter's module toggles, as the send read them; `null` is all on. */
  enabled_modules: Record<string, boolean> | null;
}

/** Why a mention didn't remind anyone, for the spec and the logs. */
export type TaskReminderSkip =
  | 'unseen'
  | 'self'
  | 'done'
  | 'unassigned'
  | 'cannot-read-channel'
  | 'blocked'
  | 'limited';

/**
 * What the pass did for one person a mentioned task would remind: the task's
 * assignee, or each copy's member for a task for everyone. `user_id` is null
 * only for a task the sender can't see, which reminds nobody.
 */
export interface TaskReminderOutcome {
  task_id: string;
  user_id: string | null;
  reminded: boolean;
  skipped?: TaskReminderSkip;
}

const isDone = (task: Pick<Task, 'status' | 'confirmed_at'>): boolean =>
  task.status === TaskStatus.COMPLETED || task.confirmed_at !== null;

/**
 * Task mentions in chat (#6485, `spec/behavior/chat/README.md` § Mentioning a
 * task, `spec/behavior/tasks.md` § Reminders from chat).
 *
 * Two jobs, one read rule. Each reader's chip asks {@link resolve}, which names
 * a task only to someone who may read it, the rule `TaskAudienceService.mayRead` holds
 * (its assignee, a `tasks:manage` holder, or a member of what follows it). And
 * a sent message reminds each mentioned task's assignee ({@link remindFrom}),
 * when the sender may read the task too: a member can't ping someone about a
 * task they can't see by pasting its link.
 *
 * The push worker runs {@link remindFrom} for each message it fans out
 * (`ChatPushWorkerService`), before the chat push, so a member it reminds gets
 * the reminder in place of that message's chat push (Winston, 2026-12-01: one
 * push, not two). `ChatModule` provides it too, for the chip's read. The read
 * rule is `mayReadTask`, shared with `TaskAudienceService.mayRead`; a message
 * can name many tasks, so {@link reader} reads the caller's side of it once.
 */
@Injectable()
export class TaskMentionService {
  private readonly logger = new Logger(TaskMentionService.name);

  constructor(
    @Inject(TASK_REPOSITORY) private readonly tasks: ITaskRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    private readonly audiences: TaskAudienceService,
    private readonly rbac: RbacService,
    private readonly channelAccess: ChannelAccessService,
    private readonly chatBlocks: ChatBlockService,
    private readonly notifications: NotificationService,
  ) {}

  /** Whether `userId` reads tasks as a `tasks:manage` holder. */
  private managesTasks(chapterId: string, userId: string): Promise<boolean> {
    return this.rbac.memberHasAnyPermission(chapterId, userId, [
      SystemPermissions.TASKS_MANAGE,
    ]);
  }

  /**
   * `mayReadTask` for one caller, with their `tasks:manage` and follow entries
   * each read at most once however many tasks are asked about.
   */
  private reader(chapterId: string, userId: string) {
    let isAdmin: Promise<boolean> | null = null;
    let follows: Promise<string[]> | null = null;
    return (
      task: Pick<Task, 'assignee_id' | 'followed_by'>,
    ): Promise<boolean> =>
      mayReadTask(
        task,
        userId,
        () => (isAdmin ??= this.managesTasks(chapterId, userId)),
        () => (follows ??= this.audiences.followEntriesOf(chapterId, userId)),
      );
  }

  /**
   * Each task as `userId` may see it: named when they may read it, `hidden`
   * when it is there and not theirs to read, `removed` when it is gone or was
   * never this chapter's. At most {@link TASK_MENTION_RESOLVE_MAX} ids, once each.
   */
  async resolve(
    chapterId: string,
    userId: string,
    ids: readonly string[],
  ): Promise<ResolvedTaskMention[]> {
    const wanted = [...new Set(ids.map((id) => id.toLowerCase()))].slice(
      0,
      TASK_MENTION_RESOLVE_MAX,
    );
    if (wanted.length === 0) return [];
    const found = await this.tasks.findByIds(chapterId, wanted);
    const byId = new Map(found.map((task) => [task.id.toLowerCase(), task]));
    const mayRead = this.reader(chapterId, userId);
    const readable = new Map<string, Task>();
    for (const task of found) {
      if (await mayRead(task)) readable.set(task.id.toLowerCase(), task);
    }
    const [names, clock] = await Promise.all([
      this.namesOf([
        ...new Set([...readable.values()].map((task) => task.assignee_id)),
      ]),
      readTaskClock(this.notifications, this.logger, [...readable.values()]),
    ]);
    return wanted.map((id): ResolvedTaskMention => {
      const task = readable.get(id);
      if (!task) {
        return {
          task_id: id,
          state: byId.has(id) ? 'hidden' : 'removed',
          title: null,
          assignee_id: null,
          assignee_name: null,
          due_date: null,
          due_at: null,
          status: null,
          done: null,
          reminder_count: null,
        };
      }
      return {
        task_id: id,
        state: 'ok',
        title: task.title,
        assignee_id: task.assignee_id,
        assignee_name: names.get(task.assignee_id) ?? null,
        due_date: task.due_date,
        due_at: task.due_at,
        status: clock.statusOf(task),
        done: isDone(task),
        reminder_count: task.reminder_count ?? 0,
      };
    });
  }

  private async namesOf(userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const users = await this.users.findByIds(userIds);
    return new Map(
      users
        .filter((user) => user.display_name?.trim())
        .map((user) => [user.id, user.display_name.trim()]),
    );
  }

  /**
   * Remind the assignee of each task a posted message mentions, and count it
   * (#6485): for a task for everyone, every copy's member not yet done, each
   * copy counting one. Never throws: the message has already committed, so a
   * failure here is reported and costs only the reminder.
   *
   * No reminder, and no count, while the chapter has Tasks off, or when the
   * sender can't read the task; and per person when they are the sender,
   * their copy is done or confirmed, they can't read the channel or have
   * blocked the sender, or the sender reminded about the task (or its group)
   * from another message within the hour ({@link TASK_REMINDER_WINDOW_SECONDS}).
   * The chip still draws.
   */
  async remindFrom(message: PostedMessage): Promise<TaskReminderOutcome[]> {
    // A chapter with Tasks off reminds nobody: its chips can't be read
    // either (`GET /v1/tasks/mentions` is `@RequireModule('tasks')`).
    if (!isModuleEnabled(message.enabled_modules, 'tasks')) return [];
    const ids = extractTaskMentionIds(message.content, ownMentionOrigins());
    if (ids.length === 0) return [];
    try {
      return await this.remind(message, ids);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'task-mention-remind',
        message: `Could not send the task reminders in message ${message.id}`,
        error,
      });
      return [];
    }
  }

  private async remind(
    message: PostedMessage,
    ids: string[],
  ): Promise<TaskReminderOutcome[]> {
    const { chapter_id: chapterId, sender_id: senderId } = message;
    const found = await this.tasks.findByIds(chapterId, ids);
    const byId = new Map(found.map((task) => [task.id.toLowerCase(), task]));
    const senderMayRead = this.reader(chapterId, senderId);
    const outcomes: TaskReminderOutcome[] = [];
    const groupsDone = new Set<string>();
    let senderName: Promise<string | null> | null = null;

    for (const id of ids) {
      const task = byId.get(id);
      // A task that is gone or another chapter's reads as unseen: the sender
      // learns nothing about it either way.
      if (!task || !(await senderMayRead(task))) {
        outcomes.push({
          task_id: id,
          user_id: null,
          reminded: false,
          skipped: 'unseen',
        });
        continue;
      }
      // A task for everyone reminds every copy's member not yet done (Winston,
      // 2026-12-01), once per message however many of its copies it names.
      let copies: Task[] = [task];
      if (task.group_id) {
        if (groupsDone.has(task.group_id)) continue;
        groupsDone.add(task.group_id);
        copies = await this.tasks.findGroupCopies(chapterId, [task.group_id]);
      }
      for (const copy of copies) {
        const skip = (skipped: TaskReminderSkip) =>
          outcomes.push({
            task_id: copy.id,
            user_id: copy.assignee_id ?? null,
            reminded: false,
            skipped,
          });
        // A task up for grabs is an open posting, not a task, until claimed,
        // so a mentioned task always has an assignee; kept for a row that
        // somehow has none.
        if (!copy.assignee_id) {
          skip('unassigned');
          continue;
        }
        if (copy.assignee_id === senderId) {
          skip('self');
          continue;
        }
        if (isDone(copy)) {
          skip('done');
          continue;
        }
        if (
          !(await this.channelAccess.canRead(
            message.channel_id,
            chapterId,
            copy.assignee_id,
          ))
        ) {
          skip('cannot-read-channel');
          continue;
        }
        const audience = await this.chatBlocks.filterOutBlockers(
          chapterId,
          senderId,
          [copy.assignee_id],
        );
        if (audience.length === 0) {
          skip('blocked');
          continue;
        }
        const counted = await this.tasks.recordReminder({
          chapter_id: chapterId,
          task_id: copy.id,
          group_id: copy.group_id ?? null,
          sender_id: senderId,
          assignee_id: copy.assignee_id,
          message_id: message.id,
          window_seconds: TASK_REMINDER_WINDOW_SECONDS,
        });
        if (!counted) {
          skip('limited');
          continue;
        }
        senderName ??= this.namesOf([senderId]).then(
          (names) => names.get(senderId) ?? null,
        );
        await this.notify(message, copy, await senderName);
        outcomes.push({
          task_id: copy.id,
          user_id: copy.assignee_id,
          reminded: true,
        });
      }
    }
    return outcomes;
  }

  /**
   * "{Sender} reminded you" / "{title}", on the member's Tasks switch, opening
   * the message. Not tied to the message as a chat row is (`chatMessageId`):
   * an edit rewrites a chat row's body to the new text, and this row's body is
   * the task's title.
   */
  private async notify(
    message: PostedMessage,
    task: Task,
    senderName: string | null,
  ): Promise<void> {
    try {
      await this.notifications.notifyUser(task.assignee_id, task.chapter_id, {
        title: taskReminderTitle(senderName),
        body: task.title,
        priority: 'NORMAL',
        category: 'tasks',
        data: {
          target: message.thread_root_id
            ? {
                screen: 'chat',
                channelId: message.channel_id,
                threadRootId: message.thread_root_id,
              }
            : { screen: 'chat', channelId: message.channel_id },
          messageId: message.id,
          senderId: message.sender_id,
          taskId: task.id,
        },
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'task-mention-notify',
        message: `notifyUser failed for the reminder about task ${task.id} / user ${task.assignee_id}`,
        error,
      });
    }
  }
}
