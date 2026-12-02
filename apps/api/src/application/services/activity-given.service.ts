import { Inject, Injectable } from '@nestjs/common';
import { isModuleEnabled } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { TaskStatus, type TaskView } from '#domain/entities/task.entity';
import type { OpenTaskView } from '#domain/entities/open-task.entity';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { ascendingNullsLast } from '#domain/utils/nulls-last';
import {
  activityTaskGroup,
  activityTaskRow,
  type ActivityTask,
  type ActivityTaskItem,
} from './activity.service';
import { displayNamesById } from './display-names';
import type { EnabledModules } from './module-gate';
import { OpenTaskService } from './open-task.service';
import { RbacService } from './rbac.service';
import { TaskService } from './task.service';

/** Rows served in each list; the totals count past it. */
export const GIVEN_LIST_LIMIT = 25;

/**
 * What the caller gave out, for the Calendar's "Given by you"
 * (`spec/behavior/activity.md` § Given by you; #6449).
 */
export interface ActivityGiven {
  /** Marked done and waiting on a sign-off, longest waiting first. */
  waiting: { items: ActivityTask[]; total: number };
  /**
   * Not marked done yet, a task for everyone once: what is overdue first,
   * then soonest due, a task with no due date last.
   */
  open: { items: ActivityTaskItem[]; total: number; overdue: number };
  /** The caller's postings nobody has claimed, oldest due first. */
  up_for_grabs: OpenTaskView[];
  /** Marked done since the week began; `confirmed` of them signed off. */
  done_this_week: { total: number; confirmed: number };
}

const NOTHING: ActivityGiven = {
  waiting: { items: [], total: 0 },
  open: { items: [], total: 0, overdue: 0 },
  up_for_grabs: [],
  done_this_week: { total: 0, confirmed: 0 },
};

/** One thing still open: a one-person task, or a group through its copies. */
type OpenEntry =
  | { kind: 'task'; task: TaskView }
  | { kind: 'group'; copies: [TaskView, ...TaskView[]] };

const isDone = (task: TaskView) => task.stored_status === TaskStatus.COMPLETED;
const isOverdue = (task: TaskView) => task.status === TaskStatus.OVERDUE;

/** What an entry is ordered by: the single task, or the group's earliest open copy. */
function leadOf(entry: OpenEntry): TaskView {
  if (entry.kind === 'task') return entry.task;
  return (
    entry.copies.find((copy) => isOverdue(copy)) ??
    entry.copies.find((copy) => !isDone(copy)) ??
    entry.copies[0]
  );
}

const overdueOf = (entry: OpenEntry) =>
  entry.kind === 'task' ? isOverdue(entry.task) : entry.copies.some(isOverdue);

/**
 * The tasks a member gave to others, in the four lists the new Calendar's
 * "Given by you" draws: what waits on their sign-off, what is still open,
 * what nobody has claimed, and what was done this week.
 *
 * Read through the task module's own reads, so its rules hold: only a
 * `tasks:manage` holder gets anything (a creator who has lost it can't open
 * the tasks they made, and a row that opens to a refusal is worse than no
 * row), and a task the caller gave themselves is theirs to do, not something
 * given.
 *
 * It reads every task of the caller's making that nobody has confirmed yet,
 * each copy of a task for everyone included. That is bounded by open work,
 * not by the chapter's history, but it is rows, not a count in SQL: an
 * officer with thousands of unconfirmed copies out would want this moved
 * into `activity_task_reads`.
 */
@Injectable()
export class ActivityGivenService {
  constructor(
    private readonly taskService: TaskService,
    private readonly openTaskService: OpenTaskService,
    private readonly rbacService: RbacService,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: IUserRepository,
  ) {}

