import {
  newEventAudience,
  olderEventAudience,
} from '#test/helpers/event-audience.fixture';
import type { Meeting } from '#domain/entities/meeting.entity';
import type { Event } from '#domain/entities/event.entity';
import type { MinutesRosterMember } from '#domain/utils/minutes-sources';
import { CARRIED_HEADING } from '#domain/utils/minutes-context';
import {
  MeetingDraftContextService,
  audienceCarries,
} from './meeting-draft-context.service';
import type { MeetingService } from './meeting.service';
import type { EventService } from './event.service';
import type { IAiSuggestionRepository } from '#domain/repositories/ai-suggestion.repository.interface';
import type { AiSuggestion } from '#domain/entities/ai-suggestion.entity';
import { actionItemKey } from '#domain/utils/minutes-task-proposals';
import type { IMeetingActionItemTaskRepository } from '#domain/repositories/meeting-action-item-task.repository.interface';
import type { MeetingActionItemTaskLink } from '#domain/entities/meeting-action-item-task.entity';
import type { IMeetingActionItemMessageRepository } from '#domain/repositories/meeting-action-item-message.repository.interface';
import type { RbacService } from './rbac.service';
import { SystemPermissions } from '#domain/constants/permissions';
import { NotFoundError } from '#domain/errors/domain-error';

const CHAPTER = 'ch-1';
const FORMAL_FROM = {
  meeting_id: '0a000000-0000-4000-8000-0000000005a1',
  start_time: '2026-11-03T00:00:00.000Z',
  times: 1,
};
const SECRETARY = 'u-secretary';
const PRIYA = '0a000000-0000-4000-8000-00000000000b';

const event = (id: string, overrides: Partial<Event> = {}): Event =>
  ({
    id,
    chapter_id: CHAPTER,
    name: 'Chapter meeting',
    start_time: '2026-11-10T00:00:00.000Z',
    parent_event_id: 'series-1',
    required_role_ids: [],
    optional_role_ids: [],
    excluded_role_ids: [],
    others_invited: null,
    agenda: [],
    ...overrides,
  }) as Event;

const minutes = (
  id: string,
  eventId: string | null,
  date: string,
  overrides: Partial<Meeting> = {},
): Meeting => ({
  id,
  chapter_id: CHAPTER,
  event_id: eventId,
  event_name: 'Chapter meeting',
  event_start_time: `${date}T00:00:00.000Z`,
  meeting_type: 'chapter',
  other_label: null,
  status: 'posted',
  content: {
    officer_reports: `Treasurer: report for ${id}`,
    discussion_log: `Topic of ${id}\n- a point`,
    action_items: [
      { text: `Do the thing from ${id}`, owner_user_id: PRIYA, due_date: null },
    ],
  },
  created_by: SECRETARY,
  updated_by: SECRETARY,
  posted_by: SECRETARY,
  posted_at: null,
  created_at: '2026-11-01T00:00:00.000Z',
  updated_at: '2026-11-01T00:00:00.000Z',
  readers_added: null,
  transcript: null,
  ...overrides,
});

const ROSTER: MinutesRosterMember[] = [
  {
    userId: PRIYA,
    name: 'Priya Natarajan',
    roles: ['Treasurer'],
    checkedIn: true,
  },
];

const TONIGHT = minutes('tonight', 'evt-tonight', '2026-11-10', {
  status: 'draft',
  content: {},
});

