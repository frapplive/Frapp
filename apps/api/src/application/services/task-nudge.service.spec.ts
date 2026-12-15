import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import { TASK_NUDGE_WINDOW_SECONDS } from '@repo/validation';
import { TaskStatus, type Task } from '#domain/entities/task.entity';
import { TaskNudgeService } from './task-nudge.service';

const CHAPTER = 'chapter-1';
const GIVER = 'giver-1';
const OFFICER = 'officer-1';
const MEMBER = 'member-1';
const OTHER_MEMBER = 'member-2';
const BYSTANDER = 'bystander-1';

const task = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1',
  chapter_id: CHAPTER,
  title: 'Book the venue',
  description: null,
  assignee_id: MEMBER,
  created_by: GIVER,
  due_date: '2026-12-01',
  due_at: null,
  status: TaskStatus.TODO,
  point_reward: null,
  points_awarded: false,
  completed_at: null,
  completed_by: null,
  confirmed_at: null,
  sent_back_at: null,
  proof_kind: 'none',
  proof_link: null,
  sent_back_reason: null,
  completion_note: null,
  series_id: null,
  occurrence_date: null,
  group_id: null,
  meeting_id: null,
  followed_by: null,
  attachments: [],
  fixed_deadline: false,
  reminder_count: 0,
  last_nudged_at: null,
  last_nudged_by: null,
  created_at: '2026-11-20T00:00:00.000Z',
  ...overrides,
});

function setup(
  options: {
    tasks?: Task[];
    counted?: (taskId: string) => boolean | Promise<boolean>;
  } = {},
) {
  const rows = options.tasks ?? [task()];
  const tasks = {
    findById: jest.fn(
      async (id: string) => rows.find((row) => row.id === id) ?? null,
    ),
    findByIds: jest.fn(async (_chapter: string, ids: string[]) =>
      rows.filter((row) => ids.includes(row.id)),
    ),
    recordNudge: jest.fn(
      async (input: { task_id: string }) =>
        options.counted?.(input.task_id) ?? true,
    ),
  };
  const users = {
    findByIds: jest.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, display_name: `Name of ${id}` })),
    ),
  };
  const rbac = {
    memberHasAnyPermission: jest.fn(
      async (_c: string, userId: string) => userId === OFFICER,
    ),
  };
  const notifications = { notifyUser: jest.fn(async () => undefined) };
  const service = new TaskNudgeService(
    tasks as never,
    users as never,
    rbac as never,
    notifications as never,
  );
  return { service, tasks, notifications };
}

describe('TaskNudgeService.nudge (#8003)', () => {
  it('lets whoever gave it nudge, once, with one push opening the task', async () => {
    const { service, tasks, notifications } = setup();
    const out = await service.nudge(CHAPTER, GIVER, 'task-1');
    expect(out.task_id).toBe('task-1');
    expect(tasks.recordNudge).toHaveBeenCalledWith({
      chapter_id: CHAPTER,
      task_id: 'task-1',
      sender_id: GIVER,
      assignee_id: MEMBER,
      window_seconds: TASK_NUDGE_WINDOW_SECONDS,
    });
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      MEMBER,
      CHAPTER,
      expect.objectContaining({
        title: `Name of ${GIVER} nudged you`,
        body: 'Book the venue',
        category: 'tasks',
        data: expect.objectContaining({
          target: { screen: 'tasks', taskId: 'task-1' },
        }),
      }),
    );
  });

  it('lets an officer nudge a task someone else gave', async () => {
    const { service, notifications } = setup();
    await service.nudge(CHAPTER, OFFICER, 'task-1');
    expect(notifications.notifyUser).toHaveBeenCalledTimes(1);
  });

  it('refuses anyone else, a missing task, and the assignee themselves', async () => {
    const { service, tasks } = setup({
      tasks: [task(), task({ id: 'own', assignee_id: OFFICER })],
    });
    await expect(
      service.nudge(CHAPTER, BYSTANDER, 'task-1'),
    ).rejects.toBeInstanceOf(NotAllowedError);
    await expect(service.nudge(CHAPTER, GIVER, 'gone')).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.nudge(CHAPTER, OFFICER, 'own')).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(tasks.recordNudge).not.toHaveBeenCalled();
  });

  it('refuses a done task', async () => {
    const { service } = setup({
      tasks: [task({ status: TaskStatus.COMPLETED })],
    });
    await expect(service.nudge(CHAPTER, GIVER, 'task-1')).rejects.toMatchObject(
      {
        body: { code: 'task.not_nudgeable' },
      },
    );
  });

  it('waits a day after any nudge, read off the task or held by the database', async () => {
    const recent = setup({
      tasks: [task({ last_nudged_at: new Date().toISOString() })],
    });
    await expect(
      recent.service.nudge(CHAPTER, OFFICER, 'task-1'),
    ).rejects.toMatchObject({ body: { code: 'task.already_nudged' } });
    expect(recent.tasks.recordNudge).not.toHaveBeenCalled();

    const raced = setup({ counted: () => false });
    await expect(
      raced.service.nudge(CHAPTER, GIVER, 'task-1'),
    ).rejects.toMatchObject({ body: { code: 'task.already_nudged' } });
    expect(raced.notifications.notifyUser).not.toHaveBeenCalled();
  });
});

