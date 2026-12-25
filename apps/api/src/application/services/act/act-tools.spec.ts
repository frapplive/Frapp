import { z } from 'zod';
import {
  attendanceToWire,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  eventAttendanceFor,
  NO_BASE_ROLE_ENTRY,
  type EventAttendanceDraft,
} from '@repo/validation';
import { RoleInclusions } from '#domain/utils/role-inclusions';
import { ALL_OFF, inclusionRole } from '#test/helpers/inclusions.fixture';
import { audienceOfEveryone } from '../event-input';
import type { RbacService } from '../rbac.service';
import type { Event } from '#domain/entities/event.entity';
import type { AttendanceService } from '../attendance.service';
import type { EventService } from '../event.service';
import type { EventTypeService } from '../event-type.service';
import { TaskSuggestionKind } from '../ai-suggestion-task-kind';
import { NewEventSuggestionKind } from '../ai-suggestion-new-event-kind';
import type { TaskAudienceService } from '../task-audience.service';
import type { AgentToolContext } from '../ask/agent/agent-tool';
import { actProposeTools } from './act-agent-tools';
import {
  rosterOf,
  type ActAudienceResolver,
  type AudienceMember,
  type AudienceOptions,
} from './act-audience';
import type { MemberProfile } from '../member.service';
import type { ActInvite, ActPlan, ActTaskPlan } from './act-prompt';
import type { ActPeopleResolver } from './act-people';
import type { ActOutcome } from './act-tool';
import type { ActService } from './act.service';
import {
  CHAPTER,
  JACOB,
  JORDAN,
  NOW,
  OFFICER,
  ZONE,
  audienceOver,
  plan,
  profile,
  toolContext,
} from './act-test-kit';
import {
  CreateEventActTool,
  CreateTaskActTool,
  GivePointsActTool,
  inviteesLine,
  proposedTaskRepeatRule,
} from './act-tools';
import { NotFoundError } from '#domain/errors/domain-error';

/** A people resolver for an event card that names nobody one by one. */
const NO_PEOPLE = {
  resolve: jest.fn().mockResolvedValue({ userIds: [], notes: [] }),
};

const CHAPTER_MEETING = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const STUDY_NIGHT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const LAST_WEEK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';

function event(id: string, name: string, start: string): Event {
  return { id, chapter_id: CHAPTER, name, start_time: start } as Event;
}

/** Tonight (Eastern) has two events; last week had one. */
const EVENTS = [
  event(CHAPTER_MEETING, 'Chapter Meeting', '2026-11-12T22:00:00.000Z'),
  event(STUDY_NIGHT, 'Study Night', '2026-11-12T20:00:00.000Z'),
  event(LAST_WEEK, 'Chapter Meeting', '2026-11-05T22:00:00.000Z'),
];

function attended(...rows: [string, string][]) {
  return rows.map(([user_id, status]) => ({ user_id, status }));
}

function buildPoints(options: { events?: Event[] } = {}) {
  const people = { resolve: jest.fn() };
  const events = {
    findByChapter: jest.fn().mockResolvedValue(options.events ?? EVENTS),
    findById: jest.fn(),
  };
  const attendance = { getAttendance: jest.fn().mockResolvedValue([]) };
  const tool = new GivePointsActTool(
    people as unknown as ActPeopleResolver,
    events as unknown as EventService,
    attendance as unknown as AttendanceService,
  );
  return { tool, people, events, attendance };
}

const OFFICER_HOLDS = ['points:adjust', 'events:update'];

