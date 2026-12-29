import { chapterFixture, memberFixture } from '#test/helpers/entity-fixtures';
import { CONTACT_DETAILS, profile } from '#test/helpers/agent-tool.fixture';
import { answerText, appAnswerSchema, capped } from './app-answer';
import type { AppToolContext } from './app-tool';
import { EventAppTool } from './tools/event.tool';
import { MinutesAppTool } from './tools/minutes.tool';
import { PastDueAppTool } from './tools/past-due.tool';
import { RoleHoldersAppTool } from './tools/role-holders.tool';
import { YourWeekAppTool } from './tools/your-week.tool';

const context: AppToolContext = {
  chapterId: 'chapter-1',
  userId: 'user-1',
  chapter: chapterFixture({ id: 'chapter-1', name: 'Northfield' }),
  member: memberFixture({ user_id: 'user-1', role_ids: [] }),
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

describe('past_due_tasks', () => {
  const run = (tasks: unknown[]) =>
    new PastDueAppTool(
      { list: async () => tasks } as never,
      members as never,
    ).run({}, context);

  it('lists the late ones, longest first, with whose they are', async () => {
    const answer = await run([
      task(),
      task({ id: 'b', title: 'B', due_date: '2026-12-28', status: 'OVERDUE' }),
      task({
        id: 'a',
        title: 'A',
        due_date: '2026-12-20',
        status: 'OVERDUE',
        assignee_id: 'gone',
      }),
    ]);
    expect(answer.title).toBe('2 past due');
    expect(answer.groups[0].items).toMatchObject([
      { name: 'A', detail: 'A former member', person: null, days_late: 8 },
      { name: 'B', detail: 'Dana Reyes', person: 'Dana Reyes', days_late: 0 },
    ]);
  });

  it('says so when nothing is', async () => {
    expect(await run([task()])).toMatchObject({
      title: 'Nothing past due',
      groups: [],
    });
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
        assignee_id: 'user-2',
        due_date: '2026-12-31',
      },
      { text: 'Read this', assignee_id: 'user-1', due_date: null, tell: true },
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
    args: Record<string, string>,
    sections = ['decisions', 'action_items'],
    read: unknown = content,
  ) =>
    new MinutesAppTool(
      {
        list: async () => rows,
        get: async () => ({ content: read, sections }),
      } as never,
      members as never,
    ).run({ meeting: '', about: '', on: '', ...args }, context);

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
      { name: 'Send the deposit' },
    ]);
  });

  it('says who it is for when some have left, and all of a long one', async () => {
    const text = `Call ${'the caterer and '.repeat(30)}the hall`;
    const answer = await run([row()], {}, ['action_items'], {
      ...content,
      action_items: [
        { text, assignee_ids: ['gone', 'user-2'], due_date: null },
        { text: 'Pay', owner_user_id: 'gone', due_date: null },
      ],
    });
    const [several, one] = answer.groups[0].items;
    expect(several).toMatchObject({
      person: 'Avery Lin',
      detail: 'Avery Lin and 1 more',
      full: `${text} For: Avery Lin, A former member.`,
    });
    expect(one).toMatchObject({ person: null, detail: 'A former member' });
  });

  it('leaves out a section the minutes don’t have', async () => {
    const answer = await run([row()], {}, ['decisions']);
    expect(answer.groups.map((group) => group.heading)).toEqual(['Decisions']);
  });

  it('never answers from a draft', async () => {
    expect(await run([row({ status: 'draft' })], {})).toMatchObject({
      title: 'No posted minutes yet',
      groups: [],
    });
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
