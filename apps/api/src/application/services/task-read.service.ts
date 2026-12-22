import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import type {
  ITaskRepository,
  TaskListCursor,
} from '#domain/repositories/task.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type {
  ActivityTaskReads,
  Task,
  TaskGroup,
  TaskGroupCopyState,
  TaskGroupSummary,
  TaskView,
} from '#domain/entities/task.entity';
import { TaskStatus } from '#domain/entities/task.entity';
import { OPEN_TASK_REPOSITORY } from '#domain/repositories/open-task.repository.interface';
import type { IOpenTaskRepository } from '#domain/repositories/open-task.repository.interface';
import { type TaskClock } from './task-clock';
import { instantOrThrow } from './instant-bound';
import { extensionStillFits } from '#domain/utils/task-extension';
import type { TaskExtensionRequest } from '#domain/entities/task-extension-request.entity';
import {
  TASK_EXTENSION_REQUEST_REPOSITORY,
  type ITaskExtensionRequestRepository,
} from '#domain/repositories/task-extension-request.repository.interface';
import { toDisplayStatus, TaskViewService } from './task-view.service';

/**
 * Narrows and pages {@link TaskReadService.list} (#4037). With no `limit` and no
 * `after`, the list is every matching task: what a build that sends no
 * parameters reads.
 */
export interface TaskListOptions {
  /** `true`: only confirmed tasks; `false`: only unconfirmed ones. */
  confirmed?: boolean;
  /** Only tasks in this stored status. */
  status?: TaskStatus;
  /** Only tasks this member created. */
  createdBy?: string;
  /** Only tasks marked done at or after this instant. */
  completedSince?: string;
  /** Resume after this row (the last of the page before). */
  after?: TaskListCursor;
  /** At most this many rows. */
  limit?: number;
}

/**
 * Whether a task is done, for the minutes' checkbox (`doneMarks`), and who
 * it went to and whether it is overdue, for every minutes reader's row
 * (#6051, #6245).
 */
export interface TaskDoneMark {
  done: boolean;
  /**
   * Not done and past its due (#6245). A task for everyone is overdue while
   * any copy not done is past its own due, as the board files its tile
   * (copies' dues can differ after an extension or a one-copy edit).
   */
  overdue: boolean;
  /** A task for everyone: how many of its copies are done. */
  group: { done: number; total: number } | null;
  who: {
    /** A task for everyone's audience; null for a task for one member. */
    audience: TaskGroupSummary['audience'] | null;
    /** The role's, group's or tier's name, when it went to one. */
    audience_name: string | null;
    /** The member, or the named people of a task for several. */
    assignee_ids: string[];
  };
}

/**
 * A task up for grabs on posted minutes (`followPostings`, #5508): the task
 * its claim made, or, while nobody has claimed it, a mark of its own.
 */
export type PostingFollow = { taskId: string } | { open: TaskDoneMark };

/** A copy's state with its display status, as a group row reads it (#5492). */
export type TaskGroupCopyView = TaskGroupCopyState & {
  stored_status: TaskStatus;
};

/**
 * One thing a member assigned, as {@link TaskReadService.activityLists} reads
 * it (#5492): a one-person task, or a task for everyone once, with its
 * group's progress, every copy's state and one copy whole.
 */
export type AssignedTaskItem =
  | { kind: 'task'; task: TaskView }
  | {
      kind: 'group';
      group: TaskGroupSummary;
      /** Every copy's state, with its display status, by id; never none. */
      copies: [TaskGroupCopyView, ...TaskGroupCopyView[]];
      /**
       * A copy not yet confirmed, whole: what the copies share (title,
       * description, due, points, proof) is read from it, since a group edit
       * leaves a confirmed copy as it was.
       */
      shared: Task;
      /** When the group was made. */
      created_at: string;
    };

