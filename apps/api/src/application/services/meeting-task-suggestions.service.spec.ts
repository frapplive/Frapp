import { Logger } from '@nestjs/common';
import type { Meeting, MeetingSummary } from '#domain/entities/meeting.entity';
import * as caught from '../../infrastructure/observability/report-caught-failure';
import { actionItemKey } from '#domain/utils/minutes-task-proposals';
import { MeetingTaskSuggestionsService } from './meeting-task-suggestions.service';
import { InvalidInputError } from '#domain/errors/domain-error';

const CHAPTER = '11111111-1111-4111-8111-111111111111';
const WHO_SOLO = {
  audience: null,
  audience_name: null,
  assignee_ids: ['u-1'],
};
const OFFICER = '22222222-2222-4222-8222-222222222222';
const JAKE = '33333333-3333-4333-8333-333333333333';
const SAM = '44444444-4444-4444-8444-444444444444';
const ALUM = '66666666-6666-4666-8666-666666666666';
const MEETING = '55555555-5555-4555-8555-555555555555';

const meeting = (over: Partial<Meeting> = {}): Meeting => ({
  id: MEETING,
  chapter_id: CHAPTER,
  event_id: null,
  event_name: 'Chapter meeting',
  event_start_time: '2026-11-09T00:00:00.000Z',
  meeting_type: 'chapter',
  other_label: null,
  status: 'posted',
  content: {
    action_items: [
      { text: 'Book the bus', owner_user_id: JAKE, due_date: '2026-11-14' },
      { text: 'Order shirts', owner_user_id: null, due_date: null },
    ],
  },
  created_by: OFFICER,
  updated_by: OFFICER,
  posted_by: OFFICER,
  posted_at: '2026-11-10T00:00:00.000Z',
  created_at: '2026-11-09T00:00:00.000Z',
  updated_at: '2026-11-10T00:00:00.000Z',
  readers_added: null,
  transcript: null,
  ...over,
});

const summary = (over: Partial<Meeting> = {}): MeetingSummary => {
  const { transcript, ...rest } = meeting(over);
  return { ...rest, has_transcript: transcript !== null };
};

function build(switchOn = true) {
  const listeners: ((m: Meeting, c: never) => Promise<void>)[] = [];
  const meetings = {
    onPostedMinutesSaved: jest.fn((listener) => listeners.push(listener)),
    get: jest.fn(async () => ({ meeting: meeting() })),
    listWithFacts: jest.fn(async () => ({
      rows: [] as MeetingSummary[],
      facts: new Map<string, { series_key: string | null }>(),
    })),
    invitedMemberIds: jest.fn(async () => [OFFICER, JAKE, SAM, ALUM]),
  };
  const rbac = { memberHasAnyPermission: jest.fn(async () => true) };
  const suggestions = {
    reconcileSource: jest.fn(async () => ({ created: [], withdrawn: 0 })),
    accept: jest.fn(async () => ({})),
  };
  const consent = { chapterSwitchOn: jest.fn(async () => switchOn) };
  const tasks = {
    doneMarks: jest.fn(async (_chapterId: string, _ids: string[]) => new Map()),
    create: jest.fn(
      async (): Promise<{ id: string; group_id: string | null }> => ({
        id: 't-new',
        group_id: null,
      }),
    ),
    delete: jest.fn(async () => undefined),
    copyOfGroups: jest.fn(async () => new Map<string, string>()),
    followPostings: jest.fn(
      async () =>
        new Map<
          string,
          { taskId: string } | { open: Record<string, unknown> } | null
        >(),
    ),
    includedAmong: jest.fn(async (_chapterId: string, ids: string[]) =>
      ids.filter((id) => id !== ALUM),
    ),
  };
  const itemTasks = {
    claim: jest.fn(async () => true),
    setTask: jest.fn(async () => undefined),
    release: jest.fn(async () => undefined),
    listForMeeting: jest.fn(
      async () =>
        [] as {
          item_key: string;
          task_id: string | null;
          task_group_id?: string | null;
        }[],
    ),
  };
  const messages = {
    sendPosted: jest.fn(async () => new Set<string>()),
    sentKeys: jest.fn(async () => new Set<string>()),
  };
  const repo = {
    listKeyedForSource: jest.fn(
      async (_chapterId: string, _source: { id: string }) => [] as unknown[],
    ),
  };
  const events = {
    eventIdsAmong: jest.fn(
      async (_ids: string[], _chapterId: string) => new Set<string>(),
    ),
    findVisibleByIds: jest.fn(
      async (_ids: string[], _chapterId: string, _viewerId: string) =>
        [] as {
          id: string;
          name: string;
          start_time: string;
          start_date: string | null;
        }[],
    ),
  };
  const service = new MeetingTaskSuggestionsService(
    meetings as never,
    suggestions as never,
    consent as never,
    tasks as never,
    tasks as never,
    tasks as never,
    tasks as never,
    repo as never,
    itemTasks as never,
    rbac as never,
    messages as never,
    events as never,
  );
  return {
    service,
    events,
    messages,
    meetings,
    suggestions,
    consent,
    listeners,
    tasks,
    repo,
    itemTasks,
    rbac,
  };
}

/** The settings `isAiEnabled` reads: any one configured turns AI on. */
const AI_PROVIDER_KEYS = [
  'AI_PROVIDER',
  'ANTHROPIC_API_KEY',
  'GOOGLE_VERTEX_PROJECT',
  'GOOGLE_VERTEX_CREDENTIALS_JSON',
] as const;