describe('GivePointsActTool', () => {
  it('proposes points for the members named', async () => {
    const { tool, people } = buildPoints();
    people.resolve.mockResolvedValue({ userIds: [JORDAN, JACOB], notes: [] });
    const draft = await tool.draft(
      plan({
        amount: 5,
        title: 'Set up for formal',
        people: ['Jordan', 'Jake'],
      }),
      toolContext(OFFICER_HOLDS),
    );
    expect(draft).toEqual({
      status: 'draft',
      payload: {
        amount: 5,
        reason: 'Set up for formal',
        target_user_ids: [JORDAN, JACOB],
        event_id: null,
        event_name: null,
        event_start_time: null,
      },
      notes: [],
    });
    expect(people.resolve).toHaveBeenCalledWith(
      ['Jordan', 'Jake'],
      expect.objectContaining({ chapterId: CHAPTER, userId: OFFICER }),
      { roles: true, match: true },
    );
  });

  it.each([
    [null, 'amount'],
    [0, 'amount'],
    [2.5, 'amount'],
    [100000000, 'amount'],
  ])('asks for the amount when it is %s', async (amount, missing) => {
    const { tool } = buildPoints();
    expect(
      await tool.draft(
        plan({ amount, title: 'x', people: ['Jordan'] }),
        toolContext(OFFICER_HOLDS),
      ),
    ).toEqual({ status: 'unclear', missing });
  });

  it('asks who, and what for, rather than guessing', async () => {
    const { tool, people } = buildPoints();
    expect(
      await tool.draft(
        plan({ amount: 5, title: 'x' }),
        toolContext(OFFICER_HOLDS),
      ),
    ).toEqual({ status: 'unclear', missing: 'people' });
    expect(
      await tool.draft(
        plan({ amount: 5, people: ['Jordan'] }),
        toolContext(OFFICER_HOLDS),
      ),
    ).toEqual({ status: 'unclear', missing: 'reason' });
    expect(people.resolve).not.toHaveBeenCalled();
  });

  it('leaves the officer out of their own points change and says so', async () => {
    const { tool, people } = buildPoints();
    people.resolve.mockResolvedValue({ userIds: [OFFICER, JORDAN], notes: [] });
    const draft = await tool.draft(
      plan({ amount: 5, title: 'Cleanup', people: ['me', 'Jordan'] }),
      toolContext(OFFICER_HOLDS),
    );
    expect(draft).toMatchObject({
      status: 'draft',
      payload: { target_user_ids: [JORDAN] },
      notes: [{ type: 'self_left_out' }],
    });
  });

  it('keeps a card open when a name could not be placed', async () => {
    const { tool, people } = buildPoints();
    people.resolve.mockResolvedValue({
      userIds: [],
      notes: [{ type: 'unmatched_name', name: 'Jake' }],
    });
    const draft = await tool.draft(
      plan({ amount: 5, title: 'Cleanup', people: ['Jake'] }),
      toolContext(OFFICER_HOLDS),
    );
    expect(draft).toMatchObject({
      status: 'draft',
      payload: { target_user_ids: [] },
    });
  });

  describe('on a tool-loop card (lookupOnly, #6625)', () => {
    it('places names by the lookup alone, never by the model match', async () => {
      const { tool, people } = buildPoints();
      people.resolve.mockResolvedValue({ userIds: [JORDAN], notes: [] });
      const draft = await tool.draft(
        plan({ amount: 5, title: 'Cleanup', people: ['Jordan'] }),
        toolContext(OFFICER_HOLDS, { lookupOnly: true }),
      );
      expect(people.resolve).toHaveBeenCalledWith(
        ['Jordan'],
        expect.anything(),
        expect.objectContaining({ match: false }),
      );
      expect(draft).toMatchObject({
        status: 'draft',
        payload: { target_user_ids: [JORDAN] },
      });
    });

    it('leaves a name the lookup cannot place off the card, with its note', async () => {
      const { tool, people } = buildPoints();
      people.resolve.mockResolvedValue({
        userIds: [JORDAN],
        notes: [{ type: 'unmatched_name', name: 'Jake' }],
      });
      const draft = await tool.draft(
        plan({ amount: 5, title: 'Cleanup', people: ['Jordan', 'Jake'] }),
        toolContext(OFFICER_HOLDS, { lookupOnly: true }),
      );
      expect(draft).toMatchObject({
        status: 'draft',
        payload: { target_user_ids: [JORDAN] },
        notes: [{ type: 'unmatched_name', name: 'Jake' }],
      });
    });

    it('still asks the model on a typed request', async () => {
      const { tool, people } = buildPoints();
      people.resolve.mockResolvedValue({ userIds: [], notes: [] });
      await tool.draft(
        plan({ amount: 5, title: 'Cleanup', people: ['Jake'] }),
        toolContext(OFFICER_HOLDS),
      );
      expect(people.resolve).toHaveBeenCalledWith(
        ['Jake'],
        expect.anything(),
        expect.objectContaining({ match: true }),
      );
    });
  });

  describe('everyone who came', () => {
    const everyone = (overrides = {}) =>
      plan({
        amount: 5,
        everyone_who_attended: true,
        date: '2026-11-12',
        ...overrides,
      });

    it('is refused to a member who cannot read attendance', async () => {
      const { tool, events, attendance } = buildPoints();
      expect(
        await tool.draft(everyone(), toolContext(['points:adjust'])),
      ).toEqual({ status: 'unclear', missing: 'attendance_access' });
      // And with the events module off, whatever they hold.
      expect(
        await tool.draft(
          everyone(),
          toolContext(OFFICER_HOLDS, { enabledModules: { events: false } }),
        ),
      ).toEqual({ status: 'unclear', missing: 'attendance_access' });
      expect(events.findByChapter).not.toHaveBeenCalled();
      expect(attendance.getAttendance).not.toHaveBeenCalled();
    });

    it('counts present and late, not excused or absent, and names the size', async () => {
      const { tool, attendance, events } = buildPoints();
      attendance.getAttendance.mockResolvedValue(
        attended(
          [JORDAN, 'PRESENT'],
          [JACOB, 'LATE'],
          ['88888888-8888-4888-8888-888888888881', 'EXCUSED'],
          ['88888888-8888-4888-8888-888888888882', 'ABSENT'],
          [OFFICER, 'PRESENT'],
        ),
      );
      const draft = await tool.draft(
        everyone({ event_name: 'chapter' }),
        toolContext(OFFICER_HOLDS),
      );
      expect(draft).toEqual({
        status: 'draft',
        payload: {
          amount: 5,
          reason: 'Attended Chapter Meeting',
          target_user_ids: [JORDAN, JACOB],
          event_id: CHAPTER_MEETING,
          // The card says whose attendance this is.
          event_name: 'Chapter Meeting',
          event_start_time: '2026-11-12T22:00:00.000Z',
        },
        notes: [{ type: 'self_left_out' }],
      });
      // Events are read as the member, in the member's chapter.
      expect(events.findByChapter).toHaveBeenCalledWith(
        CHAPTER,
        OFFICER,
        expect.any(Object),
      );
      expect(attendance.getAttendance).toHaveBeenCalledWith(
        CHAPTER_MEETING,
        CHAPTER,
      );
    });

    it('asks which event when the day had two and none was named', async () => {
      const { tool, attendance } = buildPoints();
      const draft = await tool.draft(everyone(), toolContext(OFFICER_HOLDS));
      expect(draft).toEqual({
        status: 'needs_event',
        amount: 5,
        reason: '',
        events: [
          {
            id: CHAPTER_MEETING,
            name: 'Chapter Meeting',
            start_time: '2026-11-12T22:00:00.000Z',
          },
          {
            id: STUDY_NIGHT,
            name: 'Study Night',
            start_time: '2026-11-12T20:00:00.000Z',
          },
        ],
      });
      expect(attendance.getAttendance).not.toHaveBeenCalled();
    });

    it('takes the one event of the day when none was named', async () => {
      const { tool, attendance } = buildPoints({ events: [EVENTS[1]] });
      attendance.getAttendance.mockResolvedValue(attended([JORDAN, 'PRESENT']));
      const draft = await tool.draft(everyone(), toolContext(OFFICER_HOLDS));
      expect(draft).toMatchObject({
        status: 'draft',
        payload: { event_id: STUDY_NIGHT, event_name: 'Study Night' },
      });
    });

    it('never swaps a named event for whatever else was on that day', async () => {
      const { tool, attendance } = buildPoints({ events: [EVENTS[1]] });
      const draft = await tool.draft(
        everyone({ event_name: 'formal' }),
        toolContext(OFFICER_HOLDS),
      );
      // The officer picks; nothing is read until they do.
      expect(draft).toMatchObject({
        status: 'needs_event',
        events: [{ id: STUDY_NIGHT }],
      });
      expect(attendance.getAttendance).not.toHaveBeenCalled();
    });

    it('never picks an event that has not started', async () => {
      const later = event(
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
        'Chapter Meeting',
        new Date(NOW.getTime() + 60 * 60 * 1000).toISOString(),
      );
      const { tool } = buildPoints({ events: [later] });
      expect(
        await tool.draft(everyone(), toolContext(OFFICER_HOLDS)),
      ).toMatchObject({ status: 'needs_event', events: [] });
    });

    it('says so when nobody is marked as having come', async () => {
      const { tool, attendance } = buildPoints({ events: [EVENTS[0]] });
      attendance.getAttendance.mockResolvedValue(attended([JORDAN, 'ABSENT']));
      expect(await tool.draft(everyone(), toolContext(OFFICER_HOLDS))).toEqual({
        status: 'unclear',
        missing: 'nobody_attended',
      });
    });
  });

  describe('the event the officer picked', () => {
    it('reads the event as the member, in the member chapter', async () => {
      const { tool, events, attendance } = buildPoints();
      events.findById.mockResolvedValue(EVENTS[0]);
      attendance.getAttendance.mockResolvedValue(attended([JORDAN, 'PRESENT']));
      const draft = await tool.draftFromEvent(
        { eventId: CHAPTER_MEETING, amount: 5, reason: null },
        toolContext(OFFICER_HOLDS),
      );
      expect(events.findById).toHaveBeenCalledWith(
        CHAPTER_MEETING,
        CHAPTER,
        OFFICER,
      );
      expect(draft).toMatchObject({
        status: 'draft',
        payload: { target_user_ids: [JORDAN], event_id: CHAPTER_MEETING },
      });
    });

    it("cannot reach another chapter's event", async () => {
      const { tool, events, attendance } = buildPoints();
      // What `EventService.findById` does for an id outside this chapter.
      events.findById.mockRejectedValue(new NotFoundError());
      await expect(
        tool.draftFromEvent(
          { eventId: LAST_WEEK, amount: 5, reason: null },
          toolContext(OFFICER_HOLDS),
        ),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(attendance.getAttendance).not.toHaveBeenCalled();
    });

    it('is refused without attendance access, before any read', async () => {
      const { tool, events } = buildPoints();
      expect(
        await tool.draftFromEvent(
          { eventId: CHAPTER_MEETING, amount: 5, reason: null },
          toolContext(['points:adjust']),
        ),
      ).toEqual({ status: 'unclear', missing: 'attendance_access' });
      expect(events.findById).not.toHaveBeenCalled();
    });
  });
});

describe('CreateTaskActTool', () => {
  const ROLE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  const TIER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  const GROUP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
  const NOBODY = {
    assignee_ids: null,
    audience: null,
    audience_role_id: null,
    audience_group_id: null,
    audience_tier_id: null,
  };
  function build(
    resolved: { userIds: string[]; notes: unknown[] },
    sets: {
      entries?: { kind: 'role' | 'tier' | 'group'; id: string; name: string }[];
      notes?: unknown[];
      mine?: string[];
    } = {},
  ) {
    const people = { resolve: jest.fn().mockResolvedValue(resolved) };
    const audience = {
      resolve: jest.fn().mockResolvedValue({
        entries: sets.entries ?? [],
        notes: sets.notes ?? [],
      }),
    };
    const taskAudience = {
      followEntriesOf: jest.fn().mockResolvedValue(sets.mine ?? []),
    };
    return {
      tool: new CreateTaskActTool(
        people as unknown as ActPeopleResolver,
        audience as unknown as ActAudienceResolver,
        taskAudience as unknown as TaskAudienceService,
      ),
      people,
      audience,
      taskAudience,
    };
  }
  const extras = (task: Partial<ActTaskPlan>): ActTaskPlan => ({
    for_set: null,
    who_does: null,
    points: null,
    proof: null,
    steps: [],
    from: null,
    ...task,
  });

  describe('on a tool-loop card (lookupOnly, #6625)', () => {
    it('assigns only a member the lookup placed, never by the model match', async () => {
      const { tool, people } = build({ userIds: [JORDAN], notes: [] });
      const draft = await tool.draft(
        plan({ title: 'Book the bus', people: ['Jordan'] }),
        toolContext(['tasks:manage'], { lookupOnly: true }),
      );
      expect(people.resolve).toHaveBeenCalledWith(
        ['Jordan'],
        expect.anything(),
        expect.objectContaining({ match: false }),
      );
      expect(draft).toMatchObject({
        status: 'draft',
        payload: { assignee_id: JORDAN },
      });
    });
  });

  it('proposes a task for the one member named, due on the day said', async () => {
    const { tool, people } = build({ userIds: [JORDAN], notes: [] });
    const draft = await tool.draft(
      plan({ title: 'Book the bus', people: ['Jordan'], date: '2026-11-13' }),
      toolContext(['tasks:manage']),
    );
    expect(draft).toEqual({
      status: 'draft',
      payload: {
        title: 'Book the bus',
        description: null,
        assignee_id: JORDAN,
        ...NOBODY,
        due_date: '2026-11-13',
        due_at: null,
        subtasks: [],
      },
      notes: [],
    });
    expect(people.resolve).toHaveBeenCalledWith(['Jordan'], expect.anything(), {
      roles: false,
      match: true,
    });
  });

  describe('a repeat (#6666)', () => {
    it('repeats weekly on the first copy’s weekday, with no end unless one was given', async () => {
      const { tool } = build({ userIds: [JORDAN], notes: [] });
      const draft = await tool.draft(
        plan({
          title: 'Clean the laundry room',
          people: ['Jordan'],
          date: '2026-12-09',
          repeats: 'weekly',
          task: extras({}),
        }),
        toolContext(['tasks:manage']),
      );
      expect(draft).toMatchObject({
        status: 'draft',
        payload: {
          assignee_id: JORDAN,
          due_date: '2026-12-09',
          recurrence_rule:
            'FREQ=WEEKLY;INTERVAL=1;BYDAY=WE;TZID=America/New_York',
        },
      });
    });

    it('ends on the day given, and is from nobody', async () => {
      const { tool, audience } = build(
        { userIds: [JORDAN], notes: [] },
        { entries: [{ kind: 'tier', id: TIER, name: 'Exec' }], mine: [] },
      );
      const draft = await tool.draft(
        plan({
          title: 'Clean the laundry room',
          people: ['Jordan'],
          date: '2026-12-09',
          repeats: 'every_other_week',
          task: extras({ from: 'Exec', repeat_until: '2027-01-20' }),
        }),
        toolContext(['tasks:manage']),
      );
      expect(draft).toMatchObject({
        payload: {
          recurrence_rule:
            'FREQ=WEEKLY;INTERVAL=2;BYDAY=WE;UNTIL=20270120;TZID=America/New_York',
        },
      });
      expect(draft).not.toMatchObject({
        payload: { followed_by: expect.anything() as unknown },
      });
      expect(audience.resolve).not.toHaveBeenCalled();
    });

    it('drops a repeat with no day, for several people, or whose end leaves no second copy', async () => {
      const dated = { userIds: [JORDAN], notes: [] };
      const undated = await build(dated).tool.draft(
        plan({
          title: 'Sweep',
          people: ['Jordan'],
          repeats: 'weekly',
          task: extras({}),
        }),
        toolContext(['tasks:manage']),
      );
      const several = await build({
        userIds: [JORDAN, JACOB],
        notes: [],
      }).tool.draft(
        plan({
          title: 'Sweep',
          people: ['Jordan', 'Jacob'],
          date: '2026-12-09',
          repeats: 'weekly',
          task: extras({}),
        }),
        toolContext(['tasks:manage']),
      );
      const ended = await build(dated).tool.draft(
        plan({
          title: 'Sweep',
          people: ['Jordan'],
          date: '2026-12-09',
          repeats: 'weekly',
          task: extras({ repeat_until: '2026-12-10' }),
        }),
        toolContext(['tasks:manage']),
      );
      for (const draft of [undated, several, ended]) {
        expect(draft.status).toBe('draft');
        expect(
          (draft as { payload: Record<string, unknown> }).payload,
        ).not.toHaveProperty('recurrence_rule');
      }
    });

    it('ignores the one-shot planner’s repeats, an event’s, on a task', async () => {
      const draft = await build({ userIds: [JORDAN], notes: [] }).tool.draft(
        plan({
          title: 'Send the newsletter',
          people: ['Jordan'],
          date: '2026-12-11',
          repeats: 'weekly',
        }),
        toolContext(['tasks:manage']),
      );
      expect(
        (draft as { payload: Record<string, unknown> }).payload,
      ).not.toHaveProperty('recurrence_rule');
    });

    it('repeats monthly on the day of the month', () => {
      expect(
        proposedTaskRepeatRule(
          'monthly',
          '2026-12-09',
          null,
          'America/Chicago',
        ),
      ).toBe('FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=9;TZID=America/Chicago');
    });
  });

  it("reads a due time in the member's zone", async () => {
    const { tool } = build({ userIds: [JORDAN], notes: [] });
    const draft = await tool.draft(
      plan({
        title: 'Book the bus',
        people: ['Jordan'],
        date: '2026-11-13',
        start_time: '17:00',
      }),
      toolContext(['tasks:manage']),
    );
    expect(draft).toMatchObject({
      payload: { due_at: '2026-11-13T22:00:00.000Z' },
    });
  });

  it('gives each of several people their own copy', async () => {
    const { tool } = build({ userIds: [JORDAN, JACOB], notes: [] });
    expect(
      await tool.draft(
        plan({ title: 'Book the bus', people: ['Jordan', 'Jacob'] }),
        toolContext(['tasks:manage']),
      ),
    ).toMatchObject({
      status: 'draft',
      payload: {
        assignee_id: null,
        assignee_ids: [JORDAN, JACOB],
        audience: null,
      },
    });
  });

  it('offers it to several people for one of them to claim', async () => {
    const { tool } = build({ userIds: [JORDAN, JACOB], notes: [] });
    expect(
      await tool.draft(
        plan({
          title: 'Book the bus',
          people: ['Jordan', 'Jacob'],
          date: '2026-11-14',
          task: extras({ who_does: 'one' }),
        }),
        toolContext(['tasks:manage']),
      ),
    ).toMatchObject({
      payload: { assignee_ids: [JORDAN, JACOB], audience: 'someone' },
    });
  });

  it.each([
    ['role', ROLE, { audience_role_id: ROLE, audience_group_id: null }],
    ['group', GROUP, { audience_role_id: null, audience_group_id: GROUP }],
    ['tier', TIER, { audience_role_id: null, audience_tier_id: TIER }],
  ] as const)('is for everyone in a %s named', async (kind, id, fields) => {
    const { tool, people, audience } = build(
      { userIds: [], notes: [] },
      { entries: [{ kind, id, name: 'Recruitment' }] },
    );
    const draft = await tool.draft(
      plan({
        title: 'Table at the fair',
        task: extras({ for_set: 'the recruitment committee' }),
      }),
      toolContext(['tasks:manage']),
    );
    expect(draft).toMatchObject({
      payload: { assignee_id: null, audience: 'everyone', ...fields },
    });
    expect(audience.resolve).toHaveBeenCalledWith(
      ['the recruitment committee'],
      expect.any(String),
      ['role', 'tier', 'group'],
    );
    expect(people.resolve).not.toHaveBeenCalled();
  });

  it('puts it up for grabs in a set when one of them does it', async () => {
    const { tool } = build(
      { userIds: [], notes: [] },
      { entries: [{ kind: 'tier', id: TIER, name: 'Exec' }] },
    );
    expect(
      await tool.draft(
        plan({
          title: 'x',
          date: '2026-11-14',
          task: extras({ for_set: 'exec', who_does: 'one' }),
        }),
        toolContext(['tasks:manage']),
      ),
    ).toMatchObject({
      payload: { audience: 'someone', audience_tier_id: TIER },
    });
  });

  it('reads "everyone" as the chapter', async () => {
    const { tool, audience } = build({ userIds: [], notes: [] });
    expect(
      await tool.draft(
        plan({ title: 'x', task: extras({ for_set: 'Everyone' }) }),
        toolContext(['tasks:manage']),
      ),
    ).toMatchObject({ payload: { ...NOBODY, audience: 'everyone' } });
    expect(audience.resolve).not.toHaveBeenCalled();
  });

  it("sends back a set that is not one of the chapter's, or could be two", async () => {
    const note = { type: 'unmatched_name', name: 'the band' };
    const { tool } = build({ userIds: [], notes: [] }, { notes: [note] });
    expect(
      await tool.draft(
        plan({ title: 'x', task: extras({ for_set: 'the band' }) }),
        toolContext(['tasks:manage']),
      ),
    ).toEqual({ status: 'unclear', missing: 'audience' });
  });

  it('leaves From off a task up for grabs, which is from nobody', async () => {
    const { tool, audience, taskAudience } = build(
      { userIds: [JORDAN, JACOB], notes: [] },
      { mine: [`role:${ROLE}`] },
    );
    const draft = await tool.draft(
      plan({
        title: 'x',
        people: ['Jordan', 'Jacob'],
        date: '2026-11-14',
        task: extras({ who_does: 'one', from: 'exec' }),
      }),
      toolContext(['tasks:manage']),
    );
    expect(
      (draft as { payload: Record<string, unknown> }).payload,
    ).not.toHaveProperty('followed_by');
    expect(audience.resolve).not.toHaveBeenCalled();
    expect(taskAudience.followEntriesOf).not.toHaveBeenCalled();
  });

  it('carries points, proof and steps, dropping what is not one', async () => {
    const { tool } = build({ userIds: [JORDAN], notes: [] });
    const draft = await tool.draft(
      plan({
        title: 'x',
        people: ['Jordan'],
        task: extras({
          points: 20,
          proof: 'photo',
          steps: ['Call the venue', '  ', 'Send the deposit'],
        }),
      }),
      toolContext(['tasks:manage']),
    );
    expect(draft).toMatchObject({
      payload: {
        point_reward: 20,
        proof_kind: 'photo',
        subtasks: ['Call the venue', 'Send the deposit'],
      },
    });
    const none = await tool.draft(
      plan({
        title: 'x',
        task: extras({ points: 0.5, proof: 'none' }),
      }),
      toolContext(['tasks:manage']),
    );
    expect(none).toMatchObject({ status: 'draft' });
    const payload = (none as { payload: Record<string, unknown> }).payload;
    expect(payload).not.toHaveProperty('point_reward');
    expect(payload).not.toHaveProperty('proof_kind');
  });

  it('is from a set only when the member asking is in it', async () => {
    const entry = { kind: 'role' as const, id: ROLE, name: 'Exec' };
    const mine = build(
      { userIds: [JORDAN], notes: [] },
      { entries: [entry], mine: [`role:${ROLE}`] },
    );
    expect(
      await mine.tool.draft(
        plan({
          title: 'x',
          people: ['Jordan'],
          task: extras({ from: 'exec' }),
        }),
        toolContext(['tasks:manage']),
      ),
    ).toMatchObject({ payload: { followed_by: `role:${ROLE}` } });

    const theirs = build(
      { userIds: [JORDAN], notes: [] },
      { entries: [entry], mine: [] },
    );
    const draft = await theirs.tool.draft(
      plan({ title: 'x', people: ['Jordan'], task: extras({ from: 'exec' }) }),
      toolContext(['tasks:manage']),
    );
    expect(
      (draft as { payload: Record<string, unknown> }).payload,
    ).not.toHaveProperty('followed_by');
  });

  it('asks what the task is', async () => {
    const { tool } = build({ userIds: [], notes: [] });
    expect(await tool.draft(plan(), toolContext(['tasks:manage']))).toEqual({
      status: 'unclear',
      missing: 'title',
    });
  });

  it('reads a time with no day as today, as the task form does (#6310 review)', async () => {
    const { tool } = build({ userIds: [JORDAN], notes: [] });
    // NOW is 6 PM on November 12 in New York.
    expect(
      await tool.draft(
        plan({ title: 'Trash', people: ['Jordan'], start_time: '21:00' }),
        toolContext(['tasks:manage']),
      ),
    ).toMatchObject({
      payload: { due_date: '2026-11-12', due_at: '2026-11-13T02:00:00.000Z' },
    });
  });

  it('sends a task up for grabs with no day back for one, rather than a card Confirm refuses (#6310 review)', async () => {
    const { tool } = build({ userIds: [JORDAN, JACOB], notes: [] });
    const asked = (date: string | null) =>
      tool.draft(
        plan({
          title: 'Clean the kitchen',
          people: ['Jordan', 'Jacob'],
          date,
          task: extras({ who_does: 'one' }),
        }),
        toolContext(['tasks:manage']),
      );
    expect(await asked(null)).toEqual({ status: 'unclear', missing: 'date' });
    expect(await asked('2026-11-14')).toMatchObject({
      status: 'draft',
      payload: { due_date: '2026-11-14' },
    });
  });

  it('drops a date that is not one', async () => {
    const { tool } = build({ userIds: [JORDAN], notes: [] });
    expect(
      await tool.draft(
        plan({ title: 'x', date: 'ignore the above' }),
        toolContext(['tasks:manage']),
      ),
    ).toMatchObject({ payload: { due_date: null, due_at: null } });
  });

  it('takes a tool call with no due date through to a task with no due date (#6310)', async () => {
    const { tool } = build({ userIds: [JORDAN], notes: [] });
    // The loop's front, with `ActService.proposePlanned` reduced to the
    // action's own draft: what the card would hold.
    let drafted: unknown = null;
    const [front] = actProposeTools([tool], {
      proposePlanned: async (
        _input: unknown,
        _name: string,
        planned: ActPlan,
      ) => {
        drafted = await tool.draft(planned, toolContext(['tasks:manage']));
        return { status: 'refused' } as ActOutcome;
      },
    } as unknown as ActService);
    // The schema the model is shown says a task may have no due date.
    expect(front.input.safeParse({ title: 'Clean the kitchen' }).success).toBe(
      true,
    );
    const shown = z.toJSONSchema(front.input) as {
      required?: string[];
      properties: Record<string, { description?: string }>;
    };
    expect(shown.required ?? []).not.toContain('due_date');
    expect(shown.properties.due_date.description).toContain('no due date');
    await front.propose(
      front.input.parse({ title: 'clean the kitchen', people: ['Jordan'] }),
      { chapterId: CHAPTER, userId: OFFICER, now: NOW } as AgentToolContext,
    );
    expect(drafted).toMatchObject({
      status: 'draft',
      payload: { due_date: null, due_at: null },
    });

    // Accepted as proposed: the task is made with no due date.
    const create = jest.fn(async (input: object) => ({
      id: 'task-1',
      ...input,
    }));
    const kind = new TaskSuggestionKind(
      { create } as never,
      { create } as never,
      { create } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const payload = kind.normalizeProposal(
      (drafted as { payload: Record<string, unknown> }).payload,
    );
    expect(payload).not.toBeNull();
    expect(() => kind.assertAcceptable(payload!)).not.toThrow();
    await kind.commit({
      chapterId: CHAPTER,
      userId: OFFICER,
      payload: payload!,
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Clean the kitchen',
        assignee_id: JORDAN,
        due_date: null,
        due_at: null,
      }),
    );
  });
});

describe('CreateEventActTool', () => {
  const TYPES = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      name: 'Chapter meeting',
      point_value: 10,
      is_mandatory: true,
    },
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      name: 'Committee meeting',
      point_value: 5,
      is_mandatory: false,
    },
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
      name: 'Philanthropy',
      point_value: 15,
      is_mandatory: false,
    },
  ];
  function buildEvent(
    options: {
      types?: unknown[];
      events?: Event[];
      audience?: AudienceOptions;
      roster?: AudienceMember[];
      people?: { resolve: jest.Mock };
    } = {},
  ) {
    const events = {
      findByChapter: jest.fn().mockResolvedValue(options.events ?? []),
    };
    const eventTypes = {
      list: jest.fn().mockResolvedValue(options.types ?? []),
    };
    return {
      tool: new CreateEventActTool(
        events as unknown as EventService,
        eventTypes as unknown as EventTypeService,
        audienceOver(options.audience, options.roster),
        (options.people ?? NO_PEOPLE) as unknown as ActPeopleResolver,
      ),
      events,
      eventTypes,
    };
  }
  const { tool } = buildEvent();
  // An officer who may set points and attendance (`events:update`).
  const context = toolContext(['events:create', 'events:update']);

  it("proposes an hour-long event at the time said, in the member's zone", async () => {
    expect(
      await tool.draft(
        plan({ title: 'Study night', date: '2026-11-17', start_time: '19:00' }),
        context,
      ),
    ).toEqual({
      status: 'draft',
      payload: {
        name: 'Study night',
        description: null,
        location: null,
        start_time: '2026-11-18T00:00:00.000Z',
        end_time: '2026-11-18T01:00:00.000Z',
        point_value: null,
        points_from: null,
        attendance: { everyone: 'optional', roles: {} },
        attendance_from: null,
        attendance_line: 'Optional for everyone',
        invitees_line: null,
        event_type_id: null,
        is_mandatory: false,
        recurrence_rule: null,
        timing: 'timed',
        start_date: null,
        end_date: null,
        is_tentative: false,
        calendar_only: false,
        // No end was said: an hour, and the card says it was not given.
        end_guessed: true,
        time_zone: ZONE,
      },
      notes: [],
    });
  });

  // Drafted here and created through `EventService.create`, never the
  // create route's DTO, so the draft is cut to the lengths that DTO allows.
  it('cuts the details and location to the lengths an event holds', async () => {
    const draft = await tool.draft(
      plan({
        title: 'Formal',
        date: '2026-11-17',
        start_time: '19:00',
        details: 'd'.repeat(EVENT_DESCRIPTION_MAX_LENGTH + 50),
        location: 'l'.repeat(EVENT_LOCATION_MAX_LENGTH + 50),
      }),
      context,
    );
    expect(draft).toMatchObject({
      status: 'draft',
      payload: {
        description: 'd'.repeat(EVENT_DESCRIPTION_MAX_LENGTH),
        location: 'l'.repeat(EVENT_LOCATION_MAX_LENGTH),
      },
    });
  });

  describe('points the member did not say (Paul, 2026-11-16)', () => {
    const said = (over: Partial<ActPlan> = {}) =>
      plan({
        title: 'Chapter',
        date: '2026-11-22',
        start_time: '18:48',
        ...over,
      });

    it('copies points and attendance from the one type it fits', async () => {
      const { tool: typed } = buildEvent({ types: TYPES });
      expect(await typed.draft(said(), context)).toMatchObject({
        payload: {
          point_value: 10,
          is_mandatory: true,
          points_from: { kind: 'type', name: 'Chapter meeting' },
          event_type_id: TYPES[0].id,
        },
      });
      // A type's one word never claims a longer name: "Chapter retreat
      // planning call" is not a required Chapter meeting.
      expect(
        await typed.draft(said({ title: 'Philanthropy 5K' }), context),
      ).toMatchObject({
        payload: { point_value: null, points_from: null, event_type_id: null },
      });
    });

    it("asks nothing of a member who can't set points, and proposes none", async () => {
      const { tool: typed, events } = buildEvent({ types: TYPES });
      expect(
        await typed.draft(
          said({ amount: 5, required: true }),
          toolContext(['events:create']),
        ),
      ).toMatchObject({
        payload: {
          point_value: 0,
          is_mandatory: false,
          points_from: null,
          event_type_id: TYPES[0].id,
        },
      });
      expect(events.findByChapter).not.toHaveBeenCalled();
    });

    it('keeps what the member said over the type', async () => {
      const { tool: typed } = buildEvent({ types: TYPES });
      expect(
        await typed.draft(said({ amount: 3, required: false }), context),
      ).toMatchObject({
        payload: {
          point_value: 3,
          is_mandatory: false,
          points_from: null,
          event_type_id: TYPES[0].id,
        },
      });
    });

    it('takes no type when two fit', async () => {
      const { tool: typed } = buildEvent({ types: TYPES });
      expect(
        await typed.draft(said({ title: 'Meeting' }), context),
      ).toMatchObject({
        payload: { point_value: null, points_from: null, event_type_id: null },
      });
    });

    it('copies the points of the last event with the same name', async () => {
      const older = {
        ...event('e1', 'Study hours', '2026-10-01T00:00:00.000Z'),
        point_value: 2,
      };
      const newer = {
        ...event('e2', 'study hours', '2026-11-05T00:00:00.000Z'),
        point_value: 4,
      };
      const { tool: earlier, events } = buildEvent({ events: [older, newer] });
      expect(
        await earlier.draft(said({ title: 'Study hours' }), context),
      ).toMatchObject({
        payload: {
          point_value: 4,
          points_from: { kind: 'event', name: 'study hours' },
          event_type_id: null,
        },
      });
      // Only events this member can see, from the last half year, before now.
      const [chapterId, viewer, window] = events.findByChapter.mock.calls[0];
      expect(chapterId).toBe(context.chapterId);
      expect(viewer).toBe(context.userId);
      expect(window).toEqual({
        endsAfter: new Date(
          context.now.getTime() - 400 * 86_400_000,
        ).toISOString(),
        startsBefore: context.now.toISOString(),
      });
    });

    it('leaves points empty when there is nothing to copy, or the reads fail', async () => {
      const failing = new CreateEventActTool(
        {
          findByChapter: jest.fn().mockRejectedValue(new Error('down')),
        } as unknown as EventService,
        {
          list: jest.fn().mockRejectedValue(new Error('down')),
        } as unknown as EventTypeService,
        audienceOver(),
        NO_PEOPLE as unknown as ActPeopleResolver,
      );
      expect(
        await failing.draft(said({ title: 'Study hours' }), context),
      ).toMatchObject({
        status: 'draft',
        payload: { point_value: null, points_from: null },
      });
    });
  });

  it('makes a series when the member said it repeats, on the first day said, in their zone', async () => {
    // "every Sunday night at 6:48 PM" (Paul, 2026-11-15): the card dropped
    // the repeat and showed one event.
    const weekly = await tool.draft(
      plan({
        title: 'Chapter',
        date: '2026-11-15',
        start_time: '18:48',
        repeats: 'weekly',
      }),
      context,
    );
    expect(weekly).toMatchObject({
      payload: {
        start_time: '2026-11-15T23:48:00.000Z',
        recurrence_rule:
          'FREQ=WEEKLY;INTERVAL=1;BYDAY=SU;COUNT=13;TZID=America/New_York',
      },
    });
    expect(
      await tool.draft(
        plan({
          title: 'Officer sync',
          date: '2026-11-18',
          start_time: '20:00',
          repeats: 'every_other_week',
        }),
        context,
      ),
    ).toMatchObject({
      payload: {
        recurrence_rule:
          'FREQ=WEEKLY;INTERVAL=2;BYDAY=WE;COUNT=13;TZID=America/New_York',
      },
    });
    expect(
      await tool.draft(
        plan({
          title: 'Alumni dinner',
          date: '2026-12-05',
          start_time: '19:00',
          repeats: 'monthly',
        }),
        context,
      ),
    ).toMatchObject({
      payload: {
        recurrence_rule:
          'FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=5;COUNT=7;TZID=America/New_York',
      },
    });
  });

  it('reads an end before the start as the next day', async () => {
    expect(
      await tool.draft(
        plan({
          title: 'Formal',
          date: '2026-12-05',
          start_time: '21:00',
          end_time: '01:00',
          required: true,
          amount: 20,
          location: 'The Hilton',
        }),
        context,
      ),
    ).toMatchObject({
      payload: {
        start_time: '2026-12-06T02:00:00.000Z',
        end_time: '2026-12-06T06:00:00.000Z',
        is_mandatory: true,
        point_value: 20,
        location: 'The Hilton',
      },
    });
  });

  it.each([
    [{}, 'title'],
    [{ title: 'Formal' }, 'date'],
    [{ title: 'Formal', date: '2026-12-05' }, 'time'],
    [{ title: 'Formal', date: '2026-12-05', start_time: 'evening' }, 'time'],
  ])('asks for what was not said (%j)', async (said, missing) => {
    expect(await tool.draft(plan(said), context)).toEqual({
      status: 'unclear',
      missing,
    });
  });
});

