import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ITaskRepository } from '#domain/repositories/task.repository.interface';
import { Task, TaskStatus } from '#domain/entities/task.entity';
import type { TaskExtensionRequest } from '#domain/entities/task-extension-request.entity';
import {
  noDetails,
  baseTask,
  asView,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';

describe('TaskReadService', () => {
  let mockTaskRepo: TaskServices['mockTaskRepo'];
  let mockMemberRepo: TaskServices['mockMemberRepo'];
  let mockNotificationService: TaskServices['mockNotificationService'];
  let mockExtensionRepo: TaskServices['mockExtensionRepo'];
  let taskReads: TaskServices['taskReads'];
  let taskViews: TaskServices['taskViews'];

  beforeEach(async () => {
    ({
      mockTaskRepo,
      mockMemberRepo,
      mockNotificationService,
      mockExtensionRepo,
      taskReads,
      taskViews,
    } = await taskServices());
  });

  describe('activityLists (#5492, #6061)', () => {
    const NOW = new Date('2026-11-18T12:00:00.000Z');
    /** `n` minutes before NOW, so a higher `n` is older. */
    const ago = (n: number) =>
      new Date(NOW.getTime() - n * 60_000).toISOString();
    const single = (n: number): Task => ({
      ...baseTask,
      id: `single-${String(n).padStart(2, '0')}`,
      assignee_id: `user-${n}`,
      created_at: ago(n),
    });
    const groupRow = (id: string, minutesAgo: number) => ({
      id,
      chapter_id: 'ch-1',
      created_by: 'admin-1',
      audience: 'everyone' as const,
      target_id: null,
      target_name: null,
      created_at: ago(minutesAgo),
    });
    const copiesOf = (
      groupId: string,
      count: number,
      over: (i: number) => Partial<Task> = () => ({}),
    ): Task[] =>
      Array.from({ length: count }, (_, i) => ({
        ...baseTask,
        id: `${groupId}-copy-${String(i).padStart(2, '0')}`,
        assignee_id: `member-${i}`,
        group_id: groupId,
        created_at: ago(10),
        ...over(i),
      }));
    const WEEK_START = new Date('2026-11-16T00:00:00.000Z');
    type Reads = Awaited<ReturnType<ITaskRepository['readActivityTasks']>>;
    const stateOf = ({
      id,
      group_id,
      assignee_id,
      status,
      points_awarded,
      due_date,
      due_at,
    }: Task) => ({
      id,
      group_id,
      assignee_id,
      status,
      points_awarded,
      due_date,
      due_at,
    });
    /**
     * What `activity_task_reads` answers, as the function works it out: the
     * made groups capped at `limit`, every copy of a group drawn (by id), and
     * the lowest-id unconfirmed copy of each made group whole.
     */
    const serve = ({
      singles = [],
      groups = [],
      copies = [],
      own = [],
      waiting = [],
      waitingTotal = waiting.length,
      itemsTotal,
      made = [],
      rowGroups = [],
      limit = 25,
    }: {
      singles?: Task[];
      groups?: ReturnType<typeof groupRow>[];
      copies?: Task[];
      own?: Task[];
      waiting?: Task[];
      waitingTotal?: number;
      itemsTotal?: number;
      made?: Task[];
      rowGroups?: ReturnType<typeof groupRow>[];
      limit?: number;
    }) => {
      const madeGroups = groups.slice(0, limit);
      const drawn = new Set(
        [...madeGroups, ...rowGroups].map((group) => group.id),
      );
      const sorted = [...copies].sort((a, b) => a.id.localeCompare(b.id));
      const reads: Reads = {
        own,
        waiting,
        waiting_total: waitingTotal,
        ...(itemsTotal === undefined ? {} : { items_total: itemsTotal }),
        made,
        singles: singles.slice(0, limit),
        made_groups: madeGroups,
        row_groups: rowGroups,
        copy_states: sorted
          .filter((copy) => drawn.has(copy.group_id!))
          .map(stateOf),
        shared: madeGroups.flatMap((group) => {
          const open = sorted.find(
            (copy) => copy.group_id === group.id && !copy.points_awarded,
          );
          return open ? [open] : [];
        }),
      };
      mockTaskRepo.readActivityTasks.mockResolvedValue(reads);
    };
    const items = async (limit = 25) =>
      (
        await taskReads.activityLists('ch-1', 'admin-1', true, {
          weekStart: WEEK_START,
          limit,
          now: NOW,
        })
      ).items;

    it('says it has no count from a database that does not count (#6253)', async () => {
      serve({});

      const lists = await taskReads.activityLists('ch-1', 'admin-1', true, {
        weekStart: WEEK_START,
        limit: 25,
        now: NOW,
      });

      expect(lists.itemsTotal).toBeNull();
    });

    it('hands on the names read with the lists, a missing name as empty (#6061 step 2)', async () => {
      serve({});
      const lists = () =>
        taskReads.activityLists('ch-1', 'admin-1', true, {
          weekStart: WEEK_START,
          limit: 25,
          now: NOW,
        });

      // A database before the migration sends none: the caller reads them.
      expect((await lists()).names).toBeNull();

      mockTaskRepo.readActivityTasks.mockResolvedValue({
        ...(await mockTaskRepo.readActivityTasks.mock.results[0].value),
        names: [
          { id: 'admin-1', display_name: 'Ada Admin' },
          { id: 'member-1', display_name: null },
        ],
      });
      expect((await lists()).names).toEqual(
        new Map([
          ['admin-1', 'Ada Admin'],
          ['member-1', ''],
        ]),
      );
    });

    it('reads every list in one request, scoped to the caller', async () => {
      serve({});

      await taskReads.activityLists('ch-1', 'member-1', false, {
        weekStart: WEEK_START,
        limit: 25,
        now: NOW,
      });

      expect(mockTaskRepo.readActivityTasks).toHaveBeenCalledTimes(1);
      expect(mockTaskRepo.readActivityTasks).toHaveBeenCalledWith('ch-1', {
        userId: 'member-1',
        canManage: false,
        weekStart: '2026-11-16T00:00:00.000Z',
        limit: 25,
      });
      // Nothing else is read: the groups and their copies came with it.
      expect(mockTaskRepo.findByChapter).not.toHaveBeenCalled();
      expect(mockTaskRepo.findGroups).not.toHaveBeenCalled();
      expect(mockTaskRepo.findGroupCopyStates).not.toHaveBeenCalled();
      expect(mockTaskRepo.findByIds).not.toHaveBeenCalled();
    });

    it('gives each row its group’s progress and its display status at `now`', async () => {
      const copies = copiesOf('group-1', 3, (i) =>
        i === 0
          ? {
              assignee_id: 'admin-1',
              due_date: '2026-11-01',
            }
          : i === 1
            ? {
                status: TaskStatus.COMPLETED,
                completed_at: ago(30),
                confirmed_at: ago(20),
                points_awarded: true,
              }
            : { status: TaskStatus.COMPLETED, completed_at: ago(30) },
      );
      const solo = { ...single(1), assignee_id: 'admin-1' };
      serve({
        own: [copies[0], solo],
        waiting: [copies[2]],
        waitingTotal: 31,
        itemsTotal: 40,
        made: [copies[2], solo],
        rowGroups: [groupRow('group-1', 10)],
        copies,
      });

      const lists = await taskReads.activityLists('ch-1', 'admin-1', true, {
        weekStart: WEEK_START,
        limit: 25,
        now: NOW,
      });

      const progress = expect.objectContaining({
        id: 'group-1',
        total: 3,
        done: 2,
        confirmed: 1,
      });
      expect(lists.own).toEqual([
        expect.objectContaining({
          id: copies[0].id,
          status: TaskStatus.OVERDUE,
          stored_status: TaskStatus.TODO,
          group: progress,
        }),
        expect.objectContaining({ id: solo.id, group: null }),
      ]);
      expect(lists.waiting).toEqual([
        expect.objectContaining({ id: copies[2].id, group: progress }),
      ]);
      expect(lists.waitingTotal).toBe(31);
      // Counted in SQL past the cap (#6253); `null` from a database that
      // doesn't count them yet.
      expect(lists.itemsTotal).toBe(40);
      expect(lists.made.map((task) => task.group?.id ?? null)).toEqual([
        'group-1',
        null,
      ]);
    });

    it('counts a task for everyone once: 30 copies and 26 one-person tasks are 25 items', async () => {
      // 26 one-person tasks, made 1 to 26 minutes ago, and one group of 30
      // copies made 9.5 minutes ago, between them.
      serve({
        singles: Array.from({ length: 26 }, (_, i) => single(i + 1)),
        groups: [groupRow('group-1', 9.5)],
        copies: copiesOf('group-1', 30, (i) =>
          i < 4 ? { status: TaskStatus.COMPLETED, completed_at: ago(5) } : {},
        ),
      });

      const list = await items();

      expect(list).toHaveLength(25);
      expect(list.map((item) => item.kind === 'group')).toEqual(
        Array.from({ length: 25 }, (_, i) => i === 9),
      );
      // Newest first; the group sits in its place, and the two oldest
      // one-person tasks fall past the 25.
      expect(
        list.map((item) =>
          item.kind === 'task' ? item.task.id : item.group.id,
        ),
      ).toEqual([
        ...Array.from({ length: 9 }, (_, i) => single(i + 1).id),
        'group-1',
        ...Array.from({ length: 15 }, (_, i) => single(i + 10).id),
      ]);
      const group = list[9];
      expect(group).toEqual(
        expect.objectContaining({
          kind: 'group',
          created_at: ago(9.5),
          group: expect.objectContaining({ total: 30, done: 4, confirmed: 0 }),
          shared: expect.objectContaining({ id: 'group-1-copy-00' }),
        }),
      );
      expect(group.kind === 'group' && group.copies).toHaveLength(30);
    });

    it('cuts a group that falls past the limit once merged', async () => {
      serve({
        singles: Array.from({ length: 3 }, (_, i) => single(i + 1)),
        groups: [groupRow('group-new', 1.5), groupRow('group-old', 50)],
        copies: [...copiesOf('group-new', 3), ...copiesOf('group-old', 3)],
        limit: 2,
      });

      const cut = await items(2);

      expect(
        cut.map((item) =>
          item.kind === 'task' ? item.task.id : item.group.id,
        ),
      ).toEqual(['single-01', 'group-new']);
    });

    it('reads what the copies share from one not yet confirmed', async () => {
      // A group edit leaves a confirmed copy as it was.
      serve({
        groups: [groupRow('group-1', 5)],
        copies: copiesOf('group-1', 3, (i) =>
          i === 0
            ? {
                title: 'Old title',
                status: TaskStatus.COMPLETED,
                confirmed_at: ago(4),
                points_awarded: true,
              }
            : { title: 'New title' },
        ),
      });

      const [item] = await items();

      expect(item.kind === 'group' && item.shared).toEqual(
        expect.objectContaining({ id: 'group-1-copy-01', title: 'New title' }),
      );
    });

    it('leaves out a group with every copy confirmed', async () => {
      // The function leaves such a group out; were one to arrive, it is not
      // drawn as unfinished.
      const copies = copiesOf('group-1', 3, () => ({
        status: TaskStatus.COMPLETED,
        completed_at: ago(6),
        confirmed_at: ago(4),
        points_awarded: true,
      }));
      serve({ singles: [single(1)], groups: [groupRow('group-1', 5)], copies });

      const list = await items();

      expect(list.map((item) => item.kind)).toEqual(['task']);
    });

    it('gives each copy and one-person task its display status at `now`', async () => {
      serve({
        singles: [{ ...single(1), due_date: '2026-11-01' }],
        groups: [groupRow('group-1', 5)],
        copies: copiesOf('group-1', 2, (i) => ({
          due_date: i === 0 ? '2026-11-01' : '2026-12-01',
        })),
      });

      const [task, group] = await items();

      expect(task).toEqual({
        kind: 'task',
        task: expect.objectContaining({
          status: TaskStatus.OVERDUE,
          stored_status: TaskStatus.TODO,
          group: null,
        }),
      });
      expect(
        group.kind === 'group' &&
          group.copies.map((copy) => [copy.status, copy.stored_status]),
      ).toEqual([
        [TaskStatus.OVERDUE, TaskStatus.TODO],
        [TaskStatus.TODO, TaskStatus.TODO],
      ]);
    });
  });

  describe('list', () => {
    it('should list tasks by chapter when admin', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([baseTask]);

      const result = await taskReads.list('ch-1', 'user-1', true);

      expect(mockTaskRepo.findByChapter).toHaveBeenCalledWith('ch-1', {});
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        ...asView(baseTask),
        photos: [],
        subtasks: [],
        series: null,
        group: null,
        open_task_id: null,
        followed_by_name: null,
        extension: null,
        extension_requests_blocked: false,
      });
    });

    it('should list tasks by assignee when not admin', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([baseTask]);

      const result = await taskReads.list('ch-1', 'user-1', false);

      expect(mockTaskRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        assigneeId: 'user-1',
      });
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        ...asView(baseTask),
        photos: [],
        subtasks: [],
        series: null,
        group: null,
        open_task_id: null,
        followed_by_name: null,
        extension: null,
        extension_requests_blocked: false,
      });
    });

    it('passes paging and filters through, and keeps a member to their own tasks', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([]);
      const after = { created_at: '2026-01-01T00:00:00+00:00', id: 'task-9' };

      await taskReads.list('ch-1', 'user-1', false, {
        confirmed: true,
        after,
        limit: 50,
      });

      expect(mockTaskRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        confirmed: true,
        after,
        limit: 50,
        assigneeId: 'user-1',
      });
    });

    it('listRows: bare rows, a member only their own (#5746)', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([baseTask]);

      const result = await taskReads.listRows('ch-1', 'user-1', false, {
        // A member's option can't widen the read past their own tasks.
        createdBy: 'user-2',
        status: TaskStatus.COMPLETED,
      });

      expect(mockTaskRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        createdBy: 'user-2',
        status: TaskStatus.COMPLETED,
        assigneeId: 'user-1',
      });
      // None of what `list` adds to a task: no subtask, photo, series or
      // open-task read.
      expect(result).toEqual([asView(baseTask)]);
      expect(mockTaskRepo.findSubtasks).not.toHaveBeenCalled();
      expect(mockTaskRepo.findPhotos).not.toHaveBeenCalled();
      expect(mockTaskRepo.findSeries).not.toHaveBeenCalled();
      expect(mockTaskRepo.readTaskDetails).not.toHaveBeenCalled();
    });

    it('listRows: a tasks:manage holder reads the chapter as asked', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([]);

      await taskReads.listRows('ch-1', 'user-1', true, { createdBy: 'user-1' });

      expect(mockTaskRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        createdBy: 'user-1',
      });
    });

    it('listOwnOpen: pins assigneeId and open last and returns display status beside stored_status (#8448)', async () => {
      const pastDueTask = {
        ...baseTask,
        status: TaskStatus.TODO,
        due_date: '2020-01-01',
      };
      mockTaskRepo.findByChapter.mockResolvedValue([pastDueTask]);

      const result = await taskReads.listOwnOpen('ch-1', 'user-1', {
        limit: 200,
        // Caller options must never widen past the caller's own open tasks.
        assigneeId: 'other-user',
        open: false,
      } as never);

      expect(mockTaskRepo.findByChapter).toHaveBeenCalledWith('ch-1', {
        limit: 200,
        assigneeId: 'user-1',
        open: true,
      });
      expect(result).toEqual([
        expect.objectContaining({
          id: pastDueTask.id,
          status: TaskStatus.OVERDUE,
          stored_status: TaskStatus.TODO,
        }),
      ]);
      expect(mockTaskRepo.findSubtasks).not.toHaveBeenCalled();
      expect(mockTaskRepo.findPhotos).not.toHaveBeenCalled();
      expect(mockTaskRepo.findSeries).not.toHaveBeenCalled();
      expect(mockTaskRepo.readTaskDetails).not.toHaveBeenCalled();
    });

    it('refuses a calendar-invalid cursor with a 400, not a database 500', async () => {
      await expect(
        taskReads.list('ch-1', 'user-1', true, {
          after: { created_at: '2026-02-30T00:00:00Z', id: 'task-9' },
          limit: 50,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockTaskRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('counts in SQL, a member only their own', async () => {
      mockTaskRepo.countByChapter.mockResolvedValue(3);

      await expect(
        taskReads.count('ch-1', 'user-1', false, { confirmed: false }),
      ).resolves.toBe(3);
      expect(mockTaskRepo.countByChapter).toHaveBeenCalledWith('ch-1', {
        confirmed: false,
        assigneeId: 'user-1',
      });
    });

    it('should display OVERDUE status for past-due tasks', async () => {
      const pastDue = new Date();
      // Two days: yesterday in UTC may still be today for the assignee.
      pastDue.setDate(pastDue.getDate() - 2);
      const overdueTask: Task = {
        ...baseTask,
        status: TaskStatus.TODO,
        due_date: pastDue.toISOString().slice(0, 10),
      };
      mockTaskRepo.findByChapter.mockResolvedValue([overdueTask]);

      const result = await taskReads.list('ch-1', 'user-1', true);

      expect(result[0].status).toBe(TaskStatus.OVERDUE);
    });

    /**
     * 7:30 PM Monday, November 16 in New York, 4:30 PM in Los Angeles, and
     * already Tuesday in UTC (#8008).
     */
    describe('on the evening of the due day, west of Greenwich', () => {
      const EVENING = new Date('2026-11-17T00:30:00.000Z');
      const dueToday = { due_date: '2026-11-16', due_at: null };

      beforeEach(() => {
        jest.useFakeTimers({ now: EVENING });
        mockNotificationService.timeZonesFor.mockImplementation((ids) =>
          Promise.resolve(
            new Map(
              ids.map((id) => [
                id,
                id === 'user-utc' ? 'UTC' : 'America/New_York',
              ]),
            ),
          ),
        );
      });
      afterEach(() => jest.useRealTimers());

      it('keeps a task open until the day ends for its assignee, whoever reads it', async () => {
        mockTaskRepo.findByChapter.mockResolvedValue([
          { ...baseTask, id: 'mine', assignee_id: 'user-1', ...dueToday },
          { ...baseTask, id: 'theirs', assignee_id: 'user-utc', ...dueToday },
        ]);

        const expected = [
          ['mine', TaskStatus.TODO],
          ['theirs', TaskStatus.OVERDUE],
        ];
        const shown = (views: { id: string; status: TaskStatus }[]) =>
          views.map((view) => [view.id, view.status]);
        expect(shown(await taskReads.list('ch-1', 'admin-1', true))).toEqual(
          expected,
        );
        // What Given by you counts its overdue from.
        expect(
          shown(await taskReads.listRows('ch-1', 'admin-1', true)),
        ).toEqual(expected);

        jest.setSystemTime(new Date('2026-11-17T05:00:00.000Z'));
        const [mine] = await taskReads.list('ch-1', 'admin-1', true);
        expect(mine.status).toBe(TaskStatus.OVERDUE);
      });

      it("reads each copy of a group's task by its own member's day", async () => {
        const copies = ['user-1', 'user-utc'].map((assignee_id) => ({
          ...baseTask,
          id: `copy-${assignee_id}`,
          group_id: 'group-1',
          assignee_id,
          ...dueToday,
        }));
        mockTaskRepo.findByIds.mockResolvedValue([copies[0]]);
        mockTaskRepo.findGroups.mockResolvedValue([
          {
            id: 'group-1',
            chapter_id: 'ch-1',
            created_by: 'admin-1',
            audience: 'everyone' as const,
            target_id: null,
            target_name: null,
            created_at: '2026-11-10T00:00:00.000Z',
          },
        ]);
        mockTaskRepo.findGroupCopies.mockResolvedValue(copies);

        // The group is late once any member's copy is.
        const marks = await taskReads.doneMarks('ch-1', ['copy-user-1']);
        expect(marks.get('copy-user-1')?.overdue).toBe(true);

        mockTaskRepo.findGroupCopies.mockResolvedValue([copies[0]]);
        const early = await taskReads.doneMarks('ch-1', ['copy-user-1']);
        expect(early.get('copy-user-1')?.overdue).toBe(false);
      });

      it("reads a group's copies in Activity by their own members' days, whoever else is on the page", async () => {
        const copies = ['user-1', 'user-utc'].map((assignee_id) => ({
          ...baseTask,
          id: `copy-${assignee_id}`,
          group_id: 'group-1',
          assignee_id,
          ...dueToday,
        }));
        const group = {
          id: 'group-1',
          chapter_id: 'ch-1',
          created_by: 'admin-1',
          audience: 'everyone' as const,
          target_id: null,
          target_name: null,
          created_at: '2026-11-10T00:00:00.000Z',
        };
        // The members appear only in the copies' states.
        mockTaskRepo.readActivityTasks.mockResolvedValue({
          own: [],
          waiting: [],
          waiting_total: 0,
          made: [],
          singles: [],
          made_groups: [group],
          row_groups: [],
          copy_states: copies,
          shared: [copies[0]],
          items_total: 1,
          names: [],
        });

        const { items } = await taskReads.activityLists(
          'ch-1',
          'admin-1',
          true,
          {
            weekStart: new Date('2026-11-15T05:00:00.000Z'),
            limit: 25,
          },
        );
        expect(items).toHaveLength(1);
        expect(
          items[0].kind === 'group' &&
            items[0].copies.map((copy) => copy.status),
        ).toEqual([TaskStatus.TODO, TaskStatus.OVERDUE]);
      });

      it("answers isPastDue by the assignee's day, for a series' open copy", async () => {
        const task = { ...baseTask, ...dueToday };
        expect(
          await taskViews.isPastDue({ ...task, assignee_id: 'user-1' }),
        ).toBe(false);
        expect(
          await taskViews.isPastDue({ ...task, assignee_id: 'user-utc' }),
        ).toBe(true);
      });

      it("shows a request for more time on a task by its assignee's day", async () => {
        const tasks = ['user-1', 'user-utc'].map((assignee_id) => ({
          ...baseTask,
          id: `task-${assignee_id}`,
          assignee_id,
          ...dueToday,
        }));
        mockTaskRepo.findByIds.mockResolvedValue(tasks);
        mockExtensionRepo.listPending.mockResolvedValue(
          tasks.map((task) => ({
            id: `request-${task.id}`,
            task_id: task.id,
            requester_id: task.assignee_id,
            from_due_date: task.due_date,
            from_due_at: null,
          })),
        );

        const waiting = await taskReads.waitingExtensions(
          'ch-1',
          'admin-1',
          25,
        );
        expect(waiting.map(({ task }) => task.status)).toEqual([
          TaskStatus.TODO,
          TaskStatus.OVERDUE,
        ]);
      });
    });

    it('is never overdue with no due date (#5761)', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([
        { ...baseTask, status: TaskStatus.TODO, due_date: null },
      ]);

      const result = await taskReads.list('ch-1', 'user-1', true);

      expect(result[0].status).toBe(TaskStatus.TODO);
    });

    it('is overdue from the minute of a due time, not the day after (#4003)', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const passed: Task = {
        ...baseTask,
        id: 'passed',
        due_date: today,
        due_at: new Date(Date.now() - 60_000).toISOString(),
      };
      const ahead: Task = {
        ...baseTask,
        id: 'ahead',
        due_date: today,
        due_at: new Date(Date.now() + 60 * 60_000).toISOString(),
      };
      mockTaskRepo.findByChapter.mockResolvedValue([passed, ahead]);

      const result = await taskReads.list('ch-1', 'user-1', true);

      expect(result.map((task) => task.status)).toEqual([
        TaskStatus.OVERDUE,
        TaskStatus.TODO,
      ]);
    });

    /**
     * The point of `stored_status` (#1051): `OVERDUE` collapses TODO and
     * IN_PROGRESS into one indistinct rendered value, and the transition table
     * is checked against the stored one. Without this field a client cannot
     * tell which transition is legal, so it cannot offer the assignee any
     * action on an overdue task at all.
     */
    it('carries the stored status alongside a derived OVERDUE', async () => {
      const pastDue = new Date();
      pastDue.setDate(pastDue.getDate() - 2);
      const dueDate = pastDue.toISOString().slice(0, 10);
      mockTaskRepo.findByChapter.mockResolvedValue([
        { ...baseTask, id: 'a', status: TaskStatus.TODO, due_date: dueDate },
        {
          ...baseTask,
          id: 'b',
          status: TaskStatus.IN_PROGRESS,
          due_date: dueDate,
        },
      ]);

      const result = await taskReads.list('ch-1', 'user-1', true);

      // Both render identically...
      expect(result.map((t) => t.status)).toEqual([
        TaskStatus.OVERDUE,
        TaskStatus.OVERDUE,
      ]);
      // ...and are told apart only by the stored value.
      expect(result.map((t) => t.stored_status)).toEqual([
        TaskStatus.TODO,
        TaskStatus.IN_PROGRESS,
      ]);
    });

    // The guard the ternary rewrite could silently lose. Without this, dropping
    // the `TODO || IN_PROGRESS` term keeps every other test green, and a
    // COMPLETED task past its due date would render OVERDUE — grouping into the
    // wrong board column and hiding Confirm, so its points are never awarded.
    it('never derives OVERDUE for a COMPLETED task past its due date', async () => {
      const pastDue = new Date();
      pastDue.setDate(pastDue.getDate() - 1);
      mockTaskRepo.findByChapter.mockResolvedValue([
        {
          ...baseTask,
          status: TaskStatus.COMPLETED,
          due_date: pastDue.toISOString().slice(0, 10),
        },
      ]);

      const result = await taskReads.list('ch-1', 'user-1', true);

      expect(result[0].status).toBe(TaskStatus.COMPLETED);
      expect(result[0].stored_status).toBe(TaskStatus.COMPLETED);
    });

    it('reports stored_status unchanged when nothing is derived', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([
        { ...baseTask, status: TaskStatus.COMPLETED },
      ]);

      const result = await taskReads.list('ch-1', 'user-1', true);

      expect(result[0].status).toBe(TaskStatus.COMPLETED);
      expect(result[0].stored_status).toBe(TaskStatus.COMPLETED);
    });
  });

  describe('findById', () => {
    it('should return task by id', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);

      const result = await taskReads.findById('task-1', 'ch-1');

      expect(mockTaskRepo.findById).toHaveBeenCalledWith('task-1', 'ch-1');
      expect(result).toEqual({
        ...asView(baseTask),
        photos: [],
        subtasks: [],
        series: null,
        group: null,
        open_task_id: null,
        followed_by_name: null,
        extension: null,
      });
    });

    it('should throw NotFoundException when task not found', async () => {
      mockTaskRepo.findById.mockResolvedValue(null);

      await expect(taskReads.findById('task-1', 'ch-1')).rejects.toThrow(
        NotFoundException,
      );
      await expect(taskReads.findById('task-1', 'ch-1')).rejects.toThrow(
        'Task not found',
      );
    });
  });

  describe('asking for more time and fixed deadlines (#6096)', () => {
    const request = (
      over: Partial<TaskExtensionRequest> = {},
    ): TaskExtensionRequest => ({
      id: 'req-1',
      chapter_id: 'ch-1',
      task_id: 'task-1',
      requester_id: baseTask.assignee_id,
      reason: 'Shift ran late',
      status: 'declined',
      from_due_date: '2099-03-15',
      from_due_at: null,
      to_due_date: '2099-03-16',
      to_due_at: null,
      needs_officer: 'over_a_day',
      auto_approved: false,
      ai_verdict: null,
      ai_note: null,
      decline_reason: 'No',
      decided_by: 'admin-1',
      decided_at: '2099-03-14T00:00:00.000Z',
      created_at: '2099-03-13T00:00:00.000Z',
      ...over,
    });

    it("carries the assignee's latest request, never a follower's read of it", async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.readTaskDetails.mockResolvedValue(
        noDetails({ extensions: [request()] }),
      );

      const view = await taskReads.findById('task-1', 'ch-1');

      expect(view.extension).toMatchObject({
        status: 'declined',
        reason: 'Shift ran late',
      });
      expect(
        taskReads.asReadBy(view, 'follower-1', false).extension,
      ).toBeNull();
    });

    it("hides a previous assignee's request from the new one", async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.readTaskDetails.mockResolvedValue(
        noDetails({
          extensions: [request({ requester_id: 'someone-before' })],
        }),
      );

      const view = await taskReads.findById('task-1', 'ch-1');

      expect(view.extension).toBeNull();
    });

    it('tells a blocked assignee so on their own tasks only, from the member row (#8402)', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([
        baseTask,
        { ...baseTask, id: 'task-2', assignee_id: 'someone-else' },
      ]);
      mockMemberRepo.findByUserAndChapter.mockResolvedValue({
        id: 'member-1',
        user_id: baseTask.assignee_id,
        chapter_id: 'ch-1',
        role_ids: [],
        custom_role_ids: [],
        has_completed_onboarding: true,
        dismissed_ops_nudges: [],
        pledge_class_id: null,
        order_number: null,
        joined_via_invite_id: null,
        extension_requests_blocked_at: '2099-03-01T00:00:00.000Z',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      });

      const views = await taskReads.list('ch-1', baseTask.assignee_id, true);

      expect(views[0].extension_requests_blocked).toBe(true);
      expect(views[1].extension_requests_blocked).toBeUndefined();
      expect(mockMemberRepo.findByUserAndChapter).toHaveBeenCalledWith(
        baseTask.assignee_id,
        'ch-1',
      );
      expect(mockExtensionRepo.standing).not.toHaveBeenCalled();
    });

    it('reads no member when the list holds none of the viewer tasks (#8402)', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([
        { ...baseTask, id: 'task-2', assignee_id: 'someone-else' },
      ]);

      const views = await taskReads.list('ch-1', baseTask.assignee_id, true);

      expect(views[0].extension_requests_blocked).toBeUndefined();
      expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      expect(mockExtensionRepo.standing).not.toHaveBeenCalled();
    });

    it('leaves extension_requests_blocked false when the member read rejects (#8402)', async () => {
      mockTaskRepo.findByChapter.mockResolvedValue([
        baseTask,
        { ...baseTask, id: 'task-2', assignee_id: 'someone-else' },
      ]);
      mockMemberRepo.findByUserAndChapter.mockRejectedValue(new Error('down'));

      const views = await taskReads.list('ch-1', baseTask.assignee_id, true);

      expect(views[0].extension_requests_blocked).toBe(false);
      expect(views[1].extension_requests_blocked).toBeUndefined();
      expect(mockExtensionRepo.standing).not.toHaveBeenCalled();
    });

    it('fails the read when what it attaches cannot be read, rather than drawing a bare task', async () => {
      mockTaskRepo.findById.mockResolvedValue(baseTask);
      mockTaskRepo.readTaskDetails.mockRejectedValue(new Error('down'));

      await expect(taskReads.findById('task-1', 'ch-1')).rejects.toThrow(
        'down',
      );
    });
  });
});