describe('MeetingTaskSuggestionsService (#4313)', () => {
  const saved = Object.fromEntries(
    AI_PROVIDER_KEYS.map((key) => [key, process.env[key]]),
  );
  beforeEach(() => {
    for (const key of AI_PROVIDER_KEYS) delete process.env[key];
    process.env.AI_PROVIDER = 'scripted';
  });
  afterAll(() => {
    for (const key of AI_PROVIDER_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('proposes the action items of posted minutes and tells the officer who posted them', async () => {
    const { service, suggestions, consent } = build();
    await service.sync(meeting(), { reason: 'posted', actorId: OFFICER });

    expect(consent.chapterSwitchOn).toHaveBeenCalledWith(
      CHAPTER,
      'meeting_notes',
    );
    expect(suggestions.reconcileSource).toHaveBeenCalledWith({
      chapterId: CHAPTER,
      requestedFor: OFFICER,
      source: {
        type: 'meeting',
        id: MEETING,
        title: 'Chapter meeting',
        text: 'Book the bus\nOrder shirts',
      },
      kind: 'task',
      proposals: [
        {
          dedupeKey: actionItemKey('Book the bus'),
          payload: {
            title: 'Book the bus',
            description: null,
            assignee_id: JAKE,
            due_date: '2026-11-14',
          },
          quote: 'Book the bus',
        },
        {
          dedupeKey: actionItemKey('Order shirts'),
          payload: {
            title: 'Order shirts',
            description: null,
            assignee_id: null,
            due_date: null,
          },
          quote: 'Order shirts',
        },
      ],
      notify: [OFFICER],
    });
  });

  it('tells nobody about an edit after posting', async () => {
    const { service, suggestions } = build();
    await service.sync(meeting(), { reason: 'edited', actorId: OFFICER });
    expect(suggestions.reconcileSource).toHaveBeenCalledWith(
      expect.objectContaining({ notify: [] }),
    );
  });

  it('still runs for minutes with no action items, so removed items are taken back', async () => {
    const { service, suggestions } = build();
    await service.sync(meeting({ content: { action_items: [] } }), {
      reason: 'edited',
      actorId: OFFICER,
    });
    expect(suggestions.reconcileSource).toHaveBeenCalledWith(
      expect.objectContaining({ proposals: [] }),
    );
  });

  it('does nothing while the server has AI off, without reading the chapter', async () => {
    delete process.env.AI_PROVIDER;
    const { service, suggestions, consent } = build();
    expect(
      await service.sync(meeting(), { reason: 'posted', actorId: OFFICER }),
    ).toBeNull();
    expect(consent.chapterSwitchOn).not.toHaveBeenCalled();
    expect(suggestions.reconcileSource).not.toHaveBeenCalled();
  });

  it('proposes nothing while the president has meeting notes off, and takes back what was waiting', async () => {
    const { service, suggestions } = build(false);
    await service.sync(meeting(), { reason: 'posted', actorId: OFFICER });
    expect(suggestions.reconcileSource).toHaveBeenCalledWith(
      expect.objectContaining({ proposals: [], notify: [] }),
    );
  });

  it('does nothing for a draft', async () => {
    const { service, suggestions } = build();
    await service.sync(meeting({ status: 'draft' }), {
      reason: 'edited',
      actorId: OFFICER,
    });
    expect(suggestions.reconcileSource).not.toHaveBeenCalled();
  });

  it('listens for posted minutes from the moment the module starts', async () => {
    const { service, meetings, suggestions, listeners } = build();
    service.onModuleInit();
    expect(meetings.onPostedMinutesSaved).toHaveBeenCalledTimes(1);
    await listeners[0](meeting(), {
      reason: 'posted',
      actorId: OFFICER,
    } as never);
    expect(suggestions.reconcileSource).toHaveBeenCalledTimes(1);
  });
});

describe("actionItemTasks: the minutes' checkboxes", () => {
  const accepted = (text: string, taskId: string) => ({
    status: 'accepted',
    result_id: taskId,
    dedupe_key: actionItemKey(text),
  });

  it('marks each item an officer made a task with whether it is done, and tells nothing about the rest', async () => {
    const { service, repo, tasks, meetings } = build();
    repo.listKeyedForSource.mockResolvedValue([
      accepted('Book the bus', 't-bus'),
      // A dismissed one has no task.
      {
        status: 'dismissed',
        result_id: null,
        dedupe_key: actionItemKey('Order shirts'),
      },
    ]);
    tasks.doneMarks.mockResolvedValue(
      new Map([
        ['t-bus', { done: true, overdue: false, group: null, who: WHO_SOLO }],
      ]),
    );

    // Who has it and where it stands, but not which task, unless the caller
    // may read every task (#6245).
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER),
    ).resolves.toEqual([
      {
        index: 0,
        done: true,
        group: null,
        who: WHO_SOLO,
        status: 'done',
        task: null,
        event: null,
      },
    ]);
    expect(meetings.get).toHaveBeenCalledWith(CHAPTER, MEETING, OFFICER);
    expect(tasks.doneMarks).toHaveBeenCalledWith(CHAPTER, ['t-bus']);
  });

  it('marks an item whose suggestion became an event done, naming the event to a viewer who may see it (#8159)', async () => {
    const EVENT = '77777777-7777-4777-8777-777777777777';
    const { service, repo, tasks, events, itemTasks } = build();
    repo.listKeyedForSource.mockResolvedValue([
      // The accept empties the payload: only the result names the event.
      { ...accepted('Book the bus', EVENT), payload: {} },
    ]);
    events.eventIdsAmong.mockResolvedValue(new Set([EVENT]));
    events.findVisibleByIds.mockResolvedValue([
      {
        id: EVENT,
        name: 'Bus day',
        start_time: '2026-11-14T15:00:00.000Z',
        start_date: null,
      },
    ]);
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER),
    ).resolves.toEqual([
      {
        index: 0,
        done: true,
        group: null,
        who: { audience: null, audience_name: null, assignee_ids: [] },
        status: 'done',
        task: null,
        event: {
          id: EVENT,
          name: 'Bus day',
          start_time: '2026-11-14T15:00:00.000Z',
          start_date: null,
        },
      },
    ]);
    expect(events.findVisibleByIds).toHaveBeenCalledWith(
      [EVENT],
      CHAPTER,
      OFFICER,
    );
    // Never read as a task or a posting.
    expect(tasks.doneMarks).not.toHaveBeenCalled();
    expect(tasks.followPostings).toHaveBeenCalledWith(CHAPTER, []);

    // One the viewer can't see: still done, naming nothing.
    events.findVisibleByIds.mockResolvedValue([]);
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER),
    ).resolves.toEqual([
      {
        index: 0,
        done: true,
        group: null,
        who: { audience: null, audience_name: null, assignee_ids: [] },
        status: 'done',
        task: null,
        event: null,
      },
    ]);

    // One deleted since is no event in the chapter: the item is free again.
    events.eventIdsAmong.mockResolvedValueOnce(new Set());
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER),
    ).resolves.toEqual([]);

    // Not free to be made a task from the row either.
    events.findVisibleByIds.mockResolvedValue([]);
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        { meetings: true, tasks: true },
      ),
    ).rejects.toMatchObject({
      body: expect.objectContaining({
        code: 'meeting.action_item.already_task',
      }),
    });
    expect(itemTasks.claim).not.toHaveBeenCalled();
  });

  it('tells the one member a task went to which task it is, and nobody else (#6062)', async () => {
    const { service, repo, tasks } = build();
    repo.listKeyedForSource.mockResolvedValue([
      accepted('Book the bus', 't-bus'),
      accepted('Order shirts', 't-shirts'),
    ]);
    const jakes = { audience: null, audience_name: null, assignee_ids: [JAKE] };
    const several = {
      audience: null,
      audience_name: null,
      assignee_ids: [JAKE, SAM],
    };
    tasks.doneMarks.mockResolvedValue(
      new Map([
        ['t-bus', { done: false, overdue: false, group: null, who: jakes }],
        [
          't-shirts',
          {
            done: false,
            overdue: false,
            group: { done: 0, total: 2 },
            who: several,
          },
        ],
      ]),
    );
    const read = await service.actionItemTasks(CHAPTER, MEETING, JAKE);
    // His own task opens; a copy of a task for several names a task that
    // isn't his to open.
    expect(read.map((mark) => mark.task?.id ?? null)).toEqual(['t-bus', null]);
    const sams = await service.actionItemTasks(CHAPTER, MEETING, SAM);
    expect(sams.map((mark) => mark.task)).toEqual([null, null]);
  });

  it('passes on a task for everyone with its counts', async () => {
    const { service, repo, tasks } = build();
    repo.listKeyedForSource.mockResolvedValue([
      accepted('Order shirts', 't-shirts'),
    ]);
    tasks.doneMarks.mockResolvedValue(
      new Map([
        [
          't-shirts',
          {
            done: false,
            overdue: true,
            group: { done: 14, total: 20 },
            who: WHO_SOLO,
          },
        ],
      ]),
    );
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER),
    ).resolves.toEqual([
      {
        index: 1,
        done: false,
        group: { done: 14, total: 20 },
        who: WHO_SOLO,
        status: 'overdue',
        task: null,
        event: null,
      },
    ]);
  });

  it('tells an officer who manages tasks which task each item became, and whose (#6051)', async () => {
    const { service, repo, tasks } = build();
    repo.listKeyedForSource.mockResolvedValue([
      accepted('Book the bus', 't-bus'),
    ]);
    const who = {
      audience: 'role' as const,
      audience_name: 'Cabinet',
      assignee_ids: [],
    };
    tasks.doneMarks.mockResolvedValue(
      new Map([
        [
          't-bus',
          { done: false, overdue: false, group: { done: 0, total: 6 }, who },
        ],
      ]),
    );
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER, { withTask: true }),
    ).resolves.toEqual([
      {
        index: 0,
        done: false,
        group: { done: 0, total: 6 },
        who,
        status: 'todo',
        task: { id: 't-bus', who },
        event: null,
      },
    ]);
  });

  it('gives a task to the first of two items that read the same', async () => {
    const { service, repo, tasks, meetings } = build();
    meetings.get.mockResolvedValue({
      meeting: meeting({
        content: {
          ...meeting().content,
          action_items: [
            { text: 'Order shirts', owner_user_id: null, due_date: null },
            { text: 'order shirts.', owner_user_id: null, due_date: null },
          ],
        },
      }),
    });
    repo.listKeyedForSource.mockResolvedValue([
      accepted('Order shirts', 't-shirts'),
    ]);
    tasks.doneMarks.mockResolvedValue(
      new Map([
        [
          't-shirts',
          { done: true, overdue: false, group: null, who: WHO_SOLO },
        ],
      ]),
    );
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER),
    ).resolves.toEqual([
      {
        index: 0,
        done: true,
        group: null,
        who: WHO_SOLO,
        status: 'done',
        task: null,
        event: null,
      },
    ]);
  });

  it('leaves out an item whose task was deleted since', async () => {
    const { service, repo } = build();
    repo.listKeyedForSource.mockResolvedValue([
      accepted('Book the bus', 't-gone'),
    ]);
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER),
    ).resolves.toEqual([]);
  });

  describe('an item accepted as a task up for grabs (#5508)', () => {
    const OPEN_MARK = {
      done: false,
      overdue: false,
      group: null,
      who: { audience: null, audience_name: null, assignee_ids: [] },
    };

    it('shows a box not yet ticked while nobody has claimed it', async () => {
      const { service, repo, tasks } = build();
      repo.listKeyedForSource.mockResolvedValue([
        accepted('Book the bus', 'posting-1'),
      ]);
      tasks.followPostings.mockResolvedValue(
        new Map([['posting-1', { open: OPEN_MARK }]]),
      );
      await expect(
        service.actionItemTasks(CHAPTER, MEETING, OFFICER, { withTask: true }),
      ).resolves.toEqual([
        {
          index: 0,
          done: false,
          group: null,
          who: OPEN_MARK.who,
          status: 'todo',
          // No task yet for an officer to open.
          task: null,
          event: null,
        },
      ]);
      expect(tasks.followPostings).toHaveBeenCalledWith(CHAPTER, ['posting-1']);
      expect(tasks.doneMarks).not.toHaveBeenCalled();
    });

    it('follows the task a claim made, and ticks when it is done', async () => {
      const { service, repo, tasks } = build();
      repo.listKeyedForSource.mockResolvedValue([
        accepted('Book the bus', 'posting-1'),
      ]);
      tasks.followPostings.mockResolvedValue(
        new Map([['posting-1', { taskId: 't-claimed' }]]),
      );
      tasks.doneMarks.mockResolvedValue(
        new Map([
          [
            't-claimed',
            { done: true, overdue: false, group: null, who: WHO_SOLO },
          ],
        ]),
      );
      await expect(
        service.actionItemTasks(CHAPTER, MEETING, OFFICER, { withTask: true }),
      ).resolves.toEqual([
        {
          index: 0,
          done: true,
          group: null,
          who: WHO_SOLO,
          status: 'done',
          task: { id: 't-claimed', who: WHO_SOLO },
          event: null,
        },
      ]);
      expect(tasks.doneMarks).toHaveBeenCalledWith(CHAPTER, ['t-claimed']);
    });

    it('leaves the item out once its claimed task was deleted', async () => {
      const { service, repo, tasks } = build();
      repo.listKeyedForSource.mockResolvedValue([
        accepted('Book the bus', 'posting-1'),
      ]);
      tasks.followPostings.mockResolvedValue(new Map([['posting-1', null]]));
      await expect(
        service.actionItemTasks(CHAPTER, MEETING, OFFICER),
      ).resolves.toEqual([]);
      expect(tasks.doneMarks).not.toHaveBeenCalled();
    });

    it.each([
      ['its claimed task was deleted', null],
      // Deleted while open: no posting, and no task by that id.
      ['the posting was deleted', undefined],
    ])('makes the item a task again once %s', async (_label, follow) => {
      const { service, repo, tasks, itemTasks } = build();
      repo.listKeyedForSource.mockResolvedValue([
        accepted('Book the bus', 'posting-1'),
      ]);
      tasks.followPostings.mockResolvedValue(
        follow === undefined ? new Map() : new Map([['posting-1', follow]]),
      );
      tasks.doneMarks.mockImplementation(
        async (_chapterId: string, ids: string[]) =>
          new Map(
            ids.includes('t-new')
              ? [
                  [
                    't-new',
                    {
                      done: false,
                      overdue: false,
                      group: null,
                      who: WHO_SOLO,
                    },
                  ],
                ]
              : [],
          ),
      );
      await expect(
        service.makeTask(
          CHAPTER,
          OFFICER,
          MEETING,
          0,
          { text: 'Book the bus', assignee_ids: [JAKE] },
          null,
        ),
      ).resolves.toMatchObject({ index: 0, task: { id: 't-new' } });
      expect(itemTasks.claim).toHaveBeenCalled();
      expect(tasks.create).toHaveBeenCalled();
    });

    it('still refuses Create task while it is unclaimed', async () => {
      const { service, repo, tasks, itemTasks } = build();
      repo.listKeyedForSource.mockResolvedValue([
        accepted('Book the bus', 'posting-1'),
      ]);
      tasks.followPostings.mockResolvedValue(
        new Map([['posting-1', { open: OPEN_MARK }]]),
      );
      await expect(
        service.makeTask(
          CHAPTER,
          OFFICER,
          MEETING,
          0,
          { text: 'Book the bus', assignee_ids: [JAKE] },
          null,
        ),
      ).rejects.toMatchObject({
        body: { code: 'meeting.action_item.already_task' },
      });
      expect(tasks.create).not.toHaveBeenCalled();
      expect(itemTasks.claim).not.toHaveBeenCalled();
    });
  });

  it('says nothing for a draft', async () => {
    const { service, repo, meetings } = build();
    meetings.get.mockResolvedValue({ meeting: meeting({ status: 'draft' }) });
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER),
    ).resolves.toEqual([]);
    expect(repo.listKeyedForSource).not.toHaveBeenCalled();
  });
});