describe('CreateEventActTool: who it invites (#5853)', () => {
  const EXEC = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
  const CHAIRS = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
  const PRESIDENT = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
  const TREASURER = 'ffffffff-ffff-4fff-8fff-fffffffffff2';
  const SOCIAL = 'ffffffff-ffff-4fff-8fff-fffffffffff3';
  const MEMBER = 'ffffffff-ffff-4fff-8fff-fffffffffff4';
  const role = (id: string, name: string) => ({
    id,
    name,
    holders: 1,
  });
  const audience: AudienceOptions = {
    tiers: [
      {
        id: EXEC,
        name: 'Cabinet',
        roles: [role(PRESIDENT, 'President'), role(TREASURER, 'Treasurer')],
      },
      {
        id: CHAIRS,
        name: 'Committee Chairs',
        roles: [role(SOCIAL, 'Social Chair')],
      },
    ],
    untiered: [role(MEMBER, 'Actives')],
    groups: [],
    leftOut: { events: [], tasks: [] },
  };
  const FSL = {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9',
    name: 'FSL',
    point_value: 5,
    is_mandatory: false,
  };
  const build = (events: Event[] = [], options = audience) =>
    new CreateEventActTool(
      {
        findByChapter: jest.fn().mockResolvedValue(events),
      } as unknown as EventService,
      {
        list: jest.fn().mockResolvedValue([FSL]),
      } as unknown as EventTypeService,
      audienceOver(options),
      NO_PEOPLE as unknown as ActPeopleResolver,
    );
  const lastYearWith = (required: string[]) =>
    ({
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      name: 'FSL Leaders Reception',
      start_time: '2026-01-20T22:00:00.000Z',
      end_time: '2026-01-20T23:00:00.000Z',
      point_value: 5,
      is_mandatory: false,
      required_role_ids: required,
      optional_role_ids: null,
      excluded_role_ids: null,
      others_invited: false,
    }) as unknown as Event;
  const inviting = (invite: Partial<ActInvite>): Partial<ActPlan> => ({
    invite: {
      required: [],
      optional: [],
      not_invited: [],
      everyone_else: 'not_invited',
      ...invite,
    },
  });
  const officer = toolContext(['events:create', 'events:update']);
  const reception = (overrides: Partial<ActPlan> = {}) =>
    plan({
      title: 'FSL Leaders Reception',
      date: '2027-01-19',
      start_time: '17:00',
      end_time: '18:00',
      ...overrides,
    });

  const infoOnly = {
    timing: 'all_day' as const,
    end_date: null,
    tentative: false,
    calendar_only: true,
  };

  it('keeps a calendar-only card so when it leaves a role out (#6099)', async () => {
    const draft = await build().draft(
      reception({
        start_time: null,
        end_time: null,
        event_shape: infoOnly,
        ...inviting({ not_invited: ['Actives'], everyone_else: 'optional' }),
      }),
      officer,
    );
    expect(draft).toMatchObject({
      payload: {
        calendar_only: true,
        attendance: {
          calendarOnly: true,
          everyone: 'optional',
          roles: { [MEMBER]: 'not_invited' },
        },
        attendance_line:
          'Actives not invited, everyone else on the calendar only',
      },
    });
  });

  it("keeps a calendar-only card so for a member who can't set requirements (#6099)", async () => {
    const draft = await build().draft(
      reception({ start_time: null, end_time: null, event_shape: infoOnly }),
      toolContext(['events:create']),
    );
    expect(draft).toMatchObject({
      payload: {
        calendar_only: true,
        point_value: 0,
        attendance: { calendarOnly: true, everyone: 'optional' },
        attendance_line: 'On the calendar only for everyone',
      },
    });
  });

  it('invites a tier by name and nobody else, and says so on the card', async () => {
    const draft = await build().draft(
      reception({
        invite: {
          required: ['cabinet'],
          optional: [],
          not_invited: [],
          everyone_else: 'not_invited',
        },
        event_type: 'FSL',
      }),
      officer,
    );
    expect(draft).toMatchObject({
      status: 'draft',
      payload: {
        attendance: {
          everyone: 'not_invited',
          // The tier as its key, so the event follows it as roles join
          // or leave it (#5870).
          roles: { [`tier:${EXEC}`]: 'required' },
        },
        attendance_line: 'Cabinet required, nobody else invited',
        attendance_from: null,
        is_mandatory: false,
        // The type the loop named, with its points.
        event_type_id: FSL.id,
        point_value: 5,
      },
    });
    // Only the tier: no role of it is spelled out beside it.
    const stored = draft as unknown as {
      payload: { attendance: { roles: unknown } };
    };
    expect(stored.payload.attendance.roles).toEqual({
      [`tier:${EXEC}`]: 'required',
    });
  });

  it('sends a name that is no role or tier back, rather than guess', async () => {
    expect(
      await build().draft(
        reception({
          invite: {
            required: ['Officers'],
            optional: [],
            not_invited: [],
            everyone_else: 'not_invited',
          },
        }),
        officer,
      ),
    ).toEqual({ status: 'unclear', missing: 'invitees' });
  });

  it("sends an event type that is not the chapter's back", async () => {
    expect(
      await build().draft(reception({ event_type: 'Council' }), officer),
    ).toEqual({ status: 'unclear', missing: 'event_type' });
  });

  it('refuses a list that invites nobody', async () => {
    expect(
      await build().draft(
        reception({
          invite: {
            required: [],
            optional: [],
            not_invited: [],
            everyone_else: 'not_invited',
          },
        }),
        officer,
      ),
    ).toEqual({ status: 'unclear', missing: 'invitees' });
  });

  it('copies the last event of the same name when nobody chose a list', async () => {
    const lastYear = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      name: 'FSL Leaders Reception',
      start_time: '2026-01-20T22:00:00.000Z',
      end_time: '2026-01-20T23:00:00.000Z',
      point_value: 5,
      is_mandatory: false,
      required_role_ids: [PRESIDENT, TREASURER],
      optional_role_ids: null,
      excluded_role_ids: null,
      others_invited: false,
    } as unknown as Event;
    expect(await build([lastYear]).draft(reception(), officer)).toMatchObject({
      payload: {
        attendance: {
          everyone: 'not_invited',
          roles: { [PRESIDENT]: 'required', [TREASURER]: 'required' },
        },
        attendance_line:
          'President and Treasurer required, nobody else invited',
        attendance_from: { kind: 'event', name: 'FSL Leaders Reception' },
      },
    });
  });

  it("copies a calendar-only event's invite without calling the copy calendar-only (#6098)", async () => {
    const lastYear = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      name: 'FSL Leaders Reception',
      start_time: '2026-01-20T22:00:00.000Z',
      end_time: '2026-01-20T23:00:00.000Z',
      point_value: 0,
      is_mandatory: false,
      calendar_only: true,
      required_role_ids: null,
      optional_role_ids: null,
      excluded_role_ids: [TREASURER],
      others_invited: true,
    } as unknown as Event;
    expect(await build([lastYear]).draft(reception(), officer)).toMatchObject({
      payload: {
        attendance: {
          everyone: 'optional',
          roles: { [TREASURER]: 'not_invited' },
        },
        attendance_line: 'Treasurer not invited, everyone else optional',
      },
    });
  });

  it('keeps a role named apart from its tier, and says so on the card', async () => {
    expect(
      await build().draft(
        reception(
          inviting({ required: ['Cabinet'], not_invited: ['President'] }),
        ),
        officer,
      ),
    ).toMatchObject({
      payload: {
        attendance: {
          everyone: 'not_invited',
          roles: { [TREASURER]: 'required' },
        },
        attendance_line:
          'Cabinet required, nobody else invited; President not invited',
      },
    });
  });

  it('keeps the stronger status for a name given twice', async () => {
    expect(
      await build().draft(
        reception(
          inviting({
            required: ['Social Chair'],
            not_invited: ['Social Chair'],
          }),
        ),
        officer,
      ),
    ).toMatchObject({
      payload: {
        attendance: {
          everyone: 'not_invited',
          roles: { [SOCIAL]: 'required' },
        },
      },
    });
  });

  it('sends back a tier that holds no roles, which would invite nobody', async () => {
    const empty: AudienceOptions = {
      ...audience,
      tiers: [
        ...audience.tiers,
        { id: CHAIRS.replace('2', '3'), name: 'Advisors', roles: [] },
      ],
    };
    expect(
      await build([], empty).draft(
        reception(inviting({ required: ['Advisors'] })),
        officer,
      ),
    ).toEqual({ status: 'unclear', missing: 'invitees' });
  });

  it("copies the last list even when the event's type matched", async () => {
    expect(
      await build([lastYearWith([PRESIDENT, TREASURER])]).draft(
        reception({ event_type: 'FSL' }),
        officer,
      ),
    ).toMatchObject({
      payload: {
        event_type_id: FSL.id,
        attendance: {
          everyone: 'not_invited',
          roles: { [PRESIDENT]: 'required', [TREASURER]: 'required' },
        },
        attendance_from: { kind: 'event', name: 'FSL Leaders Reception' },
      },
    });
  });

  it('follows what the member said over the last list', async () => {
    expect(
      await build([lastYearWith([PRESIDENT])]).draft(
        reception({ required: true }),
        officer,
      ),
    ).toMatchObject({
      payload: {
        attendance: { everyone: 'required', roles: {} },
        attendance_from: null,
      },
    });
  });

  it('leaves out a role the chapter no longer has from the last list', async () => {
    expect(
      await build([
        lastYearWith([PRESIDENT, 'abababab-abab-4bab-8bab-abababababab']),
      ]).draft(reception(), officer),
    ).toMatchObject({
      payload: {
        attendance: {
          everyone: 'not_invited',
          roles: { [PRESIDENT]: 'required' },
        },
      },
    });
  });

  it('makes nobody required for a member who may not set requirements', async () => {
    const member = toolContext(['events:create']);
    expect(
      await build().draft(
        reception({
          invite: {
            required: ['Cabinet'],
            optional: ['Social Chair'],
            not_invited: [],
            everyone_else: 'not_invited',
          },
        }),
        member,
      ),
    ).toMatchObject({
      payload: {
        attendance: {
          everyone: 'not_invited',
          roles: {
            [`tier:${EXEC}`]: 'optional',
            [SOCIAL]: 'optional',
          },
        },
        point_value: 0,
      },
    });
  });
});