function setup(options: {
  earlier: Meeting[];
  events: Event[];
  tonight?: Event | null;
  /** Suggested tasks by the minutes they came from. */
  suggested?: Record<string, Partial<AiSuggestion>[]>;
  /** Change log records by suggestion id. */
  records?: Record<
    string,
    {
      decision: 'accepted' | 'dismissed';
      fields?: Record<string, unknown>;
      reason?: string | null;
    }
  >;
  /** Tasks made from the minutes' items, by the minutes. */
  links?: Record<string, Partial<MeetingActionItemTaskLink>[]>;
  suggestionsFail?: boolean;
  /** Action items sent as messages, by the minutes (#6693). */
  sentMessages?: Record<
    string,
    { item_key: string; message_id: string | null }[]
  >;
  /** Whether the member drafting may manage tasks; yes unless said. */
  managesTasks?: boolean;
}) {
  const meetings = {
    listPostedBefore: jest.fn().mockResolvedValue(options.earlier),
  };
  const tonight =
    options.tonight === undefined
      ? event('evt-tonight', {
          agenda: [
            { id: 'a1', text: 'Treasurer report', done: false },
            { id: 'a2', text: '  ', done: false },
            {
              id: 'a3',
              text: 'Formal',
              done: false,
              tabled_from: FORMAL_FROM,
            },
          ],
        })
      : options.tonight;
  const events = {
    findById: jest.fn(() =>
      tonight
        ? Promise.resolve(tonight)
        : Promise.reject(new NotFoundError('Event not found')),
    ),
    findVisibleByIds: jest.fn((ids: string[]) =>
      Promise.resolve(options.events.filter((e) => ids.includes(e.id))),
    ),
  };
  const suggestions = {
    listKeyedForSource: jest.fn(
      (chapter: string, source: { type: string; id: string }) =>
        options.suggestionsFail
          ? Promise.reject(new Error('read failed'))
          : Promise.resolve(
              chapter === CHAPTER ? (options.suggested?.[source.id] ?? []) : [],
            ),
    ),
    listChangeCodes: jest.fn((chapter: string, ids: readonly string[]) =>
      Promise.resolve(
        ids
          .filter((id) => chapter === CHAPTER && options.records?.[id])
          .map((id) => ({
            suggestion_id: id,
            decision: options.records![id].decision,
            fields: options.records![id].fields ?? {},
            reason: options.records![id].reason ?? null,
          })),
      ),
    ),
  };
  const itemTasks = {
    listForMeeting: jest.fn((chapter: string, meetingId: string) =>
      Promise.resolve(
        chapter === CHAPTER ? (options.links?.[meetingId] ?? []) : [],
      ),
    ),
  };
  const itemMessages = {
    listForMeeting: jest.fn((chapter: string, meetingId: string) =>
      Promise.resolve(
        chapter === CHAPTER ? (options.sentMessages?.[meetingId] ?? []) : [],
      ),
    ),
  };
  const rbac = {
    memberHasAnyPermission: jest.fn(() =>
      Promise.resolve(options.managesTasks ?? true),
    ),
  };
  const service = new MeetingDraftContextService(
    meetings as unknown as MeetingService,
    events as unknown as EventService,
    suggestions as unknown as IAiSuggestionRepository,
    itemTasks as unknown as IMeetingActionItemTaskRepository,
    rbac as unknown as RbacService,
    itemMessages as unknown as IMeetingActionItemMessageRepository,
  );
  return {
    service,
    meetings,
    events,
    suggestions,
    itemTasks,
    itemMessages,
    rbac,
  };
}

