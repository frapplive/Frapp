import { EMPTY_MEETING_CONTENT } from '@repo/validation';
import { chapterFixture, memberFixture } from '#test/helpers/entity-fixtures';
import { CONTACT_DETAILS, profile } from '#test/helpers/agent-tool.fixture';
import { answerText, appAnswerSchema, capped } from './app-answer';
import type { AppToolContext } from './app-tool';
import { CalendarAppTool } from './tools/calendar.tool';
import { EventAppTool } from './tools/event.tool';
import { MinutesAppTool } from './tools/minutes.tool';
import { RoleHoldersAppTool } from './tools/role-holders.tool';
import { SearchMinutesAppTool } from './tools/search-minutes.tool';
import { TasksAppTool } from './tools/tasks.tool';
import { YourWeekAppTool } from './tools/your-week.tool';

const context: AppToolContext = {
  chapterId: 'chapter-1',
  userId: 'user-1',
  chapter: chapterFixture({ id: 'chapter-1', name: 'Northfield' }),
  member: memberFixture({ user_id: 'user-1', role_ids: [] }),
  permissions: new Set(['members:view', 'tasks:manage']),
  // Monday, December 28, 2026 at 10:00 PM in New York, already the 29th in UTC.
  now: new Date('2026-12-29T03:00:00.000Z'),
  timeZone: 'America/New_York',
};

const task = (over: Record<string, unknown> = {}) => ({
  id: 'task-1',
  title: 'Order the banner',
  assignee_id: 'user-1',
  due_date: '2026-12-29',
  due_at: null,
  status: 'TODO',
  stored_status: 'TODO',
  completed_at: null,
  confirmed_at: null,
  ...over,
});

const event = (over: Record<string, unknown> = {}) => ({
  id: 'e0000000-0000-4000-8000-000000000001',
  name: 'Cabinet',
  description: null,
  location: 'Chapter house',
  start_time: '2026-12-31T01:00:00.000Z',
  end_time: '2026-12-31T02:00:00.000Z',
  start_date: null,
  end_date: null,
  timing: 'timed',
  is_mandatory: true,
  is_tentative: false,
  calendar_only: false,
  required_role_ids: null,
  excluded_user_ids: [],
  agenda: [],
  ...over,
});

const roster = [
  { user_id: 'user-1', display_name: 'Dana Reyes' },
  { user_id: 'user-2', display_name: 'Avery Lin' },
];
const members = {
  findRosterByChapter: async () => roster,
  findProfilesByChapter: async () => [
    profile({ role_ids: ['role-treasurer'] }),
    profile({ id: 'm2', user_id: 'user-2', display_name: 'Avery Lin' }),
  ],
};

const names = (answer: { groups: { items: { name: string }[] }[] }) =>
  answer.groups.flatMap((group) => group.items.map((entry) => entry.name));

describe('your_week', () => {
  const run = (tasks: unknown[], events: unknown[], over = {}) =>
    new YourWeekAppTool(
      { findByChapter: async () => events } as never,
      { listOwnOpen: async () => tasks } as never,
    ).run({}, { ...context, ...over });

  it('puts late tasks first, then the week by day, a day’s events before its tasks', async () => {
    const answer = await run(
      [
        task({ id: 't3', title: 'Pay the deposit', due_date: '2026-12-30' }),
        task({ id: 't4', title: 'Next month', due_date: '2027-01-20' }),
        task({ id: 't5', title: 'Whenever', due_date: null }),
        task({ due_date: '2026-12-22', status: 'OVERDUE' }),
      ],
      [
        event(),
        event({
          name: 'Formal',
          start_time: '2027-01-30T01:00:00.000Z',
          end_time: '2027-01-30T04:00:00.000Z',
        }),
      ],
    );
    expect(names(answer)).toEqual([
      'Order the banner',
      'Cabinet',
      'Pay the deposit',
    ]);
    // The day is the member's, not UTC's.
    expect(answer.groups[0].items.map((entry) => entry.date)).toEqual([
      '2026-12-22',
      '2026-12-30',
      '2026-12-30',
    ]);
    expect(answer.groups[0].items[0].days_late).toBe(6);
    expect(answer.groups[0].items[1].detail).toBe(
      '8:00 PM, Chapter house, required',
    );
    expect(answer.note).toContain('1 open task with no due date');
    expect(() => appAnswerSchema.parse(answer)).not.toThrow();
  });

  it('shows what comes next when the week is empty', async () => {
    const answer = await run(
      [],
      [
        event({
          start_time: '2027-01-30T01:00:00.000Z',
          end_time: '2027-01-30T04:00:00.000Z',
        }),
      ],
    );
    expect(answer.title).toBe('Nothing this week');
    expect(answer.groups).toMatchObject([
      { heading: 'Coming up', items: [{ name: 'Cabinet' }] },
    ]);
  });

  it('says one that began on an earlier day is on now', async () => {
    const weekend = event({
      name: 'Retreat',
      start_time: '2026-12-27T01:00:00.000Z',
      end_time: '2026-12-30T17:00:00.000Z',
    });
    const answer = await run([], [weekend]);
    expect(answer.groups[0].items[0]).toMatchObject({
      date: '2026-12-28',
      detail: 'On now, until Wednesday, December 30, Chapter house, required',
    });
  });

  it('reads nothing from a part of Frapp the chapter turned off', async () => {
    const answer = await run([task()], [event()], {
      chapter: chapterFixture({
        enabled_modules: { events: false, tasks: false },
      }),
    });
    expect(answer.groups).toEqual([]);
  });
});