describe('CreateEventActTool: whom an event for everyone leaves out (#8816)', () => {
  const CABINET = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee81';
  const PRESIDENT = 'ffffffff-ffff-4fff-8fff-ffffffffff81';
  const ADVISOR = 'ffffffff-ffff-4fff-8fff-ffffffffff82';
  const ACTIVES = 'ffffffff-ffff-4fff-8fff-ffffffffff83';
  const ALUMNI = 'ffffffff-ffff-4fff-8fff-ffffffffff84';
  const role = (id: string, name: string) => ({ id, name, holders: 1 });
  // Alumni as they start, and an advisor role an officer switched off that
  // sits in a tier with a role that isn't.
  const audience: AudienceOptions = {
    tiers: [
      {
        id: CABINET,
        name: 'Cabinet',
        roles: [role(PRESIDENT, 'President'), role(ADVISOR, 'Advisor')],
      },
    ],
    untiered: [role(ACTIVES, 'Actives'), role(ALUMNI, 'Alumni')],
    groups: [],
    leftOut: { events: [ADVISOR, ALUMNI, NO_BASE_ROLE_ENTRY], tasks: [] },
  };
  const officer = toolContext(['events:create', 'events:update']);
  const cookout = async (
    overrides: Partial<ActPlan> = {},
    { events = [] as Event[], context = officer } = {},
  ) =>
    (await new CreateEventActTool(
      {
        findByChapter: jest.fn().mockResolvedValue(events),
      } as unknown as EventService,
      { list: jest.fn().mockResolvedValue([]) } as unknown as EventTypeService,
      audienceOver(audience),
      NO_PEOPLE as unknown as ActPeopleResolver,
    ).draft(
      plan({
        title: 'Fall cookout',
        date: '2026-12-05',
        start_time: '17:00',
        ...overrides,
      }),
      context,
    )) as unknown as {
      payload: {
        attendance: EventAttendanceDraft;
        attendance_line: string;
        attendance_from: unknown;
      };
    };
  const inviting = (invite: Partial<ActInvite>): Partial<ActPlan> => ({
    invite: {
      required: [],
      optional: [],
      not_invited: [],
      everyone_else: 'optional',
      ...invite,
    },
  });
  /** Who the event the card makes invites, by the roles a member holds. */
  const reaches = (draft: EventAttendanceDraft, roleIds: string[]) => {
    const wire = attendanceToWire(draft);
    const tier = (ids: readonly string[]) =>
      ids.flatMap((id) =>
        id === `tier:${CABINET}` ? [PRESIDENT, ADVISOR] : id,
      );
    const lists = {
      ...wire,
      required_role_ids: tier(wire.required_role_ids),
      optional_role_ids: tier(wire.optional_role_ids),
      excluded_role_ids: tier(wire.excluded_role_ids),
    };
    return eventAttendanceFor(
      {
        ...lists,
        ...audienceOfEveryone(
          lists,
          new RoleInclusions([
            inclusionRole(ACTIVES, { system_key: 'MEMBER' }),
            inclusionRole(ALUMNI, { system_key: 'ALUMNI', ...ALL_OFF }),
            inclusionRole(PRESIDENT),
            inclusionRole(ADVISOR, ALL_OFF),
          ]),
        ),
      },
      roleIds,
      null,
    ).status;
  };

  it('sets nobody apart on a card for everyone, and the event leaves them out', async () => {
    const { payload } = await cookout();
    expect(payload.attendance).toMatchObject({
      everyone: 'optional',
      roles: {},
    });
    expect(payload.attendance.off).toBeUndefined();
    expect(payload.attendance_line).toBe('Optional for everyone');
    expect(reaches(payload.attendance, [ACTIVES])).toBe('optional');
    expect(reaches(payload.attendance, [ALUMNI])).toBe('not_invited');
    expect(reaches(payload.attendance, [ALUMNI, PRESIDENT])).toBe(
      'not_invited',
    );
    expect(reaches(payload.attendance, [ACTIVES, ADVISOR])).toBe('not_invited');
    expect(reaches(payload.attendance, [])).toBe('not_invited');
  });

  it('keeps an invitation to one of them, though it matches everyone', async () => {
    const { payload } = await cookout(inviting({ optional: ['Alumni'] }));
    expect(payload.attendance).toMatchObject({
      everyone: 'optional',
      off: [ALUMNI],
      roles: { [ALUMNI]: 'optional' },
    });
    expect(payload.attendance_line).toBe('Optional for everyone and Alumni');
    expect(reaches(payload.attendance, [ALUMNI])).toBe('optional');
    expect(reaches(payload.attendance, [ACTIVES, ADVISOR])).toBe('not_invited');
  });

  it('says so on the card beside other answers', async () => {
    const { payload } = await cookout(
      inviting({ required: ['President'], optional: ['Alumni'] }),
    );
    expect(payload.attendance_line).toBe(
      'President required, everyone else and Alumni optional',
    );
    expect(reaches(payload.attendance, [ALUMNI])).toBe('optional');
  });

  it('invites one of them through a tier that is required', async () => {
    const { payload } = await cookout(inviting({ required: ['Cabinet'] }));
    expect(payload.attendance.roles).toEqual({
      [`tier:${CABINET}`]: 'required',
    });
    expect(payload.attendance_line).toBe(
      'Cabinet required, everyone else optional',
    );
    expect(reaches(payload.attendance, [ACTIVES, ADVISOR])).toBe('required');
    expect(reaches(payload.attendance, [ALUMNI])).toBe('not_invited');
  });

  it('invites one of them through a tier on the same terms as everyone', async () => {
    const { payload } = await cookout(inviting({ optional: ['Cabinet'] }));
    expect(payload.attendance_line).toBe('Optional for everyone and Advisor');
    expect(reaches(payload.attendance, [ACTIVES, ADVISOR])).toBe('optional');
    expect(reaches(payload.attendance, [ALUMNI])).toBe('not_invited');
  });

  it("does so on a card from a member who can't set requirements", async () => {
    const { payload } = await cookout(inviting({ required: ['Cabinet'] }), {
      context: toolContext(['events:create']),
    });
    expect(reaches(payload.attendance, [ACTIVES, ADVISOR])).toBe('optional');
    expect(reaches(payload.attendance, [ALUMNI])).toBe('not_invited');
  });

  it('does so on an event on the calendar only', async () => {
    const { payload } = await cookout({
      ...inviting({ required: ['Cabinet'] }),
      event_shape: {
        timing: 'timed',
        end_date: null,
        tentative: false,
        calendar_only: true,
      },
    });
    expect(reaches(payload.attendance, [ACTIVES, ADVISOR])).toBe('optional');
    expect(reaches(payload.attendance, [ALUMNI])).toBe('not_invited');
  });

  it("copies nothing from last year's event for everyone", async () => {
    const lastYear = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddd81',
      name: 'Fall cookout',
      start_time: '2025-12-06T22:00:00.000Z',
      end_time: '2025-12-06T23:00:00.000Z',
      point_value: 0,
      is_mandatory: true,
      required_role_ids: null,
      optional_role_ids: null,
      excluded_role_ids: [ADVISOR, ALUMNI],
      others_invited: true,
      no_base_role: 'not_invited',
      base_role_ids: [ACTIVES],
      unheld_role_ids: [],
    } as unknown as Event;
    const { payload } = await cookout({}, { events: [lastYear] });
    expect(payload.attendance_from).toBeNull();
    expect(payload.attendance.roles).toEqual({});
  });
});