describe('TaskNudgeService.nudgeMany (#8003)', () => {
  it('sends each person one push, and skips what may not be nudged', async () => {
    const { service, notifications, tasks } = setup({
      tasks: [
        task({ id: 'a', title: 'Order shirts' }),
        task({ id: 'b', title: 'Book the DJ' }),
        task({ id: 'c', assignee_id: OTHER_MEMBER, title: 'Clean up' }),
        task({ id: 'done', status: TaskStatus.COMPLETED }),
        task({ id: 'mine', assignee_id: OFFICER }),
        task({ id: 'recent', last_nudged_at: new Date().toISOString() }),
        task({ id: 'raced', assignee_id: OTHER_MEMBER }),
      ],
      counted: (id) => id !== 'raced',
    });
    const out = await service.nudgeMany(CHAPTER, OFFICER, [
      'a',
      'b',
      'c',
      'done',
      'mine',
      'recent',
      'raced',
      'A',
    ]);
    expect(out).toEqual({ nudged_task_ids: ['a', 'b', 'c'], people: 2 });
    expect(tasks.recordNudge).toHaveBeenCalledTimes(4);
    expect(notifications.notifyUser).toHaveBeenCalledTimes(2);
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      MEMBER,
      CHAPTER,
      expect.objectContaining({ body: 'Order shirts and 1 more' }),
    );
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      OTHER_MEMBER,
      CHAPTER,
      expect.objectContaining({ body: 'Clean up' }),
    );
  });

  it('still pushes everyone whose nudges were recorded when one fails part way', async () => {
    const { service, notifications } = setup({
      tasks: [
        task({ id: 'a', title: 'Order shirts' }),
        task({ id: 'b', title: 'Book the DJ' }),
        task({ id: 'c', assignee_id: OTHER_MEMBER, title: 'Clean up' }),
      ],
      counted: async (id) => {
        if (id === 'b') throw new Error('connection reset');
        return true;
      },
    });
    const out = await service.nudgeMany(CHAPTER, OFFICER, ['a', 'b', 'c']);
    // Every recorded nudge has its push; the failed one is neither.
    expect(out).toEqual({ nudged_task_ids: ['a', 'c'], people: 2 });
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      MEMBER,
      CHAPTER,
      expect.objectContaining({ body: 'Order shirts' }),
    );
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      OTHER_MEMBER,
      CHAPTER,
      expect.objectContaining({ body: 'Clean up' }),
    );
  });

  it('answers the failure when nothing went out', async () => {
    const { service, notifications } = setup({
      counted: async () => {
        throw new Error('connection reset');
      },
    });
    await expect(
      service.nudgeMany(CHAPTER, OFFICER, ['task-1']),
    ).rejects.toThrow('connection reset');
    expect(notifications.notifyUser).not.toHaveBeenCalled();
  });
});