/** Every task list Activity draws, as {@link TaskReadService.activityLists} reads them. */
export interface ActivityTaskLists {
  /**
   * The caller's tasks not yet confirmed, and those they marked done since
   * the week began, confirmed or not; newest first.
   */
  own: TaskView[];
  /** Finished tasks waiting on a confirm, someone else's, longest waiting first. */
  waiting: TaskView[];
  /** How many wait in all, past the limit. */
  waitingTotal: number;
  /** The newest tasks the caller made, a copy of a group each its own row. */
  made: TaskView[];
  /** What the caller assigned that isn't finished, a group counted once. */
  items: AssignedTaskItem[];
  /**
   * How many there are in all, past the limit, less the tasks the caller gave
   * themselves (#6253); `null` from a database that doesn't count them yet.
   */
  itemsTotal: number | null;
  /**
   * Display names of every assignee and creator on `own`, `waiting`, `made`
   * and the one-person tasks in `items`, read with them (#6061 step 2; a
   * group item's copies are not named): an id with no user row is
   * absent, and a missing name is empty. `null` from a database that doesn't
   * return them yet, when the caller reads the names itself.
   */
  names: Map<string, string> | null;
}

/**
 * What a member assigned that isn't finished, newest first, at most `limit`,
 * a task for everyone counted once however many copies it has (#5492): their
 * one-person tasks for someone else not yet confirmed (#6253) and their
 * groups with a copy not yet confirmed, each read newest first and capped in
 * SQL, then merged and cut.
 * A group draws every copy's state and one unconfirmed copy, whole, for what
 * the copies share (`activity_task_reads`).
 */
function assignedItems(
  reads: Pick<
    ActivityTaskReads,
    'singles' | 'made_groups' | 'copy_states' | 'shared'
  >,
  summaries: Map<string, TaskGroupSummary>,
  limit: number,
  clock: TaskClock,
): AssignedTaskItem[] {
  type Entry = { kind: 'task'; row: Task } | { kind: 'group'; row: TaskGroup };
  // Newest first, then the higher id, the order each list was read in.
  const newest = (a: Entry, b: Entry) =>
    Date.parse(b.row.created_at) - Date.parse(a.row.created_at) ||
    b.row.id.localeCompare(a.row.id);
  const kept = [
    ...reads.singles.map((row): Entry => ({ kind: 'task', row })),
    ...reads.made_groups.map((row): Entry => ({ kind: 'group', row })),
  ]
    .sort(newest)
    .slice(0, limit);

  const copiesOf = new Map<string, TaskGroupCopyView[]>();
  for (const state of reads.copy_states) {
    if (!state.group_id) continue;
    const list = copiesOf.get(state.group_id) ?? [];
    list.push(toDisplayStatus(state, clock));
    copiesOf.set(state.group_id, list);
  }
  const sharedOf = new Map(
    reads.shared.flatMap((row) => (row.group_id ? [[row.group_id, row]] : [])),
  );

  return kept.flatMap((entry): AssignedTaskItem[] => {
    if (entry.kind === 'task') {
      return [
        {
          kind: 'task',
          task: { ...toDisplayStatus(entry.row, clock), group: null },
        },
      ];
    }
    const summary = summaries.get(entry.row.id);
    const [first, ...rest] = copiesOf.get(entry.row.id) ?? [];
    const shared = sharedOf.get(entry.row.id);
    // Read together, so a group with a copy not confirmed has all three; the
    // guard keeps the item's type honest, and a finished group out.
    if (!summary || !first || !shared || summary.confirmed >= summary.total) {
      return [];
    }
    return [
      {
        kind: 'group',
        group: summary,
        copies: [first, ...rest],
        shared,
        created_at: entry.row.created_at,
      },
    ];
  });
}

/**
 * Every read of the chapter's tasks: one task, the lists, their counts, and
 * what a reader may see of each. It writes nothing and tells nobody.
 */
@Injectable()
export class TaskReadService {
  constructor(
    @Inject(TASK_REPOSITORY) private readonly taskRepo: ITaskRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(OPEN_TASK_REPOSITORY)
    private readonly openTaskRepo: IOpenTaskRepository,
    @Inject(TASK_EXTENSION_REQUEST_REPOSITORY)
    private readonly extensionRepo: ITaskExtensionRequestRepository,
    private readonly views: TaskViewService,
  ) {}

  async findById(id: string, chapterId: string): Promise<TaskView> {
    const task = await this.taskRepo.findById(id, chapterId);
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    const [view] = await this.views.withSubtasks(chapterId, [task]);
    return view;
  }