describe('tasks', () => {
  const run = (
    tasks: unknown[],
    args: Partial<Parameters<TasksAppTool['run']>[0]> = {},
    over: Partial<AppToolContext> = {},
  ) => {
    const list = jest.fn(async (..._read: unknown[]) => tasks);
    const answer = new TasksAppTool(
      { list } as never,
      { followEntriesOf: async () => ['role:exec'] } as never,
      members as never,
    ).run(
      { whose: '', state: 'open', due_from: '', due_to: '', ...args },
      { ...context, ...over },
    );
    return answer.then((given) => ({ ...given, list }));
  };
  const late = [
    task(),
    task({ id: 'b', title: 'B', due_date: '2026-12-28', status: 'OVERDUE' }),
    task({
      id: 'a',
      title: 'A',
      due_date: '2026-12-20',
      status: 'OVERDUE',
      assignee_id: 'gone',
    }),
  ];

  it('lists the late ones, longest first, with whose they are', async () => {
    const answer = await run(late, { state: 'past_due' });
    expect(answer.title).toBe('2 past due');
    expect(answer.groups[0].items).toMatchObject([
      { name: 'A', detail: 'A former member', person: null, days_late: 8 },
      { name: 'B', detail: 'Dana Reyes', person: 'Dana Reyes', days_late: 0 },
    ]);
    expect(await run([task()], { state: 'past_due' })).toMatchObject({
      title: 'Nothing past due',
      groups: [],
    });
  });

  it('takes one member by name, or the person asking', async () => {
    const both = [task(), task({ id: 'b', title: 'B', assignee_id: 'user-2' })];
    const avery = await run(both, { whose: 'avery' });
    expect([avery.detail, names(avery)]).toEqual(['Avery Lin', ['B']]);
    const own = await run(both, { whose: 'me' });
    expect(names(own)).toEqual(['Order the banner']);
    expect(own.groups[0].items[0]).toMatchObject({
      detail: null,
      person: null,
    });
    expect((await run(both, { whose: 'zed' })).title).toBe(
      'No member by that name',
    );
  });

  it('keeps to the days asked for, and says which have no day', async () => {
    const tasks = [
      task({ id: 'x', title: 'Undated', due_date: null }),
      task({ id: 'y', title: 'January', due_date: '2027-01-08' }),
      task(),
    ];
    expect(names(await run(tasks, { due_to: '2026-12-31' }))).toEqual([
      'Order the banner',
    ]);
    const all = await run(tasks);
    expect(names(all)).toEqual(['Order the banner', 'January', 'Undated']);
    expect(all.note).toContain('1 of them has no due date');
    expect(names(await run(tasks, { due_from: '2026-12-30' }))).toEqual([
      'January',
    ]);
  });

  it('says how many it leaves out, and how to ask for them', async () => {
    const many = (count: number, over = {}) =>
      Array.from({ length: count }, (_, n) =>
        task({ id: `t${n}`, title: `Task ${n}`, ...over }),
      );
    const all = await run(many(61));
    expect([all.title, all.more]).toEqual(['61 open tasks', 1]);
    expect(all.note).toContain(
      "The first 60 are here. Ask again for one person's, or by due day",
    );
    expect((await run(many(61), { whose: 'me' })).note).toContain(
      'Ask again by due day',
    );
    const finished = await run(
      many(500, { confirmed_at: '2026-12-01T12:00:00.000Z' }),
      { state: 'done' },
    );
    expect(finished.note).toContain('Only the 500 newest finished tasks');
  });

  it('tells marked done from confirmed', async () => {
    const waiting = task({
      title: 'Waiting',
      status: 'COMPLETED',
      stored_status: 'COMPLETED',
      completed_at: '2026-12-28T12:00:00.000Z',
    });
    expect(names(await run([task(), waiting]))).toEqual(['Order the banner']);
    expect(names(await run([task(), waiting], { state: 'waiting' }))).toEqual([
      'Waiting',
    ]);
    const done = await run(
      [
        task({ title: 'First', confirmed_at: '2026-12-01T12:00:00.000Z' }),
        task({ title: 'Last', confirmed_at: '2026-12-20T12:00:00.000Z' }),
      ],
      { state: 'done' },
    );
    expect(names(done)).toEqual(['Last', 'First']);
    expect(done.groups[0].items[0].detail).toBe(
      'Dana Reyes, done Sunday, December 20',
    );
    expect(done.list.mock.calls[0][3]).toEqual({ confirmed: true, limit: 500 });
  });

  it('reads the board an ordinary member has, and says others may have more', async () => {
    const answer = await run(
      [task()],
      {},
      { permissions: new Set(['members:view']) },
    );
    expect(answer.list.mock.calls[0].slice(2)).toEqual([
      false,
      { confirmed: false },
      ['role:exec'],
    ]);
    expect(answer.note).toContain('other members may have more');
    const officer = await run([task()], {}, { permissions: new Set(['*']) });
    expect(officer.list.mock.calls[0].slice(2)).toEqual([
      true,
      { confirmed: false },
      [],
    ]);
    expect(officer.note).toBeNull();
  });
});