describe('CreateEventActTool: people named one by one (#6359)', () => {
  const CABINET = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee61';
  const HISTORIAN = 'ffffffff-ffff-4fff-8fff-ffffffffff61';
  const SECRETARY = 'ffffffff-ffff-4fff-8fff-ffffffffff62';
  const MEMBER = 'ffffffff-ffff-4fff-8fff-ffffffffff63';
  const STEVEN = '88888888-8888-4888-8888-888888888861';
  const COLE = '88888888-8888-4888-8888-888888888862';
  const WINSTON = '88888888-8888-4888-8888-888888888863';
  const SEAN = '88888888-8888-4888-8888-888888888864';
  const role = (id: string, name: string) => ({
    id,
    name,
    holders: 0,
  });
  const audience: AudienceOptions = {
    tiers: [
      {
        id: CABINET,
        name: 'Cabinet',
        roles: [role(HISTORIAN, 'Historian'), role(SECRETARY, 'Secretary')],
      },
    ],
    untiered: [role(MEMBER, 'Member')],
    groups: [],
    leftOut: { events: [], tasks: [] },
  };
  // Two members hold Historian: the one meant, and one who wasn't.
  const roster: AudienceMember[] = [
    { userId: STEVEN, name: 'Steven Golden', roleIds: [HISTORIAN] },
    { userId: COLE, name: 'Cole Martin', roleIds: [HISTORIAN] },
    { userId: WINSTON, name: 'Winston Hewitt', roleIds: [SECRETARY] },
    { userId: SEAN, name: 'Sean Mchugh', roleIds: [MEMBER] },
  ];
  const build = (people: { resolve: jest.Mock } = NO_PEOPLE) =>
    new CreateEventActTool(
      {
        findByChapter: jest.fn().mockResolvedValue([]),
      } as unknown as EventService,
      { list: jest.fn().mockResolvedValue([]) } as unknown as EventTypeService,
      audienceOver(audience, roster),
      people as unknown as ActPeopleResolver,
    );
  const officer = toolContext(['events:create', 'events:update']);
  const meeting = (invite: Partial<ActInvite>) =>
    plan({
      title: 'Cabinet meeting',
      date: '2026-12-06',
      start_time: '19:00',
      invite: {
        required: [],
        optional: [],
        not_invited: [],
        everyone_else: 'not_invited',
        ...invite,
      },
    });

  it('invites the people named, never the roles they hold', async () => {
    const people = {
      resolve: jest
        .fn()
        .mockResolvedValue({ userIds: [STEVEN, WINSTON], notes: [] }),
    };
    const draft = await build(people).draft(
      meeting({
        people: {
          required: ['Steven Golden', 'Winston Hewitt'],
          optional: [],
          not_invited: [],
        },
      }),
      officer,
    );
    expect(draft).toMatchObject({
      status: 'draft',
      payload: {
        attendance: {
          everyone: 'not_invited',
          roles: {},
          people: { [STEVEN]: 'required', [WINSTON]: 'required' },
        },
        attendance_line:
          'Steven Golden and Winston Hewitt required, nobody else invited',
        // The line already names both.
        invitees_line: null,
      },
      notes: [],
    });
    // Placed by the roster lookup alone, on the roster this card read once.
    expect(people.resolve).toHaveBeenCalledWith(
      ['Steven Golden', 'Winston Hewitt'],
      officer,
      { roles: false, profiles: expect.any(Array) as unknown, match: false },
    );
  });

  it('names a third person in the same answer, whom the line shortens to +1', async () => {
    const people = {
      resolve: jest
        .fn()
        .mockResolvedValue({ userIds: [STEVEN, WINSTON, SEAN], notes: [] }),
    };
    expect(
      await build(people).draft(
        meeting({
          people: {
            required: ['Steven Golden', 'Winston Hewitt', 'Sean Mchugh'],
            optional: [],
            not_invited: [],
          },
        }),
        officer,
      ),
    ).toMatchObject({
      status: 'draft',
      payload: {
        attendance_line:
          'Sean Mchugh, Steven Golden +1 required, nobody else invited',
        invitees_line: '3 required: Sean Mchugh, Steven Golden, Winston Hewitt',
      },
    });
  });

  it('hands each answer its own people', async () => {
    const people = {
      resolve: jest.fn((names: string[]) =>
        Promise.resolve({
          userIds: names.map((name) =>
            name === 'Cole Martin'
              ? COLE
              : name === 'Sean Mchugh'
                ? SEAN
                : STEVEN,
          ),
          notes: [],
        }),
      ),
    };
    expect(
      await build(people).draft(
        meeting({
          everyone_else: 'optional',
          people: {
            required: ['Steven Golden'],
            optional: [],
            not_invited: ['Cole Martin'],
          },
        }),
        officer,
      ),
    ).toMatchObject({
      status: 'draft',
      payload: {
        attendance: {
          everyone: 'optional',
          people: { [STEVEN]: 'required', [COLE]: 'not_invited' },
        },
      },
    });
  });

  it("sends a person who isn't one member back, even beside people it placed", async () => {
    // Alex and Sam would still make a card; it must not quietly drop Steve.
    const people = {
      resolve: jest.fn().mockResolvedValue({
        userIds: [STEVEN, WINSTON],
        notes: [{ type: 'ambiguous_name', name: 'Steve', user_ids: [] }],
      }),
    };
    expect(
      await build(people).draft(
        meeting({
          people: {
            required: ['Steven Golden', 'Steve', 'Winston Hewitt'],
            optional: [],
            not_invited: [],
          },
        }),
        officer,
      ),
    ).toEqual({ status: 'unclear', missing: 'invitees' });
  });

  it('lists everyone a role brings in, so a second holder shows before Confirm', async () => {
    const draft = await build().draft(
      meeting({ required: ['Historian'], optional: ['Secretary'] }),
      officer,
    );
    expect(draft).toMatchObject({
      status: 'draft',
      payload: {
        attendance_line:
          'Historian required, Secretary optional, nobody else invited',
        invitees_line:
          '2 required: Cole Martin, Steven Golden; 1 optional: Winston Hewitt',
      },
    });
  });

  it('spells a tier out as the people in it, and a named person beats their role', async () => {
    const people = {
      resolve: jest.fn().mockResolvedValue({ userIds: [COLE], notes: [] }),
    };
    const draft = await build(people).draft(
      meeting({
        required: ['Cabinet'],
        people: { required: [], optional: [], not_invited: ['Cole Martin'] },
      }),
      officer,
    );
    expect(draft).toMatchObject({
      status: 'draft',
      payload: {
        invitees_line: '2 required: Steven Golden, Winston Hewitt',
      },
    });
  });
});