  /**
   * One live copy of each of these groups, by group id: for a link that
   * names a group whose linked copy was deleted (#6062). A group with no
   * copy left is left out.
   */
  async copyOfGroups(
    chapterId: string,
    groupIds: string[],
  ): Promise<Map<string, string>> {
    const ids = [...new Set(groupIds)];
    const copies =
      ids.length > 0
        ? await this.taskRepo.findGroupCopyStates(chapterId, ids)
        : [];
    const copyOf = new Map<string, string>();
    for (const copy of copies) {
      if (copy.group_id && !copyOf.has(copy.group_id)) {
        copyOf.set(copy.group_id, copy.id);
      }
    }
    return copyOf;
  }

  /**
   * What each of these tasks up for grabs stands for on posted minutes, by
   * posting id (#5508): an action item accepted as up for grabs keeps the
   * posting's id, not a task's. A claimed posting follows the task its claim
   * made; one still open (or given back) is a box not yet ticked, never
   * overdue, since the posting's own due is only for those who may see it
   * (`tasks.md` § Visibility); one whose claimed task was deleted is `null`,
   * an item with nothing to follow. Ids that name no posting (a task's) are
   * left out.
   */
  async followPostings(
    chapterId: string,
    ids: string[],
  ): Promise<Map<string, PostingFollow | null>> {
    const follows = new Map<string, PostingFollow | null>();
    if (ids.length === 0) return follows;
    for (const posting of await this.openTaskRepo.findByIds(chapterId, ids)) {
      if (posting.status === 'open') {
        follows.set(posting.id, {
          open: {
            done: false,
            overdue: false,
            group: null,
            // Nobody has it yet: the item's line keeps whoever the minutes
            // named.
            who: { audience: null, audience_name: null, assignee_ids: [] },
          },
        });
      } else {
        follows.set(
          posting.id,
          posting.claimed_task_id ? { taskId: posting.claimed_task_id } : null,
        );
      }
    }
    return follows;
  }

  /**
   * Whether each of these tasks is done, by task id, in two reads whatever
   * the count: a task for everyone is done once every copy is (#4295 step 3),
   * and comes with its counts. Tasks that no longer exist are left out. For
   * the checkboxes on posted minutes, with who each went to (#6051) and
   * whether it is overdue (#6245), which every minutes reader is told.
   */
  async doneMarks(
    chapterId: string,
    ids: string[],
  ): Promise<Map<string, TaskDoneMark>> {
    const tasks = await this.taskRepo.findByIds(chapterId, [...new Set(ids)]);
    const { summaries: groups, copies } = await this.views.readGroups(
      chapterId,
      tasks,
    );
    const clock = await this.views.clockFor([...tasks, ...copies]);
    // Each group's people, and whether any open copy is past its due, read
    // once however many of its copies are asked.
    const assigneesOf = new Map<string, string[]>();
    const lateGroups = new Set<string>();
    for (const copy of copies) {
      if (!copy.group_id) continue;
      const list = assigneesOf.get(copy.group_id) ?? [];
      list.push(copy.assignee_id);
      assigneesOf.set(copy.group_id, list);
      if (copy.status !== TaskStatus.COMPLETED && clock.isPastDue(copy)) {
        lateGroups.add(copy.group_id);
      }
    }
    const marks = new Map<string, TaskDoneMark>();
    for (const task of tasks) {
      const summary = task.group_id ? groups.get(task.group_id) : undefined;
      const group = summary
        ? { done: summary.done, total: summary.total }
        : null;
      const done = group
        ? group.total > 0 && group.done >= group.total
        : task.status === TaskStatus.COMPLETED;
      marks.set(task.id, {
        done,
        overdue:
          !done &&
          (summary ? lateGroups.has(summary.id) : clock.isPastDue(task)),
        group,
        who: summary
          ? {
              audience: summary.audience,
              audience_name: summary.target_name,
              // Named people only: a role, a group or everyone is said by
              // its name, however many copies it has.
              assignee_ids:
                summary.audience === 'people'
                  ? (assigneesOf.get(summary.id) ?? [])
                  : [],
            }
          : {
              audience: null,
              audience_name: null,
              assignee_ids: [task.assignee_id],
            },
      });
    }
    return marks;
  }