describe('calendar', () => {
  const run = async (
    events: unknown[],
    args: { from?: string; to?: string; words?: string } = {},
  ) => {
    const findByChapter = jest.fn(async (..._read: unknown[]) => events);
    const answer = await new CalendarAppTool({ findByChapter } as never).run(
      { from: '', to: '', words: '', ...args },
      context,
    );
    const read = findByChapter.mock.calls[0][2] as Record<string, string>;
    // Without the member, the read gives every event in the chapter.
    expect(findByChapter.mock.calls[0].slice(0, 2)).toEqual([
      context.chapterId,
      context.userId,
    ]);
    return { ...answer, read: [read.endsAfter, read.startsBefore] };
  };

  it('reads the month from today, or from the day given', async () => {
    expect((await run([])).read).toEqual([
      '2026-12-28T05:00:00.000Z',
      '2027-01-28T05:00:00.000Z',
    ]);
    expect((await run([], { from: '2027-03-01' })).read).toEqual([
      '2027-03-01T05:00:00.000Z',
      '2027-04-01T04:00:00.000Z',
    ]);
    // A day that isn't on the calendar is no day.
    expect((await run([], { from: '2026-02-30' })).read[0]).toBe(
      '2026-12-28T05:00:00.000Z',
    );
    // Only a last day still starts with today's midnight, or before one past.
    expect((await run([], { to: '2026-12-31' })).read).toEqual([
      '2026-12-28T05:00:00.000Z',
      '2027-01-01T05:00:00.000Z',
    ]);
    expect((await run([], { to: '2026-12-01' })).read[1]).toBe(
      '2026-12-02T05:00:00.000Z',
    );
  });

  it('leaves out the all-day events either side of the days asked for', async () => {
    // Stored midnight to midnight, which the read takes in at both ends.
    const allDay = (day: string, next: string) =>
      event({
        name: day,
        timing: 'all_day',
        start_date: day,
        end_date: day,
        start_time: `${day}T05:00:00.000Z`,
        end_time: `${next}T05:00:00.000Z`,
      });
    const answer = await run(
      [
        allDay('2027-01-08', '2027-01-09'),
        allDay('2027-01-09', '2027-01-10'),
        allDay('2027-01-10', '2027-01-11'),
        event({
          name: 'Ended at midnight',
          start_time: '2027-01-09T02:00:00.000Z',
          end_time: '2027-01-09T05:00:00.000Z',
        }),
      ],
      { from: '2027-01-09', to: '2027-01-09' },
    );
    expect(names(answer)).toEqual(['2027-01-09']);
  });

  it('lists what is on in order, with what each asks of the person', async () => {
    const answer = await run(
      [
        event({
          name: 'Formal',
          start_time: '2027-01-10T01:00:00.000Z',
          end_time: '2027-01-10T04:00:00.000Z',
          is_mandatory: false,
        }),
        event(),
        event({ name: 'Officers only', required_role_ids: ['role-exec'] }),
      ],
      { from: '2026-12-28', to: '2027-01-31' },
    );
    expect(answer.title).toBe('3 events');
    expect(names(answer)).toEqual(['Cabinet', 'Officers only', 'Formal']);
    expect(answer.groups[0].items.map(({ detail }) => detail)).toEqual([
      '8:00 PM, Chapter house, required',
      '8:00 PM, Chapter house, not invited',
      '8:00 PM, Chapter house',
    ]);
    expect(answer.note).toContain('January 31, 2027');
  });

  it('keeps to the words, and says what else is on', async () => {
    const answer = await run([event()], { words: 'formal' });
    expect(answer).toMatchObject({ title: 'No events', groups: [] });
    expect(answer.note).toContain('1 other event is on then');
  });

  it('says so when it can’t cover or list it all', async () => {
    const answer = await run(
      Array.from({ length: 61 }, (_, n) => event({ name: `Event ${n}` })),
      { from: '2026-01-01', to: '2027-12-31' },
    );
    expect(answer.more).toBe(1);
    expect(answer.note).toContain('at most 366 days');
    expect(answer.note).toContain('The first 60 are here');
  });
});