describe('makeTask: an action item made a task from the minutes (#6062)', () => {
  const MODULES = null;
  const mark = {
    done: false,
    overdue: false,
    group: null,
    who: { audience: null, audience_name: null, assignee_ids: [JAKE] },
  };
  const expected = (index: number, id: string) => ({
    index,
    done: mark.done,
    group: mark.group,
    who: mark.who,
    status: 'todo',
    task: { id, who: mark.who },
    event: null,
  });

  it('claims the item, makes the task linked to the meeting, and fills the claim', async () => {
    const { service, tasks, itemTasks } = build();
    itemTasks.listForMeeting
      .mockResolvedValueOnce([])
      .mockResolvedValue([
        { item_key: actionItemKey('Book the bus'), task_id: 't-new' },
      ]);
    tasks.doneMarks.mockResolvedValue(new Map([['t-new', mark]]));

    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).resolves.toEqual(expected(0, 't-new'));

    expect(itemTasks.claim).toHaveBeenCalledWith(
      expect.objectContaining({
        meeting_id: MEETING,
        item_key: actionItemKey('Book the bus'),
        chapter_id: CHAPTER,
        created_by: OFFICER,
      }),
      expect.any(String),
    );
    expect(tasks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        chapter_id: CHAPTER,
        title: 'Book the bus',
        // A list even of one, so the pick is held to the active-member rule.
        assignee_id: null,
        assignee_ids: [JAKE],
        // The day the minutes named, when none is sent.
        due_date: '2026-11-14',
        meeting_id: MEETING,
        created_by: OFFICER,
      }),
    );
    expect(itemTasks.setTask).toHaveBeenCalledWith(
      CHAPTER,
      MEETING,
      actionItemKey('Book the bus'),
      { id: 't-new', group_id: null },
    );
  });

  it('describes the task with the item’s details (Paul, 2026-12-01)', async () => {
    const { service, tasks, meetings, itemTasks } = build();
    itemTasks.listForMeeting.mockResolvedValueOnce([]).mockResolvedValue([
      {
        item_key: actionItemKey(
          'Send the two reimbursement items to Mark Holloway',
        ),
        task_id: 't-new',
      },
    ]);
    tasks.doneMarks.mockResolvedValue(new Map([['t-new', mark]]));
    meetings.get.mockResolvedValue({
      meeting: meeting({
        content: {
          action_items: [
            {
              text: 'Send the two reimbursement items to Mark Holloway',
              details: 'Mark Holloway is the house corporation treasurer.',
              owner_user_id: null,
              due_date: null,
            },
          ],
        },
      }),
    });
    await service.makeTask(
      CHAPTER,
      OFFICER,
      MEETING,
      0,
      {
        text: 'Send the two reimbursement items to Mark Holloway',
        assignee_ids: [JAKE],
      },
      MODULES,
    );
    expect(tasks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        description: 'Mark Holloway is the house corporation treasurer.',
      }),
    );
  });

  it('gives several members each their own copy, with the words and day sent', async () => {
    const OTHER = '44444444-4444-4444-8444-444444444444';
    const { service, tasks, itemTasks } = build();
    itemTasks.listForMeeting
      .mockResolvedValueOnce([])
      .mockResolvedValue([
        { item_key: actionItemKey('Order shirts'), task_id: 't-new' },
      ]);
    tasks.doneMarks.mockResolvedValue(new Map([['t-new', mark]]));
    await service.makeTask(
      CHAPTER,
      OFFICER,
      MEETING,
      1,
      {
        text: 'Order shirts',
        assignee_ids: [JAKE, OTHER, JAKE],
        title: 'Order chapter shirts',
        due_date: null,
      },
      MODULES,
    );
    expect(tasks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Order chapter shirts',
        assignee_id: null,
        assignee_ids: [JAKE, OTHER],
        due_date: null,
      }),
    );
  });

  it('makes nothing for an item already a task through Suggested tasks', async () => {
    const { service, repo, tasks, itemTasks } = build();
    repo.listKeyedForSource.mockResolvedValue([
      {
        status: 'accepted',
        result_id: 't-bus',
        dedupe_key: actionItemKey('Book the bus'),
      },
    ]);
    tasks.doneMarks.mockResolvedValue(new Map([['t-bus', mark]]));
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).resolves.toEqual(expected(0, 't-bus'));
    expect(tasks.create).not.toHaveBeenCalled();
    expect(itemTasks.claim).not.toHaveBeenCalled();
  });

  it('accepts a suggestion still waiting for the item instead of making a second task', async () => {
    const { service, repo, tasks, suggestions, itemTasks } = build();
    const waiting = {
      id: 'sugg-1',
      status: 'pending',
      expires_at: '2999-01-01T00:00:00.000Z',
      result_id: null,
      dedupe_key: actionItemKey('Book the bus'),
    };
    repo.listKeyedForSource
      .mockResolvedValueOnce([waiting])
      .mockResolvedValue([
        { ...waiting, status: 'accepted', result_id: 't-bus' },
      ]);
    tasks.doneMarks.mockResolvedValue(new Map([['t-bus', mark]]));
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).resolves.toEqual(expected(0, 't-bus'));
    expect(suggestions.accept).toHaveBeenCalledWith(
      CHAPTER,
      OFFICER,
      'sugg-1',
      expect.objectContaining({
        edits: {
          kind: 'task',
          fields: expect.objectContaining({
            title: 'Book the bus',
            assignee_id: JAKE,
          }),
        },
      }),
    );
    expect(tasks.create).not.toHaveBeenCalled();
    expect(itemTasks.claim).not.toHaveBeenCalled();
  });

  it('leaves the suggestion its own day and time when the officer sent none', async () => {
    const { service, repo, tasks, suggestions } = build();
    const waiting = {
      id: 'sugg-1',
      status: 'pending',
      expires_at: '2999-01-01T00:00:00.000Z',
      result_id: null,
      dedupe_key: actionItemKey('Book the bus'),
    };
    repo.listKeyedForSource
      .mockResolvedValueOnce([waiting])
      .mockResolvedValue([
        { ...waiting, status: 'accepted', result_id: 't-bus' },
      ]);
    tasks.doneMarks.mockResolvedValue(new Map([['t-bus', mark]]));
    await service.makeTask(
      CHAPTER,
      OFFICER,
      MEETING,
      0,
      { text: 'Book the bus', assignee_ids: [JAKE] },
      MODULES,
    );
    const fields = (
      suggestions.accept.mock.calls as unknown as [
        string,
        string,
        string,
        { edits: { fields: Record<string, unknown> } },
      ][]
    )[0][3].edits.fields;
    expect(fields).not.toHaveProperty('due_date');
  });

  it.each([
    ['expired but not yet swept', 'pending', '2000-01-01T00:00:00.000Z'],
    ['dismissed', 'dismissed', '2999-01-01T00:00:00.000Z'],
  ])(
    'makes the task itself past a suggestion %s',
    async (_label, status, expiresAt) => {
      const { service, repo, suggestions, tasks } = build();
      repo.listKeyedForSource.mockResolvedValue([
        {
          id: 'sugg-x',
          status,
          expires_at: expiresAt,
          result_id: null,
          dedupe_key: actionItemKey('Book the bus'),
        },
      ]);
      tasks.doneMarks.mockResolvedValue(new Map([['t-new', mark]]));
      await service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      );
      expect(suggestions.accept).not.toHaveBeenCalled();
      expect(tasks.create).toHaveBeenCalled();
    },
  );

  it.each([
    ['being accepted right now', 'accepting', null],
    // Up for grabs: its result is a posting, not a task, until claimed.
    ['accepted as a task up for grabs', 'accepted', 'posting-1'],
  ])(
    'refuses an item whose suggestion is %s, making nothing',
    async (_label, status, resultId) => {
      const { service, repo, tasks, itemTasks } = build();
      // Up for grabs and nobody has claimed it (#5508).
      tasks.followPostings.mockResolvedValue(
        new Map([
          [
            'posting-1',
            {
              open: {
                done: false,
                overdue: false,
                group: null,
                who: { audience: null, audience_name: null, assignee_ids: [] },
              },
            },
          ],
        ]),
      );
      repo.listKeyedForSource.mockResolvedValue([
        {
          id: 'sugg-1',
          status,
          expires_at: '2999-01-01T00:00:00.000Z',
          result_id: resultId,
          dedupe_key: actionItemKey('Book the bus'),
        },
      ]);
      await expect(
        service.makeTask(
          CHAPTER,
          OFFICER,
          MEETING,
          0,
          { text: 'Book the bus', assignee_ids: [JAKE] },
          MODULES,
        ),
      ).rejects.toMatchObject({
        body: { code: 'meeting.action_item.already_task' },
      });
      expect(tasks.create).not.toHaveBeenCalled();
      expect(itemTasks.claim).not.toHaveBeenCalled();
    },
  );

  it('refuses while the chapter has Meetings off', async () => {
    const { service, meetings } = build();
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        { meetings: false },
      ),
    ).rejects.toThrow();
    expect(meetings.get).not.toHaveBeenCalled();
  });

  it('refuses an item of only punctuation', async () => {
    const { service, meetings, tasks } = build();
    meetings.get.mockResolvedValue({
      meeting: meeting({
        content: {
          action_items: [{ text: '...', owner_user_id: null, due_date: null }],
        },
      }),
    });
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: '...', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).rejects.toMatchObject({
      body: { code: 'meeting.action_item.empty' },
    });
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it('takes the task back and frees the item when linking it fails', async () => {
    const { service, tasks, itemTasks } = build();
    itemTasks.setTask.mockRejectedValue(new Error('link failed'));
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).rejects.toThrow('link failed');
    expect(tasks.delete).toHaveBeenCalledWith('t-new', CHAPTER);
    expect(itemTasks.release).toHaveBeenCalled();
  });

  it('keeps the original error when giving the claim back fails too', async () => {
    const { service, tasks, itemTasks } = build();
    tasks.create.mockRejectedValue(new Error('not an active member'));
    itemTasks.release.mockRejectedValue(new Error('db down'));
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).rejects.toThrow('not an active member');
  });

  it('follows another copy of a group whose linked copy was deleted', async () => {
    const { service, tasks, itemTasks } = build();
    itemTasks.listForMeeting.mockResolvedValue([
      {
        item_key: actionItemKey('Order shirts'),
        task_id: null,
        task_group_id: 'group-1',
      },
    ]);
    tasks.copyOfGroups.mockResolvedValue(new Map([['group-1', 't-sam']]));
    tasks.doneMarks.mockResolvedValue(new Map([['t-sam', mark]]));
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER, { withTask: true }),
    ).resolves.toEqual([expected(1, 't-sam')]);
    expect(tasks.copyOfGroups).toHaveBeenCalledWith(CHAPTER, ['group-1']);
  });

  it('refuses when the minutes changed since the officer read them', async () => {
    const { service, tasks } = build();
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the van', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).rejects.toMatchObject({
      body: { code: 'meeting.action_item.changed' },
    });
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it('refuses a draft', async () => {
    const { service, meetings } = build();
    meetings.get.mockResolvedValue({ meeting: meeting({ status: 'draft' }) });
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).rejects.toMatchObject({
      body: { code: 'meeting.action_item.not_posted' },
    });
  });

  it('tells the second of two officers at once that it is a task already', async () => {
    const { service, tasks, itemTasks } = build();
    itemTasks.claim.mockResolvedValue(false);
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).rejects.toMatchObject({
      body: { code: 'meeting.action_item.already_task' },
    });
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it('gives the claim back when the task could not be made', async () => {
    const { service, tasks, itemTasks } = build();
    tasks.create.mockRejectedValue(new Error('boom'));
    await expect(
      service.makeTask(
        CHAPTER,
        OFFICER,
        MEETING,
        0,
        { text: 'Book the bus', assignee_ids: [JAKE] },
        MODULES,
      ),
    ).rejects.toThrow('boom');
    expect(itemTasks.release).toHaveBeenCalledWith(
      CHAPTER,
      MEETING,
      actionItemKey('Book the bus'),
    );
    expect(itemTasks.setTask).not.toHaveBeenCalled();
  });

  it('reads a task made from the minutes on the checkboxes', async () => {
    const { service, tasks, itemTasks } = build();
    itemTasks.listForMeeting.mockResolvedValue([
      { item_key: actionItemKey('Order shirts'), task_id: 't-made' },
      // A claim still being made has no task to read.
      { item_key: actionItemKey('Book the bus'), task_id: null },
    ]);
    tasks.doneMarks.mockResolvedValue(new Map([['t-made', mark]]));
    await expect(
      service.actionItemTasks(CHAPTER, MEETING, OFFICER, { withTask: true }),
    ).resolves.toEqual([expected(1, 't-made')]);
  });

  it('never suggests an item already made a task from the minutes', async () => {
    const env = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = 'scripted';
    const { service, suggestions, itemTasks } = build();
    itemTasks.listForMeeting.mockResolvedValue([
      { item_key: actionItemKey('Book the bus'), task_id: 't-made' },
    ]);
    try {
      await service.sync(meeting(), { reason: 'edited', actorId: OFFICER });
    } finally {
      if (env === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = env;
    }
    const call = (
      suggestions.reconcileSource.mock.calls as unknown as [
        { proposals: { dedupeKey: string }[] },
      ][]
    )[0][0];
    expect(call.proposals.map((proposal) => proposal.dedupeKey)).toEqual([
      actionItemKey('Order shirts'),
    ]);
  });
});

