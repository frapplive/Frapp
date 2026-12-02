import { Inject, Injectable } from '@nestjs/common';
import { isModuleEnabled } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type { OpenTaskView } from '#domain/entities/open-task.entity';
import {
  TaskStatus,
  type TaskGroupSummary,
  type TaskView,
} from '#domain/entities/task.entity';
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
import { TaskService, type TaskGroupCopyView } from './task.service';

/** Rows served in each list; the totals count past it. */
export const GIVEN_LIST_LIMIT = 25;

/** A completion waiting on a sign-off, with the proof that came with it. */
export interface ActivityGivenWaitingTask extends ActivityTask {
  /** How many proof photos came with the completion. */
  proof_photo_count: number;
  /** The link sent as proof, or null. */
  proof_link: string | null;
}

/**
 * What the caller gave out, for the Calendar's "Given by you"
 * (`spec/behavior/activity.md` § Given by you; #6449).
 */
export interface ActivityGiven {
  /** Marked done and waiting on a sign-off, longest waiting first. */
  waiting: { items: ActivityGivenWaitingTask[]; total: number };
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

/** What an open entry is ordered by. */
interface Due {
  due_date: string | null;
  due_at: string | null;
}

/** One thing still open: a one-person task, or a task for everyone once. */
type OpenEntry = { overdue: boolean; due: Due } & (
  | { kind: 'task'; task: TaskView }
  | {
      kind: 'group';
      group: TaskGroupSummary;
      /** Every copy's state, confirmed ones included. */
      copies: [TaskGroupCopyView, ...TaskGroupCopyView[]];
      /** A copy not yet confirmed, whole, for what the copies share. */
      shared: TaskView;
    }
);

const isDone = (task: { stored_status: TaskStatus }) =>
  task.stored_status === TaskStatus.COMPLETED;
const isOverdue = (task: { status: TaskStatus }) =>
  task.status === TaskStatus.OVERDUE;

/** By day, then by time within the day, nothing set last. */
const byDue = (a: Due, b: Due) =>
  ascendingNullsLast(a.due_date, b.due_date) ||
  ascendingNullsLast(a.due_at, b.due_at);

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
 * each copy of a task for everyone included, and every copy's state of the
 * groups those belong to. That is bounded by open work, not by the chapter's
 * history, but it is rows, not a count in SQL: an officer with thousands of
 * unconfirmed copies out would want this moved into `activity_task_reads`.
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

    const [unconfirmed, confirmedSince, postings] = await Promise.all([
      this.taskService.listRows(chapterId, userId, true, {
        createdBy: userId,
        confirmed: false,
      }),
      // Only the confirmed ones: what was marked done this week and still
      // waits is already among `unconfirmed`.
      this.taskService.listRows(chapterId, userId, true, {
        createdBy: userId,
        status: TaskStatus.COMPLETED,
        confirmed: true,
        completedSince: options.weekStart.toISOString(),
      }),
      this.openTaskService.list(chapterId, userId, true, {
        createdBy: userId,
      }),
    ]);
    // A one-person task the caller gave themselves is in their own To do.
    // Their copy of a task for everyone stays: it is part of what they gave.
    const given = (task: TaskView) =>
      task.group_id !== null || task.assignee_id !== userId;

    const groups = await this.taskService.groupsWithCopies(
      chapterId,
      unconfirmed,
    );

    // Confirming your own completion is refused, so it never waits on you.
    const waiting = unconfirmed
      .filter((task) => isDone(task) && task.assignee_id !== userId)
      .sort((a, b) => ascendingNullsLast(a.completed_at, b.completed_at));
    const open = this.openEntries(unconfirmed.filter(given), groups);

    const kept = {
      waiting: waiting.slice(0, GIVEN_LIST_LIMIT),
      open: open.slice(0, GIVEN_LIST_LIMIT),
    };
    // Names for the rows that draw one; a group's row draws none.
    const named = [
      ...kept.waiting,
      ...kept.open.flatMap((entry) =>
        entry.kind === 'task' ? [entry.task] : [],
      ),
    ];
    const [names, proofPhotos] = await Promise.all([
      displayNamesById(
        this.userRepo,
        named.flatMap((task) => [task.assignee_id, task.created_by]),
      ),
      this.taskService.proofPhotoCounts(
        chapterId,
        kept.waiting.map((task) => task.id),
      ),
    ]);
    const row = (task: TaskView): ActivityTask =>
      activityTaskRow(
        {
          ...task,
          group: task.group_id
            ? (groups.summaries.get(task.group_id) ?? null)
            : null,
        },
        names,
      );