describe('event', () => {
  const run = (events: unknown[], args: { event: string; on: string }) =>
    new EventAppTool({
      findByChapter: async () => events,
      findById: async (id: string) =>
        events.find((row) => (row as { id: string }).id === id),
      findOne: async (id: string) =>
        events.find((row) => (row as { id: string }).id === id),
    } as never).run(args, context);

  it('answers with the agenda in order', async () => {
    const answer = await run(
      [
        event({
          agenda: [
            { id: '1', text: 'Vote on formal', done: false },
            { id: '2', text: 'House work day', done: true },
          ],
        }),
      ],
      { event: 'cabinet', on: '' },
    );
    expect(answer.title).toBe('Cabinet');
    expect(answer.detail).toBe(
      'Wednesday, December 30 at 8:00 PM, Chapter house',
    );
    expect(names(answer)).toEqual(['Vote on formal', 'House work day']);
    expect(answer.note).toContain('has to be there');
  });

  it('offers each different event before more days of one', async () => {
    const dinners = [0, 1, 2, 3, 4, 5].map((week) =>
      event({
        id: `e0000000-0000-4000-8000-00000000001${week}`,
        name: 'Formal dinner',
        parent_event_id: 'dinners',
        start_time: `2027-01-0${week + 1}T01:00:00.000Z`,
        end_time: `2027-01-0${week + 1}T02:00:00.000Z`,
      }),
    );
    const past = event({
      name: 'Spring formal',
      start_time: '2026-10-04T00:00:00.000Z',
      end_time: '2026-10-04T03:00:00.000Z',
    });
    const answer = await run([...dinners, past], { event: 'formal', on: '' });
    expect(answer.title).toBe('Which event?');
    expect(names(answer).slice(0, 2)).toEqual([
      'Formal dinner',
      'Spring formal',
    ]);
    expect(answer.groups[0].items[1].detail).toContain('already happened');
    expect(answer.more).toBe(1);
  });

  const chapter = (id: number, name: string, day: string) =>
    event({
      id: `e0000000-0000-4000-8000-0000000000a${id}`,
      name,
      start_time: `${day}T00:00:00.000Z`,
      end_time: `${day}T01:00:00.000Z`,
    });

  it.each([
    'chapter meeting',
    'next chapter',
    'Next chapter meeting',
    'chapter',
  ])(
    'takes “%s” for the next one, not an older one called exactly that',
    async (asked) => {
      const answer = await run(
        [
          chapter(1, 'Chapter meeting', '2026-11-18'),
          chapter(2, 'Chapter', '2026-12-14'),
          chapter(3, 'Chapter', '2027-01-11'),
          chapter(4, 'Chapter', '2027-01-18'),
        ],
        { event: asked, on: '' },
      );
      expect(answer.title).toBe('Chapter');
      expect(answer.detail).toContain('January 10');
      // The others are said, so a guess can be put right.
      expect(answer.note).toContain('This is the nearest one');
    },
  );

  it('gives the whole description', async () => {
    const description = `Wear a tie. ${'Doors open at the side. '.repeat(30)}Park on Elm.`;
    const answer = await run([event({ description })], {
      event: 'cabinet',
      on: '',
    });
    expect(answer.note).toContain('Park on Elm.');
  });

  const SUNDAYS = [
    chapter(1, 'Special chapter meeting', '2026-11-18'),
    chapter(2, 'Chapter meeting 12/13', '2026-12-14'),
    chapter(3, 'Chapter meeting 1/10', '2027-01-11'),
    chapter(4, 'Chapter retreat', '2027-01-05'),
  ];

  it.each([
    ['chapter', 'Chapter meeting 1/10'],
    ['chapter meeting', 'Chapter meeting 1/10'],
    ['next chapter', 'Chapter meeting 1/10'],
    ['the last chapter meeting', 'Chapter meeting 12/13'],
    ['next meeting', 'Chapter meeting 1/10'],
    ['next chapter retreat', 'Chapter retreat'],
  ])(
    'takes “%s” for %s, whatever else has it in its name',
    async (event, title) => {
      expect(await run(SUNDAYS, { event, on: '' })).toMatchObject({ title });
    },
  );

  it('keeps an event called exactly that ahead of a nearer one that isn’t', async () => {
    const events = [
      chapter(1, 'Formal', '2026-12-20'),
      chapter(2, 'Formal planning meeting', '2027-01-05'),
      chapter(3, 'Last day of classes', '2027-05-05'),
      chapter(4, 'First day of classes', '2026-08-25'),
    ];
    for (const [asked, title] of [
      ['formal', 'Formal'],
      // Asked for the next one, only what is ahead will do.
      ['next formal', 'Formal planning meeting'],
      // A word that is the event's own says nothing about when.
      ['last day of classes', 'Last day of classes'],
    ]) {
      expect(await run(events, { event: asked, on: '' })).toMatchObject({
        title,
      });
    }
  });

  it('finds nothing without making something up', async () => {
    expect(await run([event()], { event: 'formal', on: '' })).toMatchObject({
      title: 'No event found',
      groups: [],
    });
  });
});