describe('seriesOpenActionItems: what a repeating meeting still owes (#5482)', () => {
  const accepted = (text: string, taskId: string) => ({
    status: 'accepted',
    result_id: taskId,
    dedupe_key: actionItemKey(text),
  });
  const item = (text: string) => ({
    text,
    owner_user_id: null,
    assignee_ids: null,
    audience: null,
    due_date: null,
  });

  it("lists the open items of the series' posted minutes only, under the viewer's read", async () => {
    const { service, repo, tasks, meetings } = build();
    const newer = summary({
      id: 'm-newer',
      event_start_time: '2026-11-16T00:00:00.000Z',
      content: { action_items: [item('Book the bus'), item('Order shirts')] },
    });
    const older = summary({
      id: 'm-older',
      content: { action_items: [item('Send the reminder')] },
    });
    const draft = summary({ id: 'm-draft', status: 'draft' });
    const other = summary({ id: 'm-other' });
    meetings.listWithFacts.mockResolvedValue({
      rows: [newer, draft, older, other],
      facts: new Map([
        ['m-newer', { series_key: 'head' }],
        ['m-draft', { series_key: 'head' }],
        ['m-older', { series_key: 'head' }],
        ['m-other', { series_key: 'elsewhere' }],
      ]),
    });
    repo.listKeyedForSource.mockImplementation(
      async (_c: string, source: { id: string }) =>
        source.id === 'm-newer'
          ? [
              accepted('Book the bus', 't-bus'),
              accepted('Order shirts', 't-shirts'),
            ]
          : [],
    );
    tasks.doneMarks.mockResolvedValue(
      new Map([
        ['t-bus', { done: true, group: null }],
        ['t-shirts', { done: false, group: { done: 3, total: 20 } }],
      ]),
    );

    await expect(
      service.seriesOpenActionItems(CHAPTER, OFFICER, 'head'),
    ).resolves.toEqual([
      {
        meeting_id: 'm-newer',
        event_start_time: '2026-11-16T00:00:00.000Z',
        items: [
          {
            index: 1,
            text: 'Order shirts',
            owner_user_id: null,
            assignee_ids: null,
            audience: null,
            due_date: null,
            group: { done: 3, total: 20 },
          },
        ],
      },
      {
        meeting_id: 'm-older',
        event_start_time: '2026-11-09T00:00:00.000Z',
        // Nobody made a task of it: open.
        items: [
          {
            index: 0,
            text: 'Send the reminder',
            owner_user_id: null,
            assignee_ids: null,
            audience: null,
            due_date: null,
            group: null,
          },
        ],
      },
    ]);
    expect(meetings.listWithFacts).toHaveBeenCalledWith(CHAPTER, OFFICER);
  });

  it('closes a later copy of an item with the first copy’s task', async () => {
    const { service, repo, tasks, meetings } = build();
    const twice = summary({
      content: { action_items: [item('Order shirts'), item('order shirts.')] },
    });
    meetings.listWithFacts.mockResolvedValue({
      rows: [twice],
      facts: new Map([[MEETING, { series_key: 'head' }]]),
    });
    repo.listKeyedForSource.mockResolvedValue([
      accepted('Order shirts', 't-shirts'),
    ]);
    tasks.doneMarks.mockResolvedValue(
      new Map([['t-shirts', { done: true, group: null }]]),
    );
    await expect(
      service.seriesOpenActionItems(CHAPTER, OFFICER, 'head'),
    ).resolves.toEqual([]);
  });
});