    const weekStart = options.weekStart.getTime();
    const doneAndWaiting = unconfirmed.filter(
      (task) =>
        given(task) &&
        isDone(task) &&
        task.completed_at !== null &&
        new Date(task.completed_at).getTime() >= weekStart,
    ).length;
    const doneAndConfirmed = confirmedSince.filter(given).length;

    return {
      waiting: {
        items: kept.waiting.map((task) => ({
          ...row(task),
          proof_photo_count: proofPhotos.get(task.id) ?? 0,
          proof_link: task.proof_link ?? null,
        })),
        total: waiting.length,
      },
      open: {
        items: kept.open.map((entry): ActivityTaskItem =>
          entry.kind === 'task'
            ? { kind: 'task', task: row(entry.task) }
            : {
                kind: 'group',
                group: activityTaskGroup(
                  {
                    kind: 'group',
                    group: entry.group,
                    copies: entry.copies,
                    // The row's due is the soonest still owed, the one it
                    // is ordered by; copies' dues can differ after an
                    // extension or an edit of one copy.
                    shared: { ...entry.shared, ...entry.due },
                    // Every copy is made with its group, in one write.
                    created_at: entry.shared.created_at,
                  },
                  userId,
                ),
              },
        ),
        total: open.length,
        overdue: open.filter((entry) => entry.overdue).length,
      },
      up_for_grabs: postings,
      done_this_week: {
        total: doneAndWaiting + doneAndConfirmed,
        confirmed: doneAndConfirmed,
      },
    };
  }

  /**
   * What is still open among `tasks`, a task for everyone once (while any
   * copy of it isn't marked done): overdue first, then soonest due, one with
   * no due date last, then the newest. A task for everyone is overdue while
   * any copy is, and due when its soonest copy still owed is. One whose
   * group can no longer be read (deleted since `tasks` was) is left out.
   */
  private openEntries(
    tasks: TaskView[],
    groups: Awaited<ReturnType<TaskService['groupsWithCopies']>>,
  ): OpenEntry[] {
    const entries: OpenEntry[] = [];
    const sharedOf = new Map<string, TaskView>();
    for (const task of tasks) {
      if (task.group_id !== null) {
        // Any unconfirmed copy says what the copies share; keep an open one
        // when there is one.
        const held = sharedOf.get(task.group_id);
        if (!held || (isDone(held) && !isDone(task))) {
          sharedOf.set(task.group_id, task);
        }
      } else if (!isDone(task)) {
        entries.push({
          kind: 'task',
          task,
          overdue: isOverdue(task),
          due: { due_date: task.due_date, due_at: task.due_at ?? null },
        });
      }
    }
    for (const [groupId, shared] of sharedOf) {
      const group = groups.summaries.get(groupId);
      const [first, ...rest] = groups.copies.get(groupId) ?? [];
      if (!group || !first) continue;
      const copies: [TaskGroupCopyView, ...TaskGroupCopyView[]] = [
        first,
        ...rest,
      ];
      const owed = copies.filter((copy) => !isDone(copy)).sort(byDue);
      if (owed.length === 0) continue;
      entries.push({
        kind: 'group',
        group,
        copies,
        shared,
        overdue: owed.some(isOverdue),
        due: { due_date: owed[0].due_date, due_at: owed[0].due_at ?? null },
      });
    }
    const madeAt = (entry: OpenEntry) =>
      entry.kind === 'task' ? entry.task : entry.shared;
    return entries.sort(
      (a, b) =>
        Number(b.overdue) - Number(a.overdue) ||
        byDue(a.due, b.due) ||
        ascendingNullsLast(madeAt(b).created_at, madeAt(a).created_at) ||
        ascendingNullsLast(madeAt(b).id, madeAt(a).id),
    );
  }
}