describe('meeting_minutes', () => {
  const content = {
    tldr: '- Formal is at the Westfield\n- Dues are up.',
    summary: '',
    decisions: [
      { text: 'Dues go up by ten dollars.', headline: 'Raise dues' },
      {
        text: 'Hold formal at the Westfield on April 11.',
        headline: 'Formal at the Westfield',
        vote: { for: 41, against: 3, abstain: 2 },
      },
    ],
    action_items: [
      {
        text: 'Send the deposit',
        owner_user_id: 'user-2',
        due_date: '2026-12-31',
      },
      {
        text: 'Read this',
        owner_user_id: 'user-1',
        due_date: null,
        tell: true,
      },
    ],
  };
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'meeting-1',
    status: 'posted',
    event_name: 'Chapter',
    event_start_time: '2026-12-18T00:00:00.000Z',
    meeting_type: 'chapter',
    other_label: null,
    content,
    ...over,
  });
  const run = (
    rows: unknown[],
    args: { meeting?: string; about?: string; on?: string; whole?: boolean },
    sections = ['decisions', 'action_items'],
    read: unknown = content,
    tasks: unknown[] = [],
  ) =>
    new MinutesAppTool(
      {
        listAllPosted: async () => rows,
        get: async () => ({
          content: { ...EMPTY_MEETING_CONTENT, ...(read as object) },
          sections,
        }),
      } as never,
      members as never,
      { actionItemTasks: async () => tasks } as never,
    ).run({ meeting: '', about: '', on: '', whole: false, ...args }, context);

  it('puts what was asked about first, with its vote', async () => {
    const answer = await run([row()], { about: 'formal' });
    expect(answer.title).toBe('Chapter minutes');
    expect(answer.detail).toBe('Thursday, December 17');
    expect(answer.groups[0]).toMatchObject({
      heading: 'Decisions',
      items: [
        { name: 'Formal at the Westfield', detail: '41 to 3, 2 abstained' },
        { name: 'Raise dues' },
      ],
    });
    expect(answer.note).toContain(
      'In short: Formal is at the Westfield. Dues are up.',
    );
  });

  it('lists next steps with owners, and leaves out what only tells someone', async () => {
    const answer = await run([row()], {});
    expect(answer.groups[1].items).toMatchObject([
      { name: 'Send the deposit', person: 'Avery Lin' },
    ]);
  });

  it('takes the owner from the task when the minutes name nobody', async () => {
    const who = { audience: null, audience_name: null, assignee_ids: [] };
    const step = (text: string) => ({ text, due_date: null });
    const answer = await run(
      [row()],
      {},
      ['action_items'],
      {
        ...content,
        decisions: [],
        action_items: [
          { text: 'Read this', tell: true },
          step('Call the caterer'),
          step('Pay dues'),
          step('Clean the house'),
          step('Find a DJ'),
          step('Hold a date night'),
        ],
      },
      [
        {
          index: 1,
          done: true,
          status: 'done',
          group: null,
          who: { ...who, assignee_ids: ['user-2'] },
        },
        {
          index: 2,
          done: false,
          status: 'overdue',
          group: { done: 3, total: 12 },
          who: { ...who, audience: 'everyone' },
        },
        {
          index: 3,
          done: false,
          status: 'todo',
          group: { done: 0, total: 2 },
          who: { ...who, audience: 'role', audience_name: 'House managers' },
        },
        {
          index: 5,
          done: true,
          status: 'done',
          group: null,
          who,
          event: {
            start_date: null,
            start_time: '2027-02-14T01:00:00.000Z',
          },
        },
      ],
    );
    expect(
      answer.groups[0].items.map(({ detail, person }) => [detail, person]),
    ).toEqual([
      ['Avery Lin · Done', 'Avery Lin'],
      ['Everyone · Overdue · 3 of 12 done', null],
      ['Everyone in House managers · 0 of 2 done', null],
      ['Unassigned', null],
      ['Event · Saturday, February 13', null],
    ]);
  });

  const cabinet = row({
    id: 'e0000000-0000-4000-8000-0000000000c1',
    event_name: 'Cabinet',
    meeting_type: 'other',
    event_start_time: '2026-12-15T01:00:00.000Z',
  });

  it('offers both meetings of one day, and reads either by its id', async () => {
    const housing = row({
      id: 'e0000000-0000-4000-8000-0000000000c2',
      event_name: 'Housing',
      meeting_type: 'other',
      other_label: 'Alumni',
      event_start_time: '2026-12-14T23:00:00.000Z',
    });
    const answer = await run([cabinet, housing], { on: '2026-12-14' });
    expect(answer.title).toBe('Which meeting?');
    expect(names(answer)).toEqual(['Cabinet', 'Housing']);
    expect(answer.note).toContain(`meeting:${housing.id}`);
    expect(
      await run([cabinet, housing], { meeting: `meeting:${housing.id}` }),
    ).toMatchObject({ title: 'Housing minutes' });
    // With no day named, the latest answers and the other is mentioned.
    const latest = await run([cabinet, housing], {});
    expect(latest.title).toBe('Cabinet minutes');
    expect(latest.note).toContain('Alumni: Housing');
  });

  it('knows an exec meeting filed as Other by what it was called', async () => {
    const older = row({
      id: 'older',
      event_name: 'Board',
      meeting_type: 'exec',
      event_start_time: '2026-12-01T01:00:00.000Z',
    });
    const answer = await run([row(), cabinet, older], { meeting: 'exec' });
    expect(answer.title).toBe('Cabinet minutes');
    expect(answer.note).toContain('Exec: Board');
    // Newer minutes it did not take for exec are said, so a miss is seen.
    expect(answer.note).toContain(
      'newer, under other names: "Chapter: Chapter"',
    );
    // A meeting's own name is not its kind.
    expect(
      await run([cabinet, older], { meeting: 'board meeting' }),
    ).toMatchObject({ title: 'Board minutes' });
  });

  it('takes a kind of meeting by its label, and by any of its names', async () => {
    const board = row({
      id: 'older',
      event_name: 'Board',
      meeting_type: 'exec',
      event_start_time: '2026-10-31T01:00:00.000Z',
    });
    const labelled = {
      ...cabinet,
      event_name: 'Monday',
      other_label: 'Cabinet',
    };
    for (const meeting of [
      'exec',
      'e-board',
      'exec board',
      'the last exec meeting',
    ]) {
      for (const latest of [cabinet, labelled]) {
        expect(await run([row(), latest, board], { meeting })).toMatchObject({
          title: `${latest.event_name} minutes`,
        });
      }
    }
    expect(
      await run([cabinet, row()], { meeting: 'general body meeting' }),
    ).toMatchObject({ title: 'Chapter minutes' });
    // A meeting called that comes before another of its kind.
    const eboard = { ...board, event_name: 'E-Board' };
    expect(await run([cabinet, eboard], { meeting: 'e-board' })).toMatchObject({
      title: 'E-Board minutes',
    });
    // One committee's own name never stands for the others.
    const social = row({ event_name: 'Social', meeting_type: 'committee' });
    expect(
      await run([social], { meeting: 'recording committee' }),
    ).toMatchObject({ title: 'No minutes found' });
  });

  it('takes the meeting called that before a newer one it only sounds like', async () => {
    const at = (event_name: string, day: string, meeting_type = 'committee') =>
      row({
        id: event_name,
        event_name,
        meeting_type,
        event_start_time: `${day}T01:00:00.000Z`,
      });
    const rows = [
      at('Social committee', '2026-12-02'),
      at('Social media', '2026-12-09'),
      at('House meeting', '2026-12-02', 'other'),
      at('Greenhouse project', '2026-12-09', 'other'),
    ];
    for (const meeting of ['Social committee', 'House meeting']) {
      expect(await run(rows, { meeting })).toMatchObject({
        title: `${meeting} minutes`,
      });
    }
  });

  it('calls newer minutes otherwise named only when they are', async () => {
    const older = row({
      id: 'e0000000-0000-4000-8000-0000000000c3',
      event_start_time: '2026-12-04T00:00:00.000Z',
    });
    const newer = row({ content: { ...content, decisions: [], tldr: '' } });
    for (const args of [
      { meeting: `meeting:${older.id}` },
      { meeting: 'chapter', on: '2026-12-03' },
      { meeting: 'chapter', about: 'westfield' },
    ] as Record<string, string>[]) {
      const answer = await run([newer, older], args);
      expect(answer.detail).toBe('Thursday, December 3');
      expect(answer.note).not.toContain('under other names');
    }
  });

  it('gives every line of the TL;DR', async () => {
    const lines = ['a', 'b', 'c', 'd', 'e', `f ${'and more '.repeat(60)}end`];
    const answer = await run([row()], {}, ['tldr'], {
      ...content,
      tldr: lines.map((line) => `- ${line}`).join('\n'),
    });
    expect(answer.note).toContain(`In short: ${lines.join('. ')}.`);
  });

  it('says which sections it left out, also one turned off since', async () => {
    const answer = await run(
      [row()],
      {},
      ['tldr', 'attendees', 'decisions', 'tabled', 'summary'],
      { ...content, announcements: 'Bring cans.', tabled: [{ text: 'DJ' }] },
    );
    expect(answer.note).toContain('in the minutes: Tabled, Announcements');
    expect(answer.note).not.toContain('Summary');
  });

  it('says who it is for when some have left, and all of a long one', async () => {
    const text = `Call ${'the caterer and '.repeat(30)}the hall`;
    const answer = await run([row()], {}, ['action_items'], {
      ...content,
      decisions: [],
      action_items: [
        {
          text,
          assignee_ids: ['gone', 'user-2', 'left', 'user-1'],
          due_date: null,
        },
        { text: 'Pay', owner_user_id: 'gone', due_date: null },
      ],
    });
    const [several, one] = answer.groups[0].items;
    expect(several).toMatchObject({
      person: 'Avery Lin',
      detail: 'A former member, Avery Lin and 2 others',
      full: `${text} For: A former member, Avery Lin, A former member, Dana Reyes.`,
    });
    expect(one).toMatchObject({ person: null, detail: 'A former member' });
  });

  it('still answers from a section turned off since', async () => {
    const answer = await run([row()], {}, ['summary']);
    expect(answer.groups.map((group) => group.heading)).toEqual([
      'Decisions',
      'Next steps',
    ]);
  });

  it('gives all of the minutes when asked for them whole', async () => {
    const summary = `It ${'went on and '.repeat(120)}ended.`;
    const read = {
      ...content,
      summary,
      decisions: Array.from({ length: 61 }, (_, n) => ({
        text: `Motion ${n}`,
        vote: null,
      })),
      discussion_log: 'Budget\n- Shirts wait.\nTreasurer: collected $1,200',
    };
    const short = await run([row()], {}, [], read);
    expect(short.more).toBe(1);
    expect(short.note).toContain('in the minutes: Summary, Notes.');
    expect(short.note).toContain(
      'Ask again for meeting:meeting-1 with whole set to true',
    );
    const whole = await run([row()], { whole: true }, [], read);
    expect(whole.more).toBe(0);
    expect(whole.note).not.toContain('whole');
    expect(
      whole.groups.map(({ heading, items }) => [heading, items.length]),
    ).toEqual([
      ['Decisions', 61],
      ['Next steps', 1],
      ['Summary', 1],
      ['Notes: Budget', 2],
    ]);
    expect(whole.groups[2].items[0].full).toBe(summary);
    expect(names(whole).slice(-2)).toEqual([
      'Shirts wait.',
      'Treasurer: collected $1,200',
    ]);
  });
});

