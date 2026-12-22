import { taskMentionToken } from '@repo/validation';
import { TaskStatus, type Task } from '#domain/entities/task.entity';
import { TaskMentionService, type PostedMessage } from './task-mention.service';

const CHAPTER = 'chapter-1';
const CHANNEL = 'channel-1';
const SENDER = 'sender-1';
const ASSIGNEE = 'assignee-1';
const OUTSIDER = 'outsider-1';
const TASK = '0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f';
const OTHER = '1b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f';

const task = (overrides: Partial<Task> = {}): Task => ({
  id: TASK,
  chapter_id: CHAPTER,
  title: 'Book the venue',
  description: null,
  assignee_id: ASSIGNEE,
  created_by: SENDER,
  due_date: '2999-01-01',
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
  reminder_count: 2,
  created_at: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

const message = (content: string): PostedMessage => ({
  id: 'message-1',
  chapter_id: CHAPTER,
  channel_id: CHANNEL,
  sender_id: SENDER,
  content,
  thread_root_id: null,
  enabled_modules: null,
});

function setup(
  options: {
    tasks?: readonly Task[];
    managers?: readonly string[];
    follows?: Record<string, readonly string[]>;
    canRead?: boolean;
    blocked?: boolean;
    counted?: boolean;
    copies?: readonly Task[];
  } = {},
) {
  const tasks = {
    findByIds: jest.fn(async (_chapter: string, ids: string[]) =>
      (options.tasks ?? [task()]).filter((t) => ids.includes(t.id)),
    ),
    recordReminder: jest.fn(async () => options.counted ?? true),
    findGroupCopies: jest.fn(async (_chapter: string, groupIds: string[]) =>
      (options.copies ?? []).filter((t) => groupIds.includes(t.group_id ?? '')),
    ),
  };
  const users = {
    findByIds: jest.fn(async (ids: string[]) =>
      ids.map((id) => ({
        id,
        display_name: id === SENDER ? 'Winston' : 'Moiz',
      })),
    ),
  };
  const audiences = {
    followEntriesOf: jest.fn(
      async (_chapter: string, userId: string) =>
        options.follows?.[userId] ?? [],
    ),
  };
  const rbac = {
    memberHasAnyPermission: jest.fn(async (_c: string, userId: string) =>
      (options.managers ?? []).includes(userId),
    ),
  };
  const channelAccess = {
    canRead: jest.fn(async () => options.canRead ?? true),
  };
  const chatBlocks = {
    filterOutBlockers: jest.fn(async (_c: string, _s: string, ids: string[]) =>
      options.blocked ? [] : ids,
    ),
  };
  const notifications = {
    notifyUser: jest.fn(async () => undefined),
    timeZonesFor: jest.fn(
      async (ids: string[]) =>
        new Map(ids.map((id) => [id, 'America/New_York'])),
    ),
  };
  const service = new TaskMentionService(
    tasks as never,
    users as never,
    audiences as never,
    rbac as never,
    channelAccess as never,
    chatBlocks as never,
    notifications as never,
  );
  return { service, tasks, notifications, channelAccess };
}

describe('TaskMentionService.resolve', () => {
  it('names a task to its assignee, a tasks:manage holder and a follower', async () => {
    for (const [reader, opts] of [
      [ASSIGNEE, {}],
      [SENDER, { managers: [SENDER] }],
      [
        SENDER,
        {
          tasks: [task({ followed_by: 'role:r1' })],
          follows: { [SENDER]: ['role:r1'] },
        },
      ],
    ] as const) {
      const { service } = setup(opts);
      const [chip] = await service.resolve(CHAPTER, reader, [TASK]);
      expect(chip).toMatchObject({
        task_id: TASK,
        state: 'ok',
        title: 'Book the venue',
        assignee_name: 'Moiz',
        done: false,
        reminder_count: 2,
      });
    }
  });

  it('never names a task to a reader who can’t see it', async () => {
    const { service } = setup();
    const [chip] = await service.resolve(CHAPTER, OUTSIDER, [TASK]);
    expect(chip).toEqual({
      task_id: TASK,
      state: 'hidden',
      title: null,
      assignee_id: null,
      assignee_name: null,
      due_date: null,
      due_at: null,
      status: null,
      done: null,
      reminder_count: null,
    });
  });

  it('answers removed for a task that is gone or another chapter’s', async () => {
    const { service } = setup();
    const [chip] = await service.resolve(CHAPTER, ASSIGNEE, [OTHER]);
    expect(chip).toMatchObject({ state: 'removed', title: null });
  });

  it('says overdue for an open task past its due, and done for a confirmed one', async () => {
    const { service } = setup({
      tasks: [
        task({ due_date: '2000-01-01' }),
        task({
          id: OTHER,
          status: TaskStatus.COMPLETED,
          confirmed_at: '2026-12-01T00:00:00.000Z',
        }),
      ],
    });
    const [overdue, done] = await service.resolve(CHAPTER, ASSIGNEE, [
      TASK,
      OTHER,
    ]);
    expect(overdue?.status).toBe(TaskStatus.OVERDUE);
    expect(done?.done).toBe(true);
  });

  it("isn't overdue on the evening of its due day where the assignee is (#8008)", async () => {
    // 7:30 PM November 16 in New York, already the 17th in UTC.
    jest.useFakeTimers({ now: new Date('2026-11-17T00:30:00.000Z') });
    try {
      const { service } = setup({
        tasks: [task({ due_date: '2026-11-16', due_at: null })],
      });
      const [chip] = await service.resolve(CHAPTER, ASSIGNEE, [TASK]);
      expect(chip?.status).toBe(TaskStatus.TODO);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('TaskMentionService.remindFrom', () => {
  const body = `can you do ${taskMentionToken(TASK)} today`;

  describe("on the API's own dashboard origin (#7609)", () => {
    const staging = `can you do https://app.staging.frapp.live/activity?task=${TASK} today`;
    const saved = process.env.APP_URL;
    afterEach(() => {
      if (saved === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = saved;
    });

    it('reminds about a task linked on APP_URL', async () => {
      process.env.APP_URL = 'https://app.staging.frapp.live/';
      const { service } = setup({ managers: [SENDER] });
      const outcomes = await service.remindFrom(message(staging));
      expect(outcomes).toEqual([
        { task_id: TASK, user_id: ASSIGNEE, reminded: true },
      ]);
    });

    it('reads it as a plain link without APP_URL', async () => {
      delete process.env.APP_URL;
      const { service } = setup({ managers: [SENDER] });
      expect(await service.remindFrom(message(staging))).toEqual([]);
    });
  });

  it('reminds the assignee once, counted, opening the message', async () => {
    const { service, tasks, notifications } = setup({ managers: [SENDER] });
    const outcomes = await service.remindFrom(message(body));
    expect(outcomes).toEqual([
      { task_id: TASK, user_id: ASSIGNEE, reminded: true },
    ]);
    expect(tasks.recordReminder).toHaveBeenCalledWith({
      chapter_id: CHAPTER,
      task_id: TASK,
      group_id: null,
      sender_id: SENDER,
      assignee_id: ASSIGNEE,
      message_id: 'message-1',
      window_seconds: 3600,
    });
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      ASSIGNEE,
      CHAPTER,
      expect.objectContaining({
        title: 'Winston reminded you',
        body: 'Book the venue',
        category: 'tasks',
        data: expect.objectContaining({
          target: { screen: 'chat', channelId: CHANNEL },
          messageId: 'message-1',
        }),
      }),
    );
  });

  it('a follower of the task may remind its assignee', async () => {
    const { service, notifications } = setup({
      tasks: [task({ followed_by: 'group:g1' })],
      follows: { [SENDER]: ['group:g1'] },
    });
    await service.remindFrom(message(body));
    expect(notifications.notifyUser).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the sender can’t see the task', {}, 'unseen'],
    [
      'the sender is the assignee',
      { tasks: [task({ assignee_id: SENDER })] },
      'self',
    ],
    [
      'the task is done',
      { managers: [SENDER], tasks: [task({ status: TaskStatus.COMPLETED })] },
      'done',
    ],
    [
      'the task is confirmed',
      {
        managers: [SENDER],
        tasks: [task({ confirmed_at: '2026-12-01T00:00:00.000Z' })],
      },
      'done',
    ],
    [
      'the assignee can’t read the channel',
      { managers: [SENDER], canRead: false },
      'cannot-read-channel',
    ],
    [
      'the assignee blocked the sender',
      { managers: [SENDER], blocked: true },
      'blocked',
    ],
    [
      'the sender reminded within the hour',
      { managers: [SENDER], counted: false },
      'limited',
    ],
  ] as const)(
    'pings and counts nothing when %s',
    async (_why, opts, skipped) => {
      const { service, tasks, notifications } = setup(opts);
      const outcomes = await service.remindFrom(message(body));
      expect(outcomes).toEqual([
        expect.objectContaining({ task_id: TASK, reminded: false, skipped }),
      ]);
      expect(notifications.notifyUser).not.toHaveBeenCalled();
      if (skipped !== 'limited')
        expect(tasks.recordReminder).not.toHaveBeenCalled();
    },
  );

  describe('a task for everyone (Winston, 2026-12-01)', () => {
    const GROUP = 'group-1';
    const ALICE = 'alice-1';
    const BOB = 'bob-1';
    const CAROL = 'carol-1';
    const copies = [
      task({ id: TASK, group_id: GROUP, assignee_id: ALICE }),
      task({ id: OTHER, group_id: GROUP, assignee_id: BOB }),
      task({
        id: '2b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f',
        group_id: GROUP,
        assignee_id: CAROL,
        status: TaskStatus.COMPLETED,
      }),
      task({
        id: '3b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f',
        group_id: GROUP,
        assignee_id: SENDER,
      }),
    ];

    it('reminds every copy-holder not done, each copy counting, the limit per group', async () => {
      const { service, tasks, notifications } = setup({
        managers: [SENDER],
        tasks: copies,
        copies,
      });
      const outcomes = await service.remindFrom(message(body));
      expect(outcomes).toEqual([
        { task_id: TASK, user_id: ALICE, reminded: true },
        { task_id: OTHER, user_id: BOB, reminded: true },
        expect.objectContaining({
          user_id: CAROL,
          reminded: false,
          skipped: 'done',
        }),
        expect.objectContaining({
          user_id: SENDER,
          reminded: false,
          skipped: 'self',
        }),
      ]);
      expect(notifications.notifyUser).toHaveBeenCalledTimes(2);
      expect(tasks.recordReminder).toHaveBeenCalledWith(
        expect.objectContaining({
          task_id: OTHER,
          group_id: GROUP,
          assignee_id: BOB,
        }),
      );
    });

    it('reminds a group once when a message names two of its copies', async () => {
      const { service, notifications } = setup({
        managers: [SENDER],
        tasks: copies,
        copies,
      });
      await service.remindFrom(
        message(`${taskMentionToken(TASK)} and ${taskMentionToken(OTHER)}`),
      );
      expect(notifications.notifyUser).toHaveBeenCalledTimes(2);
    });

    it('keeps the no-ping rules per person', async () => {
      const { service, notifications } = setup({
        managers: [SENDER],
        tasks: copies,
        copies,
        blocked: true,
      });
      const outcomes = await service.remindFrom(message(body));
      expect(outcomes.filter((o) => o.reminded)).toEqual([]);
      expect(notifications.notifyUser).not.toHaveBeenCalled();
    });
  });

  it('reminds nobody while the chapter has Tasks off', async () => {
    const { service, tasks, notifications } = setup({ managers: [SENDER] });
    const outcomes = await service.remindFrom({
      ...message(body),
      enabled_modules: { tasks: false },
    });
    expect(outcomes).toEqual([]);
    expect(tasks.findByIds).not.toHaveBeenCalled();
    expect(notifications.notifyUser).not.toHaveBeenCalled();
  });

  it('reads nothing for a message with no task in it', async () => {
    const { service, tasks } = setup();
    expect(await service.remindFrom(message('see you at 8 +1'))).toEqual([]);
    expect(tasks.findByIds).not.toHaveBeenCalled();
  });

  it('never throws: a failed read costs only the reminder', async () => {
    const { service, tasks } = setup({ managers: [SENDER] });
    tasks.findByIds.mockRejectedValueOnce(new Error('down'));
    await expect(service.remindFrom(message(body))).resolves.toEqual([]);
  });

  it('opens a thread reply in its thread', async () => {
    const { service, notifications } = setup({ managers: [SENDER] });
    await service.remindFrom({ ...message(body), thread_root_id: 'root-1' });
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      ASSIGNEE,
      CHAPTER,
      expect.objectContaining({
        data: expect.objectContaining({
          target: {
            screen: 'chat',
            channelId: CHANNEL,
            threadRootId: 'root-1',
          },
        }),
      }),
    );
  });
});
