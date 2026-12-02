import { SystemPermissions } from '#domain/constants/permissions';
import type { OpenTaskView } from '#domain/entities/open-task.entity';
import {
  TaskStatus,
  type TaskGroupSummary,
  type TaskView,
} from '#domain/entities/task.entity';
import {
  ActivityGivenService,
  GIVEN_LIST_LIMIT,
} from './activity-given.service';
import type { TaskGroupCopyView } from './task.service';

const CHAPTER = 'chapter-1';
const ME = 'user-me';
const SAM = 'user-sam';
const ALEX = 'user-alex';
const WEEK_START = new Date('2026-11-29T05:00:00.000Z');

let seq = 0;
const task = (overrides: Partial<TaskView> = {}): TaskView => {
  seq += 1;
  const status = overrides.status ?? TaskStatus.TODO;
  return {
    id: `task-${String(seq).padStart(3, '0')}`,
    chapter_id: CHAPTER,
    title: 'Sweep the porch',
    description: null,
    assignee_id: SAM,
    created_by: ME,
    due_date: '2026-12-06',
    due_at: null,
    point_reward: null,
    proof_kind: 'none',
    completed_at: null,
    confirmed_at: null,
    sent_back_at: null,
    group_id: null,
    fixed_deadline: false,
    created_at: '2026-11-20T00:00:00.000Z',
    status,
    // A stored status is never OVERDUE: that is only what a row displays.
    stored_status: status === TaskStatus.OVERDUE ? TaskStatus.TODO : status,
    ...overrides,
  } as TaskView;
};

const done = (overrides: Partial<TaskView> = {}) =>
  task({
    status: TaskStatus.COMPLETED,
    completed_at: '2026-12-01T10:00:00.000Z',
    ...overrides,
  });

const summary = (id: string): TaskGroupSummary =>
  ({
    id,
    audience: 'everyone',
    target_id: null,
    target_name: null,
    total: 50,
    done: 31,
  }) as unknown as TaskGroupSummary;

const posting = (id: string, createdBy: string): OpenTaskView =>
  ({ id, created_by: createdBy, status: 'open' }) as OpenTaskView;

/** A copy's state as `groupsWithCopies` returns it. */
const stateOf = (copy: TaskView): TaskGroupCopyView => ({
  id: copy.id,
  group_id: copy.group_id,
  assignee_id: copy.assignee_id,
  status: copy.status,
  stored_status: copy.stored_status,
  points_awarded: false,
  due_date: copy.due_date,
  due_at: copy.due_at ?? null,
});

function build(
  options: {
    canManage?: boolean;
    unconfirmed?: TaskView[];
    /** Confirmed and marked done since the week began. */
    confirmedSince?: TaskView[];
    postings?: OpenTaskView[];
    /** Copies already confirmed: in the group's states, in neither list. */
    confirmedCopies?: TaskView[];
    /** Group ids deleted between the two reads. */
    lostGroups?: string[];
    proofPhotos?: Record<string, number>;
  } = {},
) {
  const taskService = {
    listRows: jest.fn(
      async (
        _chapterId: string,
        _userId: string,
        _isAdmin: boolean,
        query: { completedSince?: string },
      ) =>
        query.completedSince
          ? (options.confirmedSince ?? [])
          : (options.unconfirmed ?? []),
    ),
    groupsWithCopies: jest.fn(async (_chapterId: string, rows: TaskView[]) => {
      const summaries = new Map<string, TaskGroupSummary>();
      const copies = new Map<string, TaskGroupCopyView[]>();
      for (const copy of [...rows, ...(options.confirmedCopies ?? [])]) {
        const id = copy.group_id;
        if (!id || options.lostGroups?.includes(id)) continue;
        summaries.set(id, summary(id));
        copies.set(id, [...(copies.get(id) ?? []), stateOf(copy)]);
      }
      return { summaries, copies };
    }),
    proofPhotoCounts: jest.fn(
      async (_chapterId: string, ids: string[]) =>
        new Map(
          ids.flatMap((id): [string, number][] =>
            options.proofPhotos?.[id] ? [[id, options.proofPhotos[id]]] : [],
          ),
        ),
    ),
  };
  const openTaskService = {
    list: jest.fn().mockResolvedValue(options.postings ?? []),
  };
  const rbacService = {
    memberHasAnyPermission: jest
      .fn()
      .mockResolvedValue(options.canManage ?? true),
  };
  const userRepo = {
    findDisplayIdentitiesByIds: jest.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, display_name: `Name of ${id}` })),
    ),
  };
  const service = new ActivityGivenService(
    taskService as never,
    openTaskService as never,
    rbacService as never,
    userRepo as never,
  );
  return { service, taskService, openTaskService, rbacService, userRepo };
}