describe('MeetingDraftContextService (#5477)', () => {
  it('hands the draft the agenda as an outline (#6478)', async () => {
    const { service } = setup({
      earlier: [],
      events: [],
      tonight: event('evt-tonight', {
        agenda: [
          { id: 'n1', text: 'Venue', done: false, section: 'new_business' },
          { id: 'a1', text: 'Budget', done: false },
          { id: 'a2', text: 'Line items', done: false, indented: true },
          { id: 'a3', text: 'Rush', done: false, tabled: true },
        ],
      }),
    });
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    expect(context.agenda).toEqual([
      { text: 'Budget', tabledFrom: null },
      { text: 'Line items', tabledFrom: null, subItem: true },
      { text: 'Rush', tabledFrom: null, tabledOnAgenda: true },
      { text: 'Venue', tabledFrom: null, newBusiness: true },
    ]);
  });

  it('reads as the drafting officer: their read rule, their view of the events', async () => {
    const { service, meetings, events } = setup({
      earlier: [minutes('m1', 'evt-1', '2026-11-03')],
      events: [event('evt-1')],
    });
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );

    expect(meetings.listPostedBefore).toHaveBeenCalledWith(
      CHAPTER,
      SECRETARY,
      TONIGHT.event_start_time,
      'chapter',
      expect.any(Number),
    );
    expect(events.findById).toHaveBeenCalledWith(
      'evt-tonight',
      CHAPTER,
      SECRETARY,
    );
    expect(events.findVisibleByIds).toHaveBeenCalledWith(
      ['evt-1'],
      CHAPTER,
      SECRETARY,
    );
    // An item added from an earlier Tabled list carries where it came
    // from (#5534), so a draft that tables it again keeps its first date.
    expect(context.agenda).toEqual([
      { text: 'Treasurer report', tabledFrom: null },
      { text: 'Formal', tabledFrom: FORMAL_FROM },
    ]);
    expect(context.background).toEqual({
      meetings: [
        {
          startTime: '2026-11-03T00:00:00.000Z',
          name: 'Chapter meeting',
          sameSeries: true,
          reports: ['Treasurer'],
          topics: ['Topic of m1'],
        },
      ],
      carried: [
        {
          id: 'F1',
          text: 'Do the thing from m1',
          ownerUserId: PRIYA,
          ownerName: 'Priya Natarajan',
          dueDate: null,
          fromStartTime: '2026-11-03T00:00:00.000Z',
        },
      ],
      standingReports: [
        {
          id: 'R1',
          office: 'Treasurer',
          lastStartTime: '2026-11-03T00:00:00.000Z',
        },
      ],
    });
  });

  it('never carries minutes the officer can’t read, or whose event they can’t see', async () => {
    // `listPostedBefore` already left out what the read rule hides; an event
    // the officer no longer sees leaves its minutes out too.
    const { service } = setup({
      earlier: [minutes('m-hidden-event', 'evt-gone', '2026-11-03')],
      events: [],
    });
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    expect(context.background).toBeUndefined();
  });

  it('reads only the same type, never Standards, and never another audience', async () => {
    const { service } = setup({
      earlier: [
        minutes('exec', 'evt-exec', '2026-11-08', { meeting_type: 'exec' }),
        minutes('standards', 'evt-std', '2026-11-07', {
          meeting_type: 'standards' as never,
        }),
        minutes('officers-only', 'evt-off', '2026-11-06'),
        minutes('no-event', null, '2026-11-05'),
        minutes('ok', 'evt-ok', '2026-11-04'),
      ],
      events: [
        event('evt-exec'),
        event('evt-std'),
        event('evt-off', {
          required_role_ids: ['r-officer'],
          others_invited: false,
        }),
        event('evt-ok'),
      ],
    });
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    expect(
      context.background?.meetings.map((m) => m.startTime.slice(0, 10)),
    ).toEqual(['2026-11-04']);
    expect(context.background?.carried[0].text).toBe('Do the thing from ok');
  });

  it('prefers the same series, then the newest of the rest, three at most', async () => {
    const { service } = setup({
      earlier: [
        minutes('other-1', 'evt-o1', '2026-11-08'),
        minutes('series-1', 'evt-s1', '2026-11-03'),
        minutes('other-2', 'evt-o2', '2026-11-02'),
        minutes('series-2', 'evt-s2', '2026-10-27'),
      ],
      events: [
        event('evt-o1', { parent_event_id: null }),
        event('evt-s1'),
        event('evt-o2', { parent_event_id: 'series-2' }),
        event('evt-s2'),
      ],
    });
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    expect(
      context.background?.meetings.map((m) => m.startTime.slice(0, 10)),
    ).toEqual(['2026-11-03', '2026-10-27', '2026-11-08']);
    // Last meeting is the series' newest, not the newest of any kind.
    expect(context.background?.carried[0].text).toBe(
      'Do the thing from series-1',
    );
  });

  it('reads nothing when tonight’s event is gone or hidden from the officer', async () => {
    const { service, meetings } = setup({
      earlier: [minutes('m1', 'evt-1', '2026-11-03')],
      events: [event('evt-1')],
      tonight: null,
    });
    expect(
      await service.contextFor(CHAPTER, TONIGHT, SECRETARY, ROSTER),
    ).toEqual({
      agenda: [],
    });
    expect(meetings.listPostedBefore).not.toHaveBeenCalled();
    expect(
      await service.contextFor(
        CHAPTER,
        { ...TONIGHT, event_id: null },
        SECRETARY,
        ROSTER,
      ),
    ).toEqual({ agenda: [] });
  });

  // Agenda items and past minutes are shared between meetings by this, so a
  // meeting whose minutes some members can't open never lends them (#8816).
  describe('between a meeting everyone could see and one that leaves members out', () => {
    const made = event('new', newEventAudience());
    const older = event('older', olderEventAudience());

    it('carries on from one new meeting to the next', () => {
      expect(audienceCarries(made, event('next', newEventAudience()))).toBe(
        true,
      );
    });

    it('carries on from the last meeting before the switches', () => {
      expect(audienceCarries(older, made)).toBe(true);
    });

    it('never shows what a meeting left members out of to those members', () => {
      expect(audienceCarries(made, older)).toBe(false);
      // Members with no base role count on their own, the roles held equal.
      expect(
        audienceCarries(
          made,
          event('b', { ...newEventAudience(), no_base_role: 'optional' }),
        ),
      ).toBe(false);
    });

    it('keeps a chapter meeting out of one for some roles, or that others must come to', () => {
      expect(
        audienceCarries(
          older,
          event('exec', {
            others_invited: false,
            optional_role_ids: ['officers'],
          }),
        ),
      ).toBe(false);
      expect(
        audienceCarries(
          older,
          event('b', {
            ...newEventAudience(),
            required_role_ids: ['officers'],
            others_invited: true,
          }),
        ),
      ).toBe(false);
    });
  });

  it('compares audiences by rule, not by order', () => {
    expect(
      audienceCarries(
        event('a', { required_role_ids: ['x', 'y'] }),
        event('b', { required_role_ids: ['y', 'x'] }),
      ),
    ).toBe(true);
    // No answer stored for everyone else reads as the rule's default.
    expect(
      audienceCarries(event('a'), event('b', { others_invited: true })),
    ).toBe(true);
    // Each role list counts on its own, everyone else's rule held equal.
    const closed = { others_invited: false };
    expect(
      audienceCarries(
        event('b', { excluded_role_ids: ['pledge'] }),
        event('a'),
      ),
    ).toBe(false);
    expect(
      audienceCarries(
        event('a', { ...closed, required_role_ids: ['officers'] }),
        event('b', { ...closed, required_role_ids: ['officers', 'chairs'] }),
      ),
    ).toBe(false);
    expect(
      audienceCarries(
        event('a', { ...closed, optional_role_ids: ['officers'] }),
        event('b', { ...closed, optional_role_ids: ['officers', 'chairs'] }),
      ),
    ).toBe(false);
  });

  it('never carries minutes of a narrower audience, even with the same rule for everyone else', async () => {
    const closed = { others_invited: false };
    const { service } = setup({
      earlier: [
        minutes('officers', 'evt-officers', '2026-11-06'),
        minutes('same', 'evt-same', '2026-11-04'),
      ],
      events: [
        event('evt-officers', { ...closed, optional_role_ids: ['officers'] }),
        event('evt-same', {
          ...closed,
          optional_role_ids: ['officers', 'chairs'],
        }),
      ],
      tonight: event('evt-tonight', {
        ...closed,
        optional_role_ids: ['chairs', 'officers'],
      }),
    });
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    expect(context.background?.carried.map((item) => item.text)).toEqual([
      'Do the thing from same',
    ]);
  });

  it('reads an Other meeting\u2019s earlier minutes only under the same label', async () => {
    const other = (label: string) => ({
      meeting_type: 'other' as const,
      other_label: label,
    });
    const { service } = setup({
      earlier: [
        minutes('alumni', 'evt-a', '2026-11-06', other('Alumni board')),
        minutes('housing', 'evt-h', '2026-11-04', other('housing corp ')),
      ],
      events: [event('evt-a'), event('evt-h')],
    });
    const context = await service.contextFor(
      CHAPTER,
      { ...TONIGHT, ...other('Housing Corp') },
      SECRETARY,
      ROSTER,
    );
    expect(context.background?.carried.map((item) => item.text)).toEqual([
      'Do the thing from housing',
    ]);
  });

  it('reads an unlabeled Other meeting\u2019s earlier minutes only from its own series', async () => {
    const unlabeled = { meeting_type: 'other' as const, other_label: null };
    const { service } = setup({
      earlier: [
        minutes('elsewhere', 'evt-e', '2026-11-06', unlabeled),
        minutes('series', 'evt-s', '2026-11-03', unlabeled),
      ],
      events: [event('evt-e', { parent_event_id: 'series-2' }), event('evt-s')],
    });
    const context = await service.contextFor(
      CHAPTER,
      { ...TONIGHT, ...unlabeled },
      SECRETARY,
      ROSTER,
    );
    expect(context.background?.meetings).toHaveLength(1);
    expect(context.background?.carried.map((item) => item.text)).toEqual([
      'Do the thing from series',
    ]);
  });

  it('keeps a series\u2019 history when it is now filed as unlabeled Other', async () => {
    const unlabeled = { meeting_type: 'other' as const, other_label: null };
    const { service, meetings } = setup({
      // Filed as Chapter before names stopped guessing Chapter.
      earlier: [minutes('chapter-filed', 'evt-c', '2026-11-03')],
      events: [event('evt-c')],
    });
    const context = await service.contextFor(
      CHAPTER,
      { ...TONIGHT, ...unlabeled },
      SECRETARY,
      ROSTER,
    );
    expect(meetings.listPostedBefore.mock.calls[0][3]).toBeNull();
    expect(context.background?.carried.map((item) => item.text)).toEqual([
      'Do the thing from chapter-filed',
    ]);
  });

  it('reads a labeled Other meeting\u2019s earlier minutes from any series', async () => {
    const housing = { meeting_type: 'other' as const, other_label: 'Housing' };
    const { service } = setup({
      earlier: [minutes('housing', 'evt-h', '2026-11-04', housing)],
      events: [event('evt-h', { parent_event_id: 'series-2' })],
    });
    const context = await service.contextFor(
      CHAPTER,
      { ...TONIGHT, ...housing },
      SECRETARY,
      ROSTER,
    );
    expect(context.background?.carried.map((item) => item.text)).toEqual([
      'Do the thing from housing',
    ]);
  });

  it('reads nothing for a one-off unlabeled Other meeting', async () => {
    const unlabeled = { meeting_type: 'other' as const, other_label: null };
    const { service } = setup({
      earlier: [minutes('elsewhere', 'evt-e', '2026-11-06', unlabeled)],
      events: [event('evt-e', { parent_event_id: null })],
      tonight: event('evt-tonight', { parent_event_id: null }),
    });
    const context = await service.contextFor(
      CHAPTER,
      { ...TONIGHT, ...unlabeled },
      SECRETARY,
      ROSTER,
    );
    expect(context.background).toBeUndefined();
  });

  it('carries an item for several members by their names, and one for everyone invited as that (#6631)', async () => {
    const SAM = '0a000000-0000-4000-8000-00000000000c';
    const GONE = '0a000000-0000-4000-8000-00000000000d';
    const { service } = setup({
      earlier: [
        minutes('m1', 'evt-1', '2026-11-03', {
          content: {
            action_items: [
              {
                text: 'Book the hall',
                owner_user_id: null,
                assignee_ids: [PRIYA, GONE, SAM],
                due_date: null,
              },
              {
                text: 'Bring a canned good',
                owner_user_id: null,
                audience: 'invited',
                due_date: null,
              },
              { text: 'Order shirts', owner_user_id: PRIYA, due_date: null },
            ],
          },
        }),
      ],
      events: [event('evt-1')],
    });
    const context = await service.contextFor(CHAPTER, TONIGHT, SECRETARY, [
      ...ROSTER,
      { userId: SAM, name: 'Sam Lee', roles: [], checkedIn: true },
    ]);
    expect(
      context.background?.carried.map(
        ({ text, ownerUserId, ownerName, ownerNames, forInvited }) => ({
          text,
          ownerUserId,
          ownerName,
          ownerNames,
          forInvited,
        }),
      ),
    ).toEqual([
      {
        text: 'Book the hall',
        ownerUserId: null,
        ownerName: null,
        // A member who has left the chapter is not on the roster to name.
        ownerNames: ['Priya Natarajan', 'Sam Lee'],
        forInvited: undefined,
      },
      {
        text: 'Bring a canned good',
        ownerUserId: null,
        ownerName: null,
        ownerNames: undefined,
        forInvited: true,
      },
      {
        text: 'Order shirts',
        ownerUserId: PRIYA,
        ownerName: 'Priya Natarajan',
        ownerNames: undefined,
        forInvited: undefined,
      },
    ]);
  });

  it('leaves out an item sent as a message at posting, keeps one whose send failed (#6693)', async () => {
    const told = 'Tell Sam Rivera the retreat moved to Saturday';
    const unrecorded = 'Tell Jordan Lee the dues deadline';
    const last = minutes('m-last', 'evt-last', '2026-11-03', {
      content: {
        // Carried in from the meeting before, and told this time: it goes
        // from Old business too.
        old_business: `- ${told} (Priya Natarajan): still open, carried over.`,
        action_items: [
          { text: told, owner_user_id: PRIYA, due_date: null },
          { text: unrecorded, owner_user_id: PRIYA, due_date: null },
          // Its send failed, so its claim was given back: no row.
          {
            text: 'Tell the chapter about rides',
            owner_user_id: PRIYA,
            due_date: null,
          },
          { text: 'Book the hall', owner_user_id: PRIYA, due_date: null },
        ],
      },
    });
    const { service, itemMessages } = setup({
      earlier: [last],
      events: [event('evt-last', { start_time: '2026-11-03T00:00:00.000Z' })],
      sentMessages: {
        'm-last': [
          { item_key: actionItemKey(told), message_id: 'msg-1' },
          // Delivered but not recorded, or its message deleted since: told.
          { item_key: actionItemKey(unrecorded), message_id: null },
        ],
      },
    });
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    expect(itemMessages.listForMeeting).toHaveBeenCalledWith(CHAPTER, 'm-last');
    expect(context.background?.carried.map((item) => item.text)).toEqual([
      'Tell the chapter about rides',
      'Book the hall',
    ]);
  });

  it('carries every item when the sent messages cannot be read (#6693)', async () => {
    const last = minutes('m-last', 'evt-last', '2026-11-03');
    const { service, itemMessages } = setup({
      earlier: [last],
      events: [event('evt-last', { start_time: '2026-11-03T00:00:00.000Z' })],
    });
    itemMessages.listForMeeting.mockRejectedValueOnce(new Error('read failed'));
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    expect(context.background?.carried.map((item) => item.text)).toEqual([
      'Do the thing from m-last',
    ]);
  });

  it('carries again what last meeting carried over and left open', async () => {
    const { service } = setup({
      earlier: [
        minutes('m2', 'evt-2', '2026-11-03', {
          content: {
            action_items: [
              { text: 'Book the DJ', owner_user_id: null, due_date: null },
            ],
            discussion_log: [
              'Formal',
              '- DJ approved',
              '',
              CARRIED_HEADING,
              '- Order the washer (Priya Natarajan): still open, carried over.',
              '- Reserve the bus: not mentioned tonight, confirm before posting.',
              '- Pay the deposit: reported done tonight.',
              // Frapp's line, carried twice: once is enough.
              '- Book the DJ: not mentioned tonight, confirm before posting.',
            ].join('\n'),
          },
        }),
      ],
      events: [event('evt-2')],
    });
    const context = await service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    expect(
      context.background?.carried.map((item) => [item.text, item.ownerUserId]),
    ).toEqual([
      ['Book the DJ', null],
      ['Order the washer', PRIYA],
      ['Reserve the bus', null],
    ]);
    // The carried block is not an earlier topic.
    expect(context.background?.meetings[0].topics).toEqual(['Formal']);
  });
});