  /**
   * The chapter's tasks due or made since the given days, whole and without
   * their subtasks: for a background read of the record (#3930), never a
   * member's list.
   */
  async listSince(
    chapterId: string,
    since: { dueFrom: string; createdFrom: string },
  ): Promise<TaskView[]> {
    const tasks = await this.taskRepo.findSince(chapterId, since);
    return this.views.viewsOf(tasks);
  }

  /**
   * The chapter's requests for more time waiting on an officer (#6096), with
   * each task as Activity's rows read it, for every `tasks:manage` holder but
   * the member who asked, oldest first. A request its task has moved past
   * (done, handed over, re-dated or fixed) is left out.
   */
  async waitingExtensions(
    chapterId: string,
    viewerId: string,
    limit: number,
  ): Promise<{ request: TaskExtensionRequest; task: TaskView }[]> {
    // The viewer's own requests are left out by the read itself, so they
    // never take one of the `limit` places.
    const pending = await this.extensionRepo.listPending(
      chapterId,
      limit,
      viewerId,
    );
    if (pending.length === 0) return [];
    const tasks = await this.taskRepo.findByIds(
      chapterId,
      pending.map((row) => row.task_id),
    );
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const clock = await this.views.clockFor(tasks);
    return pending.flatMap((request) => {
      const task = byId.get(request.task_id);
      return task && extensionStillFits(task, request)
        ? [{ request, task: toDisplayStatus(task, clock) }]
        : [];
    });
  }

  /**
   * Marks the tasks the reader is assigned with whether they can't ask for
   * more time (#6096): reads their membership row (reusing the request store
   * on a read request, #8402), only when the list holds one of their own.
   */
  async withViewerStanding<T extends TaskView>(
    chapterId: string,
    userId: string,
    views: T[],
  ): Promise<T[]> {
    if (!views.some((view) => view.assignee_id === userId)) return views;
    // Unknown counts as able to ask: the API still refuses a blocked ask.
    let member: { extension_requests_blocked_at?: string | null } | null = null;
    try {
      member = await this.memberRepo.findByUserAndChapter(userId, chapterId);
    } catch {
      member = null;
    }
    const blocked = !!member?.extension_requests_blocked_at;
    return views.map((view) =>
      view.assignee_id === userId
        ? { ...view, extension_requests_blocked: blocked }
        : view,
    );
  }

  /**
   * The chapter's tasks for a `tasks:manage` holder, otherwise the caller's
   * own, newest first, narrowed and paged by `options` (#4037).
   */
  async list(
    chapterId: string,
    userId: string,
    isAdmin: boolean,
    options: TaskListOptions = {},
    /**
     * The follower entries the caller is in (#5473,
     * `TaskAudienceService.followEntriesOf`): a member's list then also holds
     * the tasks those follow, without their proof. Only the board's read
     * passes them; Activity's "my tasks" reads don't.
     */
    follows: readonly string[] = [],
  ): Promise<TaskView[]> {
    // The regex on the DTO lets a calendar-invalid instant (2026-02-30)
    // through, and Postgres would answer it with a 500.
    instantOrThrow('before', options.after?.created_at);
    const tasks = await this.taskRepo.findByChapter(chapterId, {
      ...options,
      // Last, so no option widens a member's read past their own tasks and
      // the ones their groups follow.
      ...(isAdmin
        ? {}
        : {
            assigneeId: userId,
            ...(follows.length > 0 ? { orFollowedBy: follows } : {}),
          }),
    });
    const views = await this.withViewerStanding(
      chapterId,
      userId,
      await this.views.withSubtasks(chapterId, tasks),
    );
    return isAdmin
      ? views
      : views.map((view) => this.asReadBy(view, userId, false));
  }

  /**
   * A task as one reader sees it (#5473): whole for its assignee and a
   * `tasks:manage` holder; for a follower, without its proof (the proof
   * photos and link), the assignee's reply or an officer's send-back
   * reason, which stay between the assignee and the officers.
   */
  asReadBy<T extends TaskView>(view: T, userId: string, isAdmin: boolean): T {
    if (isAdmin || view.assignee_id === userId) return view;
    // The assignee's reply and an officer's send-back reason are theirs too
    // (§ Photos, § Admin Confirmation): shown to the assignee and officers.
    return {
      ...view,
      proof_link: null,
      completion_note: null,
      sent_back_reason: null,
      // Why the assignee asked for more time is theirs and the officers'
      // too (#6096).
      extension: null,
      ...(view.photos
        ? { photos: view.photos.filter((photo) => photo.kind === 'reference') }
        : {}),
    };
  }