  async getGiven(
    chapterId: string,
    userId: string,
    enabledModules: EnabledModules,
    options: { weekStart: Date },
  ): Promise<ActivityGiven> {
    if (!isModuleEnabled(enabledModules, 'tasks')) return NOTHING;
    const canManage = await this.rbacService.memberHasAnyPermission(
      chapterId,
      userId,
      [SystemPermissions.TASKS_MANAGE],
    );
    if (!canManage) return NOTHING;

    const [unconfirmed, doneSince, postings] = await Promise.all([
      this.taskService.listRows(chapterId, userId, true, {
        createdBy: userId,
        confirmed: false,
      }),
      this.taskService.listRows(chapterId, userId, true, {
        createdBy: userId,
        status: TaskStatus.COMPLETED,
        completedSince: options.weekStart.toISOString(),
      }),
      this.openTaskService.list(chapterId, userId, true),
    ]);
    // A one-person task the caller gave themselves is in their own To do.
    // Their copy of a task for everyone stays: it is part of what they gave.
    const given = (task: TaskView) =>
      task.group_id !== null || task.assignee_id !== userId;

    // Confirming your own completion is refused, so it never waits on you.
    const waiting = unconfirmed
      .filter((task) => isDone(task) && task.assignee_id !== userId)
      .sort((a, b) => ascendingNullsLast(a.completed_at, b.completed_at));

    const open = this.openEntries(unconfirmed.filter(given));

    const kept = {
      waiting: waiting.slice(0, GIVEN_LIST_LIMIT),
      open: open.slice(0, GIVEN_LIST_LIMIT),
    };
    // Group progress and names only for the rows served.
    const drawn = [
      ...kept.waiting,
      ...kept.open.flatMap((entry) =>
        entry.kind === 'task' ? [entry.task] : entry.copies,
      ),
    ];
    const [summarized, names] = await Promise.all([
      this.taskService.withGroupSummaries(chapterId, drawn),
      displayNamesById(
        this.userRepo,
        drawn.flatMap((task) => [task.assignee_id, task.created_by]),
      ),
    ]);
    const withGroup = new Map(summarized.map((task) => [task.id, task]));
    const whole = (task: TaskView) => withGroup.get(task.id) ?? task;

    const done = doneSince.filter(given);
    return {
      waiting: {
        items: kept.waiting.map((task) => activityTaskRow(whole(task), names)),
        total: waiting.length,
      },
      open: {
        items: kept.open.flatMap((entry): ActivityTaskItem[] => {
          if (entry.kind === 'task') {
            return [
              { kind: 'task', task: activityTaskRow(whole(entry.task), names) },
            ];
          }
          const lead = leadOf(entry);
          const group = whole(lead).group;
          // A copy whose group can't be read is not drawn as one.
          if (!group) return [];
          return [
            {
              kind: 'group',
              group: activityTaskGroup(
                {
                  kind: 'group',
                  group,
                  copies: entry.copies,
                  shared: lead,
                  // Every copy is made with its group, in one write.
                  created_at: lead.created_at,
                },
                userId,
              ),
            },
          ];
        }),
        total: open.length,
        overdue: open.filter(overdueOf).length,
      },
      up_for_grabs: postings.filter((posting) => posting.created_by === userId),
      done_this_week: {
        total: done.length,
        confirmed: done.filter((task) => task.confirmed_at !== null).length,
      },
    };
  }

  /**
   * What is still open among `tasks`, a task for everyone once (while any
   * copy of it isn't marked done): overdue first, then soonest due, one with
   * no due date last, then the newest.
   */
  private openEntries(tasks: TaskView[]): OpenEntry[] {
    const entries: OpenEntry[] = [];
    const copiesOf = new Map<string, [TaskView, ...TaskView[]]>();
    for (const task of tasks) {
      if (task.group_id === null) {
        if (!isDone(task)) entries.push({ kind: 'task', task });
        continue;
      }
      const copies = copiesOf.get(task.group_id);
      if (copies) copies.push(task);
      else copiesOf.set(task.group_id, [task]);
    }
    for (const copies of copiesOf.values()) {
      if (copies.some((copy) => !isDone(copy))) {
        entries.push({ kind: 'group', copies });
      }
    }
    return entries.sort((a, b) => {
      const [first, second] = [leadOf(a), leadOf(b)];
      return (
        Number(overdueOf(b)) - Number(overdueOf(a)) ||
        ascendingNullsLast(first.due_date, second.due_date) ||
        ascendingNullsLast(first.due_at, second.due_at) ||
        ascendingNullsLast(second.created_at, first.created_at) ||
        ascendingNullsLast(second.id, first.id)
      );
    });
  }
}