const read = (
  service: ActivityGivenService,
  modules: Record<string, boolean> | null = null,
) => service.getGiven(CHAPTER, ME, modules, { weekStart: WEEK_START });

describe('ActivityGivenService', () => {
  beforeEach(() => {
    seq = 0;
  });

  describe('who gets it', () => {
    it('is empty, and reads no task, without tasks:manage', async () => {
      const { service, taskService, openTaskService, rbacService } = build({
        canManage: false,
        unconfirmed: [task()],
      });
      expect(await read(service)).toEqual({
        waiting: { items: [], total: 0 },
        open: { items: [], total: 0, overdue: 0 },
        up_for_grabs: [],
        done_this_week: { total: 0, confirmed: 0 },
      });
      expect(rbacService.memberHasAnyPermission).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        [SystemPermissions.TASKS_MANAGE],
      );
      expect(taskService.listRows).not.toHaveBeenCalled();
      expect(openTaskService.list).not.toHaveBeenCalled();
    });

    it('is empty, and checks nothing, when the chapter has Tasks off', async () => {
      const { service, rbacService } = build({ unconfirmed: [task()] });
      expect((await read(service, { tasks: false })).open.total).toBe(0);
      expect(rbacService.memberHasAnyPermission).not.toHaveBeenCalled();
    });

    it('reads only what the caller made: unconfirmed, and done since the week began', async () => {
      const { service, taskService, openTaskService } = build();
      await read(service);
      expect(taskService.listRows).toHaveBeenCalledWith(CHAPTER, ME, true, {
        createdBy: ME,
        confirmed: false,
      });
      expect(taskService.listRows).toHaveBeenCalledWith(CHAPTER, ME, true, {
        createdBy: ME,
        status: TaskStatus.COMPLETED,
        confirmed: true,
        completedSince: WEEK_START.toISOString(),
      });
      // Only the caller's postings have who-may-claim worked out.
      expect(openTaskService.list).toHaveBeenCalledWith(CHAPTER, ME, true, {
        createdBy: ME,
      });
    });
  });

  describe('waiting', () => {
    it('lists completions waiting on a sign-off, longest waiting first, with names', async () => {
      const later = done({
        title: 'Book the bus',
        completed_at: '2026-12-01T16:40:00.000Z',
      });
      const earlier = done({
        title: 'Wash the rags',
        assignee_id: ALEX,
        completed_at: '2026-11-30T09:00:00.000Z',
      });
      const { service } = build({ unconfirmed: [later, earlier, task()] });
      const { waiting } = await read(service);
      expect(waiting.total).toBe(2);
      expect(
        waiting.items.map((row) => [row.title, row.assignee_name]),
      ).toEqual([
        ['Wash the rags', `Name of ${ALEX}`],
        ['Book the bus', `Name of ${SAM}`],
      ]);
    });

    it("leaves out the caller's own completion, which they can't confirm", async () => {
      const { service } = build({
        unconfirmed: [
          done({ assignee_id: ME }),
          done({ assignee_id: ME, group_id: 'group-1' }),
        ],
      });
      expect((await read(service)).waiting).toEqual({ items: [], total: 0 });
    });

    it("lists a copy of a task for everyone as its own row, with its group's progress", async () => {
      const { service } = build({
        unconfirmed: [done({ group_id: 'group-1' })],
      });
      const { waiting } = await read(service);
      expect(waiting.items).toHaveLength(1);
      expect(waiting.items[0].group).toMatchObject({ id: 'group-1' });
    });

    it('says what proof came with each: how many photos, or the link', async () => {
      const photos = done({ title: 'Wash the rags', proof_kind: 'photo' });
      const link = done({
        title: 'Book the bus',
        proof_kind: 'link',
        proof_link: 'https://bus.example.org/booking/42',
        completed_at: '2026-12-01T16:40:00.000Z',
      });
      const { service, taskService } = build({
        unconfirmed: [photos, link, task()],
        proofPhotos: { [photos.id]: 2 },
      });
      const { waiting } = await read(service);
      expect(
        waiting.items.map((row) => [
          row.title,
          row.proof_photo_count,
          row.proof_link,
        ]),
      ).toEqual([
        ['Wash the rags', 2, null],
        ['Book the bus', 0, 'https://bus.example.org/booking/42'],
      ]);
      // Photos are counted for the rows served, not for what is still open.
      expect(taskService.proofPhotoCounts).toHaveBeenCalledWith(CHAPTER, [
        photos.id,
        link.id,
      ]);
    });

    it('serves 25 and counts them all', async () => {
      const { service, taskService } = build({
        unconfirmed: Array.from({ length: GIVEN_LIST_LIMIT + 5 }, () => done()),
      });
      const { waiting } = await read(service);
      expect(waiting.items).toHaveLength(GIVEN_LIST_LIMIT);
      expect(waiting.total).toBe(GIVEN_LIST_LIMIT + 5);
      expect(taskService.proofPhotoCounts.mock.calls[0][1]).toHaveLength(
        GIVEN_LIST_LIMIT,
      );
    });
  });

  describe('open', () => {
    it('puts what is overdue first, then soonest due, and one with no due date last', async () => {
      const { service } = build({
        unconfirmed: [
          task({ title: 'No date', due_date: null }),
          task({ title: 'Next week', due_date: '2026-12-10' }),
          task({ title: 'Tomorrow', due_date: '2026-12-03' }),
          task({
            title: 'Late',
            due_date: '2026-11-29',
            status: TaskStatus.OVERDUE,
          }),
          task({
            title: 'Later today',
            due_date: '2026-12-03',
            due_at: '2026-12-03T22:00:00.000Z',
          }),
        ],
      });
      const { open } = await read(service);
      expect(
        open.items.map((item) => (item.kind === 'task' ? item.task.title : '')),
      ).toEqual(['Late', 'Later today', 'Tomorrow', 'Next week', 'No date']);
      expect(open.total).toBe(5);
      expect(open.overdue).toBe(1);
    });

    it('leaves out a task the caller gave themselves, and anything marked done', async () => {
      const { service } = build({
        unconfirmed: [task({ assignee_id: ME }), done()],
      });
      expect((await read(service)).open).toEqual({
        items: [],
        total: 0,
        overdue: 0,
      });
    });

    it('puts an overdue task above one due sooner by the calendar', async () => {
      // Past its time today, but dated after a task that isn't overdue yet.
      const { service } = build({
        unconfirmed: [
          task({ title: 'Due today, no time', due_date: '2026-12-02' }),
          task({
            title: 'Past its time',
            due_date: '2026-12-03',
            due_at: '2026-12-02T18:00:00.000Z',
            status: TaskStatus.OVERDUE,
          }),
        ],
      });
      const { open } = await read(service);
      expect(
        open.items.map((item) => (item.kind === 'task' ? item.task.title : '')),
      ).toEqual(['Past its time', 'Due today, no time']);
    });

    it('counts a task for everyone once, however many copies are overdue', async () => {
      const { service } = build({
        unconfirmed: [
          task({ group_id: 'group-1', status: TaskStatus.OVERDUE }),
          task({
            group_id: 'group-1',
            assignee_id: ALEX,
            status: TaskStatus.OVERDUE,
          }),
          task({
            group_id: 'group-1',
            assignee_id: ME,
            status: TaskStatus.OVERDUE,
          }),
          task({ title: 'On time' }),
        ],
      });
      const { open } = await read(service);
      expect(open.total).toBe(2);
      expect(open.overdue).toBe(1);
      expect(open.items.map((item) => item.kind)).toEqual(['group', 'task']);
    });

    it('draws a task for everyone from every copy, the confirmed ones too', async () => {
      const mine = done({
        group_id: 'group-1',
        assignee_id: ME,
        confirmed_at: '2026-12-01T12:00:00.000Z',
      });
      const late = task({
        group_id: 'group-1',
        assignee_id: ALEX,
        status: TaskStatus.OVERDUE,
        title: 'Submit your housing form',
      });
      const finished = done({ group_id: 'group-1' });
      const { service, userRepo } = build({
        unconfirmed: [late, finished],
        confirmedCopies: [mine],
      });
      const { open, waiting } = await read(service);
      expect(open.total).toBe(1);
      expect(open.overdue).toBe(1);
      expect(open.items).toEqual([
        {
          kind: 'group',
          group: expect.objectContaining({
            id: 'group-1',
            total: 50,
            done: 31,
            // The caller's own copy opens it, confirmed or not, as Made by
            // you opens it.
            task_id: mine.id,
            title: 'Submit your housing form',
            overdue: true,
            // Overdue first, then still open, then done.
            preview_assignee_ids: [ALEX, SAM, ME],
          }),
        },
      ]);
      // Its finished copy still waits on a sign-off, and is the only row
      // that needs a name: a group's row draws none.
      expect(waiting.total).toBe(1);
      expect(userRepo.findDisplayIdentitiesByIds).toHaveBeenCalledWith([
        SAM,
        ME,
      ]);
    });

    it('orders a task for everyone by its soonest copy still owed, and draws that due', async () => {
      // One copy was given more time; it is read first.
      const extended = task({
        group_id: 'group-1',
        assignee_id: ALEX,
        due_date: '2027-01-15',
      });
      const soon = task({ group_id: 'group-1', due_date: '2026-12-03' });
      const single = task({ title: 'Next week', due_date: '2026-12-10' });
      const { service } = build({ unconfirmed: [extended, soon, single] });
      const { open } = await read(service);
      expect(
        open.items.map((item) =>
          item.kind === 'group' ? item.group.due_date : item.task.due_date,
        ),
      ).toEqual(['2026-12-03', '2026-12-10']);
    });

    it('does not order a task for everyone by a copy already marked done', async () => {
      const { service } = build({
        unconfirmed: [
          done({ group_id: 'group-1', due_date: '2026-12-01' }),
          task({
            group_id: 'group-1',
            assignee_id: ALEX,
            due_date: '2026-12-20',
          }),
          task({ title: 'Next week', due_date: '2026-12-10' }),
        ],
      });
      const { open } = await read(service);
      expect(open.items.map((item) => item.kind)).toEqual(['task', 'group']);
    });

    it('does not call a task for everyone open once every copy left is marked done', async () => {
      const { service } = build({
        unconfirmed: [
          done({ group_id: 'group-1' }),
          done({ group_id: 'group-1', assignee_id: ALEX }),
        ],
      });
      const { open, waiting } = await read(service);
      expect(open.total).toBe(0);
      expect(waiting.total).toBe(2);
    });

    it('leaves out, and does not count, a task for everyone deleted mid-read', async () => {
      const { service } = build({
        unconfirmed: [
          task({ group_id: 'group-gone', status: TaskStatus.OVERDUE }),
        ],
        lostGroups: ['group-gone'],
      });
      expect((await read(service)).open).toEqual({
        items: [],
        total: 0,
        overdue: 0,
      });
    });

    it('serves 25 and counts them all, the overdue ones too', async () => {
      const { service } = build({
        unconfirmed: Array.from({ length: GIVEN_LIST_LIMIT + 10 }, () =>
          task({ status: TaskStatus.OVERDUE }),
        ),
      });
      const { open } = await read(service);
      expect(open.items).toHaveLength(GIVEN_LIST_LIMIT);
      expect(open.total).toBe(GIVEN_LIST_LIMIT + 10);
      expect(open.overdue).toBe(GIVEN_LIST_LIMIT + 10);
    });
  });

  describe('up for grabs', () => {
    it("serves the caller's postings as read", async () => {
      const { service } = build({
        postings: [posting('open-1', ME), posting('open-3', ME)],
      });
      expect((await read(service)).up_for_grabs.map((row) => row.id)).toEqual([
        'open-1',
        'open-3',
      ]);
    });
  });

  describe('done this week', () => {
    it('counts what was marked done since the week began, and how many are signed off', async () => {
      const confirmed = { confirmed_at: '2026-12-01T12:00:00.000Z' };
      const { service } = build({
        unconfirmed: [
          // Waiting on a sign-off, done this week: counted, not confirmed.
          done(),
          done({ group_id: 'group-1' }),
          // Done before the week began, still waiting: not this week's.
          done({ completed_at: '2026-11-25T10:00:00.000Z' }),
          // Still open.
          task(),
          // The caller's own one-person task is not something they gave.
          done({ assignee_id: ME }),
        ],
        confirmedSince: [
          done(confirmed),
          done({ group_id: 'group-1', assignee_id: ALEX, ...confirmed }),
          done({ assignee_id: ME, ...confirmed }),
        ],
      });
      expect((await read(service)).done_this_week).toEqual({
        total: 4,
        confirmed: 2,
      });
    });

    it('counts a completion made at the very start of the week', async () => {
      const { service } = build({
        unconfirmed: [done({ completed_at: WEEK_START.toISOString() })],
      });
      expect((await read(service)).done_this_week.total).toBe(1);
    });
  });
});