  /**
   * {@link list}'s tasks as bare rows (#5746), where `list` also reads each
   * task's subtasks, photos, series, group and the open task it was claimed
   * from. For a reader that draws only the task's own columns, such as
   * Given by you. The same rule as `list`: without
   * `tasks:manage`, only the caller's own tasks.
   */
  async listRows(
    chapterId: string,
    userId: string,
    isAdmin: boolean,
    query: TaskListOptions = {},
  ): Promise<TaskView[]> {
    instantOrThrow('before', query.after?.created_at);
    const tasks = await this.taskRepo.findByChapter(chapterId, {
      ...query,
      // Last, so no option widens a member's read past their own tasks.
      ...(isAdmin ? {} : { assigneeId: userId }),
    });
    return this.views.viewsOf(tasks);
  }

  /**
   * The caller's own open tasks as bare rows (`GET /v1/tasks?scope=mine_open`,
   * #8448): every task assigned to `userId` whose stored status is not
   * `COMPLETED`, for every caller whatever their permissions.
   */
  async listOwnOpen(
    chapterId: string,
    userId: string,
    options: TaskListOptions = {},
  ): Promise<TaskView[]> {
    instantOrThrow('before', options.after?.created_at);
    const tasks = await this.taskRepo.findByChapter(chapterId, {
      ...options,
      // Last, so no option can widen the read past the caller's own open rows.
      assigneeId: userId,
      open: true,
    });
    return this.views.viewsOf(tasks);
  }

  /** How many tasks {@link list} would return with no `limit`, counted in SQL. */
  async count(
    chapterId: string,
    userId: string,
    isAdmin: boolean,
    options: Pick<
      TaskListOptions,
      'confirmed' | 'status' | 'createdBy' | 'completedSince'
    > = {},
  ): Promise<number> {
    return this.taskRepo.countByChapter(chapterId, {
      ...options,
      ...(isAdmin ? {} : { assigneeId: userId }),
    });
  }

  /**
   * Every task list Activity draws for `userId`, from one request
   * (`ITaskRepository.readActivityTasks`, #6061), each with its group's
   * progress as `group`, as {@link list} gives it; `summarize` adds a read of
   * role and chapter-group names only when a group went to one. `canManage`
   * is the caller's `tasks:manage`: without it, every list but their own is
   * empty, since the others hold tasks they don't.
   */
  async activityLists(
    chapterId: string,
    userId: string,
    canManage: boolean,
    options: {
      /** The instant the week began: `own` also holds what was done since. */
      weekStart: Date;
      /** At most this many rows in each list but `own`. */
      limit: number;
      now?: Date;
    },
  ): Promise<ActivityTaskLists> {
    const { weekStart, limit, now = new Date() } = options;
    const reads = await this.taskRepo.readActivityTasks(chapterId, {
      userId,
      canManage,
      weekStart: weekStart.toISOString(),
      limit,
    });
    const groups = new Map<string, TaskGroup>();
    for (const group of [...reads.row_groups, ...reads.made_groups]) {
      groups.set(group.id, group);
    }
    const [summaries, clock] = await Promise.all([
      this.views.summarize(chapterId, [...groups.values()], reads.copy_states),
      this.views.clockFor(
        [
          ...reads.own,
          ...reads.waiting,
          ...reads.made,
          ...reads.singles,
          ...reads.copy_states,
        ],
        now,
      ),
    ]);
    const withGroup = (task: Task): TaskView => ({
      ...toDisplayStatus(task, clock),
      group: task.group_id ? (summaries.get(task.group_id) ?? null) : null,
    });
    return {
      own: reads.own.map(withGroup),
      waiting: reads.waiting.map(withGroup),
      waitingTotal: reads.waiting_total,
      made: reads.made.map(withGroup),
      items: assignedItems(reads, summaries, limit, clock),
      itemsTotal:
        typeof reads.items_total === 'number' ? reads.items_total : null,
      names: reads.names
        ? new Map(reads.names.map((user) => [user.id, user.display_name ?? '']))
        : null,
    };
  }
}