describe('MeetingDraftContextService task outcomes (#6492)', () => {
  const ITEMS = [
    {
      text: 'Book the bus for the formal',
      owner_user_id: PRIYA,
      due_date: null,
    },
    {
      text: 'Everyone pay dues by Friday',
      owner_user_id: null,
      due_date: null,
    },
    { text: 'Email the alumni list', owner_user_id: PRIYA, due_date: null },
    { text: 'Order the composite', owner_user_id: null, due_date: null },
    { text: 'Still waiting on this one', owner_user_id: null, due_date: null },
    {
      text: 'Call the venue about parking',
      owner_user_id: PRIYA,
      due_date: null,
    },
    { text: 'Print the new bylaws', owner_user_id: null, due_date: null },
  ];
  const last = minutes('m-last', 'evt-last', '2026-11-03', {
    content: { action_items: ITEMS },
  });
  const suggestion = (
    id: string,
    text: string,
    status: AiSuggestion['status'],
  ): Partial<AiSuggestion> => ({
    id,
    status,
    dedupe_key: actionItemKey(text),
  });
  const outcomesFor = async (options: Parameters<typeof setup>[0]) => {
    const parts = setup(options);
    const context = await parts.service.contextFor(
      CHAPTER,
      TONIGHT,
      SECRETARY,
      ROSTER,
    );
    return { ...parts, outcomes: context.background?.taskOutcomes, context };
  };

  it('lists what officers did with each suggested task, codes only', async () => {
    const { outcomes, suggestions, rbac } = await outcomesFor({
      earlier: [last],
      events: [event('evt-last')],
      suggested: {
        'm-last': [
          suggestion('s1', 'Book the bus for the formal', 'accepted'),
          // Tidied after posting: still the same item.
          suggestion('s2', 'everyone pay dues by friday.', 'dismissed'),
          suggestion('s3', 'Email the alumni list', 'accepted'),
          suggestion('s4', 'Order the composite', 'accepted'),
          suggestion('s5', 'Still waiting on this one', 'pending'),
          suggestion('s6', 'Call the venue about parking', 'accepted'),
          suggestion('s7', 'Print the new bylaws', 'accepted'),
        ],
      },
      records: {
        s1: {
          decision: 'accepted',
          fields: {
            title: { verdict: 'changed' },
            assignee_ids: { verdict: 'kept' },
          },
        },
        s2: { decision: 'dismissed' },
        s3: {
          decision: 'accepted',
          fields: {
            title: { verdict: 'kept' },
            assignee_ids: { verdict: 'changed' },
          },
        },
        // The minutes named nobody: overriding Frapp's guess is not the
        // minutes being wrong.
        s4: {
          decision: 'accepted',
          fields: { assignee_ids: { verdict: 'changed', guessed: true } },
        },
        // The owner the minutes named was taken off: someone else does it.
        s6: {
          decision: 'accepted',
          fields: { assignee_ids: { verdict: 'removed' } },
        },
        // The minutes named nobody and the officer picked someone: the
        // minutes weren't wrong either.
        s7: {
          decision: 'accepted',
          fields: { assignee_ids: { verdict: 'added' } },
        },
      },
    });
    expect(outcomes).toEqual([
      {
        text: 'Book the bus for the formal',
        outcome: 'task',
        reworded: true,
        reassigned: false,
      },
      {
        text: 'Everyone pay dues by Friday',
        outcome: 'dismissed',
        reworded: false,
        reassigned: false,
      },
      {
        text: 'Email the alumni list',
        outcome: 'task',
        reworded: false,
        reassigned: true,
      },
      {
        text: 'Order the composite',
        outcome: 'task',
        reworded: false,
        reassigned: false,
      },
      {
        text: 'Call the venue about parking',
        outcome: 'task',
        reworded: false,
        reassigned: true,
      },
      {
        text: 'Print the new bylaws',
        outcome: 'task',
        reworded: false,
        reassigned: false,
      },
    ]);
    // Only decided suggestions' records are read, in this chapter.
    expect(suggestions.listChangeCodes).toHaveBeenCalledWith(CHAPTER, [
      's1',
      's2',
      's3',
      's4',
      's6',
      's7',
    ]);
    expect(rbac.memberHasAnyPermission).toHaveBeenCalledWith(
      CHAPTER,
      SECRETARY,
      [SystemPermissions.TASKS_MANAGE],
    );
  });

  it('says nothing of a decision whose record is gone (a No, 90 days)', async () => {
    const { outcomes } = await outcomesFor({
      earlier: [last],
      events: [event('evt-last')],
      suggested: {
        'm-last': [
          suggestion('s1', 'Book the bus for the formal', 'accepted'),
          suggestion('s2', 'Everyone pay dues by Friday', 'dismissed'),
        ],
      },
      records: {},
    });
    expect(outcomes).toBeUndefined();
  });

  it('leaves out dismissals that say nothing of whether it was a task', async () => {
    const { outcomes } = await outcomesFor({
      earlier: [last],
      events: [event('evt-last')],
      suggested: {
        'm-last': [
          suggestion('s1', 'Book the bus for the formal', 'dismissed'),
          suggestion('s2', 'Everyone pay dues by Friday', 'dismissed'),
          suggestion('s3', 'Email the alumni list', 'dismissed'),
          suggestion('s4', 'Order the composite', 'dismissed'),
          suggestion('s6', 'Call the venue about parking', 'dismissed'),
        ],
      },
      records: {
        s1: { decision: 'dismissed', reason: 'to_agenda' },
        s2: { decision: 'dismissed', reason: 'not_a_task' },
        s3: { decision: 'dismissed', reason: 'already_done' },
        s4: { decision: 'dismissed', reason: 'already_doing' },
        s6: { decision: 'dismissed', reason: 'wrong_details' },
      },
    });
    expect(outcomes).toEqual([
      {
        text: 'Everyone pay dues by Friday',
        outcome: 'dismissed',
        reworded: false,
        reassigned: false,
      },
      // The job was over by the time it was suggested, which is not the same
      // as never having been one (Paul, 2026-12-28).
      {
        text: 'Email the alumni list',
        outcome: 'already_done',
        reworded: false,
        reassigned: false,
      },
    ]);
  });

  it('counts a task made from the minutes as made, whatever its suggestion says', async () => {
    const { outcomes } = await outcomesFor({
      earlier: [last],
      events: [event('evt-last')],
      suggested: {
        'm-last': [
          suggestion('s1', 'Book the bus for the formal', 'dismissed'),
        ],
      },
      records: { s1: { decision: 'dismissed' } },
      links: {
        'm-last': [
          {
            item_key: actionItemKey('Book the bus for the formal'),
            task_id: 'task-1',
            task_group_id: null,
          },
          // Made for several people, the copy it was made with since gone.
          {
            item_key: actionItemKey('Order the composite'),
            task_id: null,
            task_group_id: 'group-1',
          },
          // A claim whose task is still being made, or is gone with no group.
          {
            item_key: actionItemKey('Email the alumni list'),
            task_id: null,
            task_group_id: null,
          },
        ],
      },
    });
    expect(outcomes).toEqual([
      {
        text: 'Book the bus for the formal',
        outcome: 'task',
        reworded: false,
        reassigned: false,
      },
      {
        text: 'Order the composite',
        outcome: 'task',
        reworded: false,
        reassigned: false,
      },
    ]);
  });

  it('gives none to a member who may not manage tasks', async () => {
    const { outcomes, suggestions } = await outcomesFor({
      earlier: [last],
      events: [event('evt-last')],
      suggested: {
        'm-last': [suggestion('s1', 'Book the bus for the formal', 'accepted')],
      },
      records: { s1: { decision: 'accepted' } },
      managesTasks: false,
    });
    expect(outcomes).toBeUndefined();
    expect(suggestions.listKeyedForSource).not.toHaveBeenCalled();
  });

  it('reads the newest meeting first and lists each item once', async () => {
    // Tonight's series comes first in the background, but an older meeting
    // of it doesn't speak over a newer one of another series.
    const older = minutes('m-older', 'evt-older', '2026-10-27', {
      content: {
        action_items: [
          {
            text: 'Book the bus for the formal',
            owner_user_id: null,
            due_date: null,
          },
        ],
      },
    });
    const newer = minutes('m-newer', 'evt-newer', '2026-11-03', {
      content: {
        action_items: [
          {
            text: 'Book the bus for the formal',
            owner_user_id: null,
            due_date: null,
          },
          {
            text: 'Book the bus for the formal!',
            owner_user_id: null,
            due_date: null,
          },
        ],
      },
    });
    const { outcomes } = await outcomesFor({
      earlier: [newer, older],
      events: [
        event('evt-older'),
        event('evt-newer', { parent_event_id: 'series-2' }),
      ],
      suggested: {
        'm-older': [
          suggestion('s-old', 'Book the bus for the formal', 'accepted'),
        ],
        'm-newer': [
          suggestion('s-new', 'Book the bus for the formal', 'dismissed'),
        ],
      },
      records: {
        's-old': { decision: 'accepted' },
        's-new': { decision: 'dismissed' },
      },
    });
    expect(outcomes).toEqual([
      {
        text: 'Book the bus for the formal',
        outcome: 'dismissed',
        reworded: false,
        reassigned: false,
      },
    ]);
  });

  it('keeps the background when the suggestions cannot be read', async () => {
    const { outcomes, context } = await outcomesFor({
      earlier: [last],
      events: [event('evt-last')],
      suggestionsFail: true,
    });
    expect(context.background?.meetings).toHaveLength(1);
    expect(outcomes).toBeUndefined();
  });

  it('keeps at most ten of each kind, each counted apart', async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      text: `Item number ${i}`,
      owner_user_id: null,
      due_date: null,
    }));
    const { outcomes } = await outcomesFor({
      earlier: [
        minutes('m-many', 'evt-many', '2026-11-03', {
          content: { action_items: many },
        }),
      ],
      events: [event('evt-many')],
      suggested: {
        'm-many': many.map((item, i) =>
          suggestion(`s${i}`, item.text, i < 11 ? 'dismissed' : 'accepted'),
        ),
      },
      records: Object.fromEntries(
        many.map((_, i) => [
          `s${i}`,
          { decision: i < 11 ? ('dismissed' as const) : ('accepted' as const) },
        ]),
      ),
    });
    expect(outcomes?.filter((o) => o.outcome === 'dismissed')).toHaveLength(10);
    expect(outcomes?.filter((o) => o.outcome === 'task')).toHaveLength(3);
  });
});