describe('makePostedTasks: named action items become tasks as minutes post (#6449)', () => {
  const ALL_ON = { tasks: true, meetings: true };
  const env = process.env.AI_PROVIDER;
  beforeEach(() => {
    process.env.AI_PROVIDER = 'scripted';
  });
  afterAll(() => {
    if (env === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = env;
  });
  const posted = (items: unknown[]) =>
    meeting({ content: { action_items: items } });
  const line = (text: string, over: Record<string, unknown> = {}) => ({
    text,
    owner_user_id: null,
    due_date: null,
    ...over,
  });

  it('makes a task of each item that names someone, in order, and leaves the rest in the minutes', async () => {
    const { service, tasks, itemTasks, rbac } = build();
    const made = await service.makePostedTasks(
      posted([
        line('Book the bus', {
          owner_user_id: JAKE,
          due_date: '2026-11-14',
          details: 'Forty seats, back by midnight.',
        }),
        line('Ask the university about a second washer', {
          due_date: '2026-11-20',
        }),
        line('Sweep the porch', { assignee_ids: [JAKE, SAM] }),
      ]),
      OFFICER,
      ALL_ON,
    );

    expect(made).toBe(2);
    expect(rbac.memberHasAnyPermission).toHaveBeenCalledWith(CHAPTER, OFFICER, [
      'tasks:manage',
    ]);
    expect(tasks.create).toHaveBeenCalledTimes(2);
    expect(tasks.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        chapter_id: CHAPTER,
        title: 'Book the bus',
        description: 'Forty seats, back by midnight.',
        assignee_id: null,
        assignee_ids: [JAKE],
        created_by: OFFICER,
        due_date: '2026-11-14',
        point_reward: null,
        meeting_id: MEETING,
      }),
    );
    expect(tasks.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        title: 'Sweep the porch',
        assignee_ids: [JAKE, SAM],
        due_date: null,
      }),
    );
    // One row per item, so the row's Create task and a second post make none.
    expect(
      (itemTasks.claim.mock.calls as unknown as [{ item_key: string }][]).map(
        ([row]) => row.item_key,
      ),
    ).toEqual([
      actionItemKey('Book the bus'),
      actionItemKey('Sweep the porch'),
    ]);
    expect(itemTasks.setTask).toHaveBeenCalledTimes(2);
  });

  it('makes none for a poster who cannot give tasks: posting minutes hands out no permission (Paul, 2026-12-02)', async () => {
    const { service, tasks, itemTasks, rbac } = build();
    rbac.memberHasAnyPermission.mockResolvedValue(false);
    const made = await service.makePostedTasks(
      posted([line('Book the bus', { owner_user_id: JAKE })]),
      SAM,
      ALL_ON,
    );
    expect(made).toBe(0);
    expect(itemTasks.claim).not.toHaveBeenCalled();
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it.each([
    ['Tasks', { tasks: false, meetings: true }],
    ['Meetings', { tasks: true, meetings: false }],
  ])('makes none in a chapter with %s off', async (_name, modules) => {
    const { service, tasks, itemTasks } = build();
    const made = await service.makePostedTasks(
      posted([line('Book the bus', { owner_user_id: JAKE })]),
      OFFICER,
      modules,
    );
    expect(made).toBe(0);
    expect(itemTasks.claim).not.toHaveBeenCalled();
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it('makes none of a draft', async () => {
    const { service, tasks } = build();
    const made = await service.makePostedTasks(
      meeting({
        status: 'draft',
        content: {
          action_items: [line('Book the bus', { owner_user_id: JAKE })],
        },
      }),
      OFFICER,
      ALL_ON,
    );
    expect(made).toBe(0);
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it('gives an item for everyone to each member the meeting invites who can be given a task, read once (Paul, 2026-12-02)', async () => {
    const { service, tasks, meetings } = build();
    const minutes = posted([
      line('Submit your housing form', { audience: 'invited' }),
      line('Bring a wrapped gift', { audience: 'invited' }),
    ]);
    const made = await service.makePostedTasks(minutes, OFFICER, ALL_ON);
    expect(made).toBe(2);
    expect(meetings.invitedMemberIds).toHaveBeenCalledTimes(1);
    expect(meetings.invitedMemberIds).toHaveBeenCalledWith(CHAPTER, minutes);
    expect(tasks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Submit your housing form',
        assignee_ids: [OFFICER, JAKE, SAM],
      }),
    );
  });

  it('leaves an item for everyone alone when the meeting invites nobody who can be given a task', async () => {
    const { service, tasks, meetings, itemTasks } = build();
    meetings.invitedMemberIds.mockResolvedValue([ALUM]);
    const made = await service.makePostedTasks(
      posted([line('Submit your housing form', { audience: 'invited' })]),
      OFFICER,
      ALL_ON,
    );
    expect(made).toBe(0);
    expect(itemTasks.claim).not.toHaveBeenCalled();
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it('keeps going past an item whose task cannot be made, and gives its claim back', async () => {
    const { service, tasks, itemTasks } = build();
    tasks.create
      .mockRejectedValueOnce(
        new Error('Assignee must be a member of the chapter'),
      )
      .mockResolvedValueOnce({ id: 't-2', group_id: null });
    const made = await service.makePostedTasks(
      posted([
        line('Book the bus', { owner_user_id: JAKE }),
        line('Order shirts', { owner_user_id: SAM }),
      ]),
      OFFICER,
      ALL_ON,
    );
    expect(made).toBe(1);
    expect(itemTasks.release).toHaveBeenCalledWith(
      CHAPTER,
      MEETING,
      actionItemKey('Book the bus'),
    );
    expect(itemTasks.setTask).toHaveBeenCalledWith(
      CHAPTER,
      MEETING,
      actionItemKey('Order shirts'),
      { id: 't-2', group_id: null },
    );
  });

  it('makes one task for two items that read the same, and none for an item someone else is already making', async () => {
    const { service, tasks, itemTasks } = build();
    itemTasks.claim.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const made = await service.makePostedTasks(
      posted([
        line('Book the bus', { owner_user_id: JAKE }),
        line('book the bus.', { owner_user_id: SAM }),
        line('Order shirts', { owner_user_id: SAM }),
      ]),
      OFFICER,
      ALL_ON,
    );
    expect(made).toBe(1);
    expect(itemTasks.claim).toHaveBeenCalledTimes(2);
    expect(tasks.create).toHaveBeenCalledTimes(1);
  });

  it('logs the task form’s own refusal without reporting a fault, and reports anything else', async () => {
    const { service, tasks } = build();
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const report = jest.spyOn(caught, 'reportCaughtFailure');
    try {
      tasks.create.mockRejectedValueOnce(
        new InvalidInputError('Everyone you pick must be an active member'),
      );
      await service.makePostedTasks(
        posted([line('Book the bus', { owner_user_id: JAKE })]),
        OFFICER,
        ALL_ON,
      );
      expect(report).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Everyone you pick must be an active member'),
      );

      tasks.create.mockRejectedValueOnce(new Error('connection reset'));
      await service.makePostedTasks(
        posted([line('Book the bus', { owner_user_id: JAKE })]),
        OFFICER,
        ALL_ON,
      );
      expect(report).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'meeting-posted-task' }),
      );
    } finally {
      warn.mockRestore();
      report.mockRestore();
    }
  });

  describe('from the posted listener', () => {
    const run = async (
      change: Record<string, unknown>,
      setup: (built: ReturnType<typeof build>) => void = () => undefined,
    ) => {
      const built = build();
      setup(built);
      built.service.onModuleInit();
      await built.listeners[0](
        posted([
          line('Book the bus', { owner_user_id: JAKE }),
          line('Order shirts'),
        ]),
        change as never,
      );
      return built;
    };

    it('makes the tasks before the suggestions, so a made item is not also suggested', async () => {
      const order: string[] = [];
      const { tasks, suggestions } = await run(
        {
          reason: 'posted',
          actorId: OFFICER,
          tasks: { enabledModules: ALL_ON },
        },
        (built) => {
          built.tasks.create.mockImplementation(async () => {
            order.push('task');
            return { id: 't-new', group_id: null };
          });
          built.itemTasks.listForMeeting.mockImplementation(async () => {
            order.push('read made');
            return [
              { item_key: actionItemKey('Book the bus'), task_id: 't-new' },
            ];
          });
        },
      );
      expect(tasks.create).toHaveBeenCalledTimes(1);
      expect(order).toEqual(['task', 'read made']);
      expect(suggestions.reconcileSource).toHaveBeenCalledWith(
        expect.objectContaining({
          proposals: [
            expect.objectContaining({
              dedupeKey: actionItemKey('Order shirts'),
            }),
          ],
        }),
      );
    });

    it('sends the messages first, and makes no task of an item sent and suggests none (2026-12-03)', async () => {
      const sentKey = actionItemKey('Book the bus');
      const { tasks, suggestions, messages } = await run(
        {
          reason: 'posted',
          actorId: OFFICER,
          tasks: { enabledModules: ALL_ON },
          messages: true,
        },
        (built) => {
          built.messages.sendPosted.mockResolvedValue(new Set([sentKey]));
          built.messages.sentKeys.mockResolvedValue(new Set([sentKey]));
        },
      );
      expect(messages.sendPosted).toHaveBeenCalledWith(
        expect.anything(),
        OFFICER,
      );
      expect(tasks.create).not.toHaveBeenCalled();
      expect(suggestions.reconcileSource).toHaveBeenCalledWith(
        expect.objectContaining({
          proposals: [
            expect.objectContaining({
              dedupeKey: actionItemKey('Order shirts'),
            }),
          ],
        }),
      );
    });

    it('sends nothing on a post that did not ask to', async () => {
      const { messages } = await run({
        reason: 'posted',
        actorId: OFFICER,
        tasks: { enabledModules: ALL_ON },
      });
      expect(messages.sendPosted).not.toHaveBeenCalled();
    });

    it('makes no task on a post that did not ask for them, as every app before #6449 posts', async () => {
      const { tasks, suggestions, rbac } = await run({
        reason: 'posted',
        actorId: OFFICER,
      });
      expect(rbac.memberHasAnyPermission).not.toHaveBeenCalled();
      expect(tasks.create).not.toHaveBeenCalled();
      expect(suggestions.reconcileSource).toHaveBeenCalledWith(
        expect.objectContaining({
          proposals: [
            expect.objectContaining({
              dedupeKey: actionItemKey('Book the bus'),
            }),
            expect.objectContaining({
              dedupeKey: actionItemKey('Order shirts'),
            }),
          ],
        }),
      );
    });

    it('still makes the suggestions when making the tasks fails outright', async () => {
      const { tasks, suggestions } = await run(
        {
          reason: 'posted',
          actorId: OFFICER,
          tasks: { enabledModules: ALL_ON },
        },
        (built) =>
          built.rbac.memberHasAnyPermission.mockRejectedValue(
            new Error('permissions read failed'),
          ),
      );
      expect(tasks.create).not.toHaveBeenCalled();
      expect(suggestions.reconcileSource).toHaveBeenCalledWith(
        expect.objectContaining({
          proposals: [
            expect.objectContaining({
              dedupeKey: actionItemKey('Book the bus'),
            }),
            expect.objectContaining({
              dedupeKey: actionItemKey('Order shirts'),
            }),
          ],
          notify: [OFFICER],
        }),
      );
    });

    it('makes no task when posted minutes are saved again', async () => {
      const { tasks } = await run({
        reason: 'edited',
        actorId: OFFICER,
        tasks: { enabledModules: ALL_ON },
      });
      expect(tasks.create).not.toHaveBeenCalled();
    });

    it('still suggests every item to an officer when the poster could not give tasks', async () => {
      const { tasks, suggestions } = await run(
        { reason: 'posted', actorId: SAM, tasks: { enabledModules: ALL_ON } },
        (built) => built.rbac.memberHasAnyPermission.mockResolvedValue(false),
      );
      expect(tasks.create).not.toHaveBeenCalled();
      expect(suggestions.reconcileSource).toHaveBeenCalledWith(
        expect.objectContaining({
          proposals: [
            expect.objectContaining({
              payload: expect.objectContaining({ assignee_id: JAKE }),
            }),
            expect.objectContaining({
              dedupeKey: actionItemKey('Order shirts'),
            }),
          ],
        }),
      );
    });
  });
});