describe('search_minutes', () => {
  const minutes = (
    id: string,
    day: string,
    content: Record<string, unknown>,
    over: Record<string, unknown> = {},
  ) => ({
    id,
    status: 'posted',
    event_name: 'Chapter',
    event_start_time: `${day}T17:00:00.000Z`,
    meeting_type: 'chapter',
    other_label: null,
    content: { ...EMPTY_MEETING_CONTENT, ...content },
    ...over,
  });
  const run = (rows: unknown[], args: Record<string, string>) =>
    new SearchMinutesAppTool({ listAllPosted: async () => rows } as never).run(
      { words: '', from: '', to: '', ...args },
      context,
    );
  const rows = [
    minutes('m1', '2026-10-04', {
      summary: 'Talked about spring.\n- The formal venue is booked.\n- Dues.',
    }),
    minutes('m2', '2026-11-08', {
      decisions: [{ text: 'Formal is on April 11.', vote: null }],
      tabled: [
        {
          text: 'A second venue',
          first_meeting_id: null,
          first_start_time: null,
          times: 1,
        },
      ],
      dates: [{ date: '2026-11-20', text: 'Formal deposit is due' }],
    }),
    minutes('m3', '2026-12-06', { tldr: '- Formal venue deposit paid.' }),
    minutes('m4', '2026-12-13', {
      action_items: [
        { text: 'Formal venue news', tell: { message: 'Hi' }, due_date: null },
      ],
    }),
  ].reverse();

  it('gives each meeting that has the words, newest first, with its lines', async () => {
    const answer = await run(rows, { words: 'formal venue' });
    expect(answer.title).toBe('3 meetings');
    expect(
      answer.groups.map(({ heading, items }) => [
        heading,
        items.map(({ name, detail }) => `${detail}: ${name}`),
      ]),
    ).toEqual([
      ['Chapter, Sunday, December 6', ['TL;DR: Formal venue deposit paid.']],
      // No one line has both words, so each that has one shows.
      [
        'Chapter, Sunday, November 8',
        [
          'Coming up: Formal deposit is due (Friday, November 20)',
          'Decisions: Formal is on April 11.',
          'Tabled: A second venue',
        ],
      ],
      ['Chapter, Sunday, October 4', ['Summary: The formal venue is booked.']],
    ]);
    // Not another member's message.
    expect(answer.note).toContain('Looked through 4 posted sets');
    expect(answer.note).toContain('meeting:m2 on 2026-11-08');
  });

  it('keeps to the days, and says when nothing fits', async () => {
    expect(
      (
        await run(rows, {
          words: 'formal',
          from: '2026-11-01',
          to: '2026-11-30',
        })
      ).title,
    ).toBe('1 meeting');
    expect(await run(rows, { words: 'regatta' })).toMatchObject({
      title: 'Nothing in the minutes',
      groups: [],
    });
  });

  it('finds a decision by its bold line, and keeps a day that isn’t one', async () => {
    const answer = await run(
      [
        minutes('d', '2026-12-06', {
          decisions: [
            {
              headline: 'Formal venue booked',
              text: 'Approved the $4,000 deposit.',
              vote: null,
            },
          ],
          dates: [{ date: '2027-02-30', text: 'Formal venue walk' }],
        }),
      ],
      { words: 'formal venue' },
    );
    expect(names(answer)).toEqual([
      'Formal venue walk (2027-02-30)',
      'Formal venue booked: Approved the $4,000 deposit.',
    ]);
    expect(answer.note).toContain('whole set to true');
  });

  it('finds the notes under a topic by its name', async () => {
    const notes = minutes('n', '2026-12-06', {
      discussion_log:
        'Budget\n- Dues cover the bus.\n- Shirts wait.\nFormal\n- The bus is booked.',
    });
    const lines = async (words: string) =>
      (await run([notes], { words })).groups.flatMap(({ items }) =>
        items.map(({ name, detail }) => `${detail}: ${name}`),
      );
    expect(await lines('budget')).toEqual([
      'Notes: Budget: Dues cover the bus.',
      'Notes: Budget: Shirts wait.',
    ]);
    expect(await lines('formal bus')).toEqual([
      'Notes: Formal: The bus is booked.',
    ]);
    // A line that leads with what it is about has no topic of its own.
    const old = minutes('o', '2026-12-06', {
      discussion_log: 'Rusty Pipes afterparty: approved for December 5',
    });
    expect(names(await run([old], { words: 'rusty pipes' }))).toEqual([
      'Rusty Pipes afterparty: approved for December 5',
    ]);
  });

  it('says how many more there are', async () => {
    const many = Array.from({ length: 17 }, (_, n) =>
      minutes(`x${n}`, `2026-11-${String(n + 1).padStart(2, '0')}`, {
        summary: Array(6).fill('Formal').join('\n'),
      }),
    ).reverse();
    const answer = await run(many, { words: 'formal' });
    expect([answer.title, answer.groups.length, answer.more]).toEqual([
      '17 meetings',
      15,
      30,
    ]);
    expect(answer.note).toContain('2 older ones fit too');
    expect(answer.note).toContain('up to 2026-11-02');
  });
});