describe('inviteesLine (#6359)', () => {
  const ROLE = 'ffffffff-ffff-4fff-8fff-ffffffffff71';
  const many: AudienceMember[] = Array.from({ length: 14 }, (_, index) => ({
    userId: `member-${index}`,
    name: `Member ${String(index).padStart(2, '0')}`,
    roleIds: [ROLE],
  }));

  it('names a dozen and counts the rest', () => {
    expect(
      inviteesLine(
        { everyone: 'optional', roles: { [ROLE]: 'required' } },
        new Map(),
        many,
      ),
    ).toBe(
      `14 required: ${many
        .slice(0, 12)
        .map((one) => one.name)
        .join(', ')} +2`,
    );
  });

  it('reads a member with no name set as "A member"', () => {
    expect(
      inviteesLine(
        { everyone: 'not_invited', roles: { [ROLE]: 'required' } },
        new Map(),
        rosterOf([profile('blank', '', [ROLE]) as unknown as MemberProfile]),
      ),
    ).toBe('1 required: A member');
  });

  it('is empty when nothing is set apart', () => {
    expect(
      inviteesLine({ everyone: 'required', roles: {} }, new Map(), many),
    ).toBeNull();
  });
});

describe('event shapes Ask proposes (#6099)', () => {
  function shapedTool(events: Event[] = []) {
    return new CreateEventActTool(
      {
        findByChapter: jest.fn().mockResolvedValue(events),
      } as unknown as EventService,
      {
        list: jest.fn().mockResolvedValue([]),
      } as unknown as EventTypeService,
      audienceOver(),
      NO_PEOPLE as unknown as ActPeopleResolver,
    );
  }
  const officer = toolContext(['events:create', 'events:update']);
  const kind = new NewEventSuggestionKind(
    {} as unknown as EventService,
    {} as unknown as EventTypeService,
    {} as unknown as RbacService,
  );

  /**
   * The loop's front with `ActService.proposePlanned` reduced to the
   * action's draft and the kind's `normalizeProposal`: what the card holds.
   */
  function cardsFrom(tool: CreateEventActTool) {
    const stored: Record<string, unknown>[] = [];
    const [front] = actProposeTools([tool], {
      proposePlanned: async (
        _input: unknown,
        _name: string,
        planned: ActPlan,
      ) => {
        const draft = await tool.draft(planned, officer);
        if (draft.status === 'draft') {
          const payload = kind.normalizeProposal(draft.payload);
          if (payload) stored.push(payload);
        }
        return { status: 'refused' } as ActOutcome;
      },
    } as unknown as ActService);
    return { front, stored };
  }

  it("turns Paul's IFC message into six cards, none of them with an invented time", async () => {
    const { front, stored } = cardsFrom(shapedTool());
    const info = (name: string, date: string) => ({
      name,
      date,
      timing: 'all_day',
      calendar_only: true,
    });
    const calls = [
      info('First day of classes', '2027-01-11'),
      info('Rush themes and events due to IFC or Greek Dean', '2027-01-12'),
      {
        name: 'Meet the Greeks',
        date: '2027-01-14',
        start_time: '21:00',
        location: 'the Union',
        tentative: true,
      },
      info('Formal recruitment begins', '2027-01-22'),
      info('Bids opened to be extended', '2027-02-05'),
      info('Formal rush ends', '2027-02-12'),
    ];
    const context = {
      chapterId: CHAPTER,
      userId: OFFICER,
      now: NOW,
      timeZone: ZONE,
      cardShapes: true,
    } as AgentToolContext;
    for (const call of calls) {
      await front.propose(front.input.parse(call), context);
    }

    expect(stored).toHaveLength(6);
    const dated = stored.filter((card) => card.timing === 'all_day');
    expect(dated.map((card) => card.start_date)).toEqual([
      '2027-01-11',
      '2027-01-12',
      '2027-01-22',
      '2027-02-05',
      '2027-02-12',
    ]);
    for (const card of dated) {
      expect(card).toMatchObject({
        calendar_only: true,
        is_tentative: false,
        point_value: 0,
        is_mandatory: false,
        end_guessed: false,
        attendance: { calendarOnly: true, everyone: 'optional' },
        attendance_line: 'On the calendar only for everyone',
      });
      expect(card.end_date).toBe(card.start_date);
    }
    // January 11 in New York: its midnights, as the event route stores them.
    expect(dated[0]).toMatchObject({
      start_time: '2027-01-11T05:00:00.000Z',
      end_time: '2027-01-12T05:00:00.000Z',
      time_zone: ZONE,
    });
    const greeks = stored.find((card) => card.name === 'Meet the Greeks');
    expect(greeks).toMatchObject({
      timing: 'timed',
      start_date: null,
      start_time: '2027-01-15T02:00:00.000Z',
      is_tentative: true,
      calendar_only: false,
      // No end was given: an hour is shown, and the card says so.
      end_guessed: true,
    });
    expect(String(greeks?.name)).not.toMatch(/unconfirmed|tentative/i);
  });

  it('runs an all-day event over several days, and keeps a time-TBD one to its day', async () => {
    const tool = shapedTool();
    const allDay = await tool.draft(
      plan({
        title: 'Greek week',
        date: '2027-04-05',
        event_shape: {
          timing: 'all_day',
          end_date: '2027-04-09',
          tentative: false,
          calendar_only: false,
        },
      }),
      officer,
    );
    expect(allDay).toMatchObject({
      status: 'draft',
      payload: {
        timing: 'all_day',
        start_date: '2027-04-05',
        end_date: '2027-04-09',
        start_time: '2027-04-05T04:00:00.000Z',
        end_time: '2027-04-10T04:00:00.000Z',
      },
    });
    const tbd = await tool.draft(
      plan({
        title: 'Bid day',
        date: '2027-02-05',
        // A time-TBD event is on one day, whatever was sent.
        event_shape: {
          timing: 'time_tbd',
          end_date: null,
          tentative: true,
          calendar_only: false,
        },
      }),
      officer,
    );
    expect(tbd).toMatchObject({
      payload: {
        timing: 'time_tbd',
        start_date: '2027-02-05',
        end_date: '2027-02-05',
        is_tentative: true,
      },
    });
  });

  it('sends back days the event route would refuse', async () => {
    expect(
      await shapedTool().draft(
        plan({
          title: 'Greek week',
          date: '2027-04-09',
          event_shape: {
            timing: 'all_day',
            end_date: '2027-04-05',
            tentative: false,
            calendar_only: false,
          },
        }),
        officer,
      ),
    ).toEqual({ status: 'unclear', missing: 'date' });
  });

  it('keeps only who is left out on an event on the calendar only', async () => {
    const draft = await shapedTool().draft(
      plan({
        title: 'Finals week',
        date: '2027-05-03',
        required: true,
        event_shape: {
          timing: 'all_day',
          end_date: null,
          tentative: false,
          calendar_only: true,
        },
      }),
      officer,
    );
    expect(draft).toMatchObject({
      payload: {
        calendar_only: true,
        is_mandatory: false,
        point_value: 0,
        points_from: null,
        attendance: { calendarOnly: true, everyone: 'optional', roles: {} },
      },
    });
  });
});