describe('role_holders', () => {
  const tool = new RoleHoldersAppTool(
    members as never,
    {
      findByChapter: async () => [
        { id: 'role-treasurer', name: 'Treasurer', is_system: false },
      ],
    } as never,
  );

  it('names who holds it, and never how to reach them', async () => {
    const answer = await tool.run({ role: 'treasurer' }, context);
    expect(answer).toMatchObject({ title: 'Treasurer' });
    expect(names(answer)).toEqual(['Dana Reyes']);
    const whole = JSON.stringify(answer) + answerText(answer, context);
    for (const detail of CONTACT_DETAILS) expect(whole).not.toContain(detail);
  });

  it('answers a role the chapter lacks with the ones it has', async () => {
    const answer = await tool.run({ role: 'archivist' }, context);
    expect(answer.title).toBe('No role by that name');
    expect(answer.note).toContain('Treasurer');
  });
});

describe('an answer in words', () => {
  it('opens on the day it is for the member', () => {
    const text = answerText(
      {
        title: '1 past due',
        detail: 'Northfield',
        groups: [
          {
            heading: null,
            items: [
              {
                kind: 'task',
                name: 'Order the banner',
                detail: 'Dana Reyes',
                date: '2026-12-22',
                person: 'Dana Reyes',
                days_late: 6,
                full: null,
              },
            ],
          },
        ],
        more: 2,
        note: null,
        open: { label: 'Open tasks', url: 'https://app.example/tasks' },
      },
      context,
    );
    expect(text).toContain('Monday, December 28, 2026');
    expect(text).toContain('- "Order the banner": ');
    expect(text).toContain('Dana Reyes, 6 days late');
    expect(text).toContain('And 2 more in Frapp.');
    expect(text).toContain('Open tasks: https://app.example/tasks');
  });

  it('counts what it leaves out', () => {
    expect(capped(Array.from({ length: 70 }, (_, i) => i)).more).toBe(10);
  });
});
