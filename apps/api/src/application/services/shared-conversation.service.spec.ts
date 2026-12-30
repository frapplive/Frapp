import type {
  ChatFindableSetting,
  ReceivedSharedRequestRow,
  SentSharedRequestRow,
  SharedConversationRow,
  SharedDmRow,
  SharedFinderState,
  SharedGroupRow,
} from '#domain/entities/shared-conversation.entity';
import { unnamedGroupDmName } from '@repo/validation';
import { NotFoundError } from '#domain/errors/domain-error';
import {
  SharedConversationService,
  type SharedConversationListView,
} from './shared-conversation.service';

const CHAPTER = 'chapter-1';
const COUNCIL = 'council-1';
const ME = 'user-1';

const row = (
  over: Partial<SharedConversationRow> = {},
): SharedConversationRow => ({
  channel_id: 'presidents',
  council_id: COUNCIL,
  type: 'COUNCIL_JOB',
  council_job: 'president',
  name: 'presidents',
  speaks_for_council: false,
  since: null,
  officers: 17,
  council_officers: 2,
  chapters: 16,
  unread_count: 3,
  mention_count: 1,
  last_read_at: '2026-12-20T00:00:00Z',
  first_unread_at: '2026-12-21T00:00:00Z',
  latest: null,
  council_name: `The ${over.council_id ?? COUNCIL}`,
  council_branding: { primary: '#112233', secret: 'raw branding' },
  ...over,
});
const announcements = row({
  channel_id: 'announcements',
  type: 'COUNCIL_ANNOUNCEMENTS',
  council_job: null,
  name: 'announcements',
});

const direct = (over: Partial<SharedDmRow> = {}): SharedDmRow => ({
  channel_id: 'direct-1',
  started_at: '2026-12-20T00:00:00Z',
  user_id: 'user-2',
  name: 'Jordan Lee',
  avatar_url: 'profiles/user-2/a.jpg',
  chapter_id: 'chapter-2',
  chapter_name: 'Beta',
  chapter_kind: 'chapter',
  branding: { primary: '#112233', secret: 'raw branding' },
  title: 'Archon',
  closed: false,
  texts_left: null,
  they_wrote: true,
  hidden: false,
  unread_count: 2,
  mention_count: 0,
  last_read_at: null,
  first_unread_at: null,
  latest: null,
  request_id: null,
  ...over,
});
const inGroup = (user_id: string, name: string, chapter_id: string) => ({
  user_id,
  name,
  avatar_url: `profiles/${user_id}/a.jpg`,
  chapter_id,
});
const groupRow = (over: Partial<SharedGroupRow> = {}): SharedGroupRow => ({
  channel_id: 'group-1',
  started_at: '2026-12-20T00:00:00Z',
  name: 'Formal',
  people: [
    inGroup('user-2', 'Jordan Lee', 'chapter-2'),
    inGroup('user-3', 'Sam Ortiz', CHAPTER),
  ],
  chapters: [
    {
      id: CHAPTER,
      name: 'Alpha',
      kind: 'chapter',
      branding: { primary: '#112233', secret: 'raw branding' },
    },
    { id: 'chapter-2', name: 'Beta', kind: 'chapter', branding: null },
  ],
  closed: false,
  texts_left: null,
  unread_count: 2,
  mention_count: 1,
  last_read_at: null,
  first_unread_at: null,
  latest: null,
  ...over,
});
const sent = (
  over: Partial<SentSharedRequestRow> = {},
): SentSharedRequestRow => ({
  id: 'request-1',
  user_id: 'user-2',
  name: 'Jordan Lee',
  avatar_url: 'profiles/user-2/a.jpg',
  title: 'Archon',
  chapter_id: 'chapter-2',
  chapter_name: 'Beta',
  chapter_kind: 'chapter',
  branding: { primary: '#112233', secret: 'raw branding' },
  words: 'Joint philanthropy?',
  sent_at: '2026-12-28T00:00:00Z',
  ...over,
});
const target = { user_id: 'user-2', chapter_id: 'chapter-2' };
const OFFERED: ChatFindableSetting = {
  offered: true,
  findable: false,
  schools: ['NS'],
  officer: true,
};
const NOT_OFFERED: ChatFindableSetting = {
  offered: false,
  findable: false,
  schools: [],
  officer: false,
};
const OFF = { on: false, schools: ['NS'], officer: true };
const ON = { ...OFF, on: true };

function setup(
  rows: SharedConversationRow[],
  directs: SharedDmRow[] = [],
  requests: {
    received?: ReceivedSharedRequestRow[];
    sent?: SentSharedRequestRow[];
  } = {},
  groups: SharedGroupRow[] = [],
) {
  const shared = {
    findForPerson: jest.fn().mockResolvedValue(rows),
    findDirects: jest.fn().mockResolvedValue(directs),
    findGroups: jest.fn().mockResolvedValue(groups),
    startGroup: jest.fn(),
    findRequestsReceived: jest.fn().mockResolvedValue(requests.received ?? []),
    findRequestsSent: jest.fn().mockResolvedValue(requests.sent ?? []),
    finderState: jest.fn().mockResolvedValue('open'),
    findFindableSetting: jest.fn().mockResolvedValue(NOT_OFFERED),
    findChaptersInReach: jest.fn(),
    startDirect: jest.fn(),
    findStop: jest.fn().mockResolvedValue(null),
    findPeople: jest.fn(),
  };
  const access = { assertChannelAccess: jest.fn() };
  const preferences = {
    findPreferencesForUser: jest.fn().mockResolvedValue([]),
  };
  const rbac = { memberHasAnyPermission: jest.fn().mockResolvedValue(true) };
  const photos = {
    signRows: jest.fn((people: object[], ownerOf: (row: object) => string) =>
      Promise.resolve(
        people.map((p) => ({ ...p, avatar_url: `signed:${ownerOf(p)}` })),
      ),
    ),
  };
  const analytics = { trackForChapter: jest.fn().mockResolvedValue(undefined) };
  const service = new SharedConversationService(
    shared as never,
    access as never,
    preferences as never,
    rbac as never,
    photos as never,
    analytics as never,
  );
  return { service, shared, access, preferences, rbac, photos, analytics };
}

describe('SharedConversationService', () => {
  describe('list', () => {
    it('is empty for someone with no place in one, and reads nothing else', async () => {
      const { service, shared, preferences } = setup([]);

      await expect(service.list(CHAPTER, ME)).resolves.toEqual({
        stopped: null,
        finder: 'open',
        finds_people: true,
        findable: null,
        direct: [],
        groups: [],
        requests: { received: [], sent: [] },
        councils: [],
      });
      expect(shared.findStop).not.toHaveBeenCalled();
      expect(preferences.findPreferencesForUser).not.toHaveBeenCalled();
    });

    it('groups by council, announcements first, then the jobs in order', async () => {
      const { service } = setup([
        row({ channel_id: 'treasurers', council_job: 'treasurer' }),
        row({ channel_id: 'other', council_id: 'a-council' }),
        row(),
        announcements,
      ]);

      const { councils } = await service.list(CHAPTER, ME);
      expect(
        councils.map((c) => [c.name, c.channels.map(({ id }) => id)]),
      ).toEqual([
        ['The a-council', ['other']],
        ['The council-1', ['announcements', 'presidents', 'treasurers']],
      ]);
    });

    it("answers a row in the shapes a chapter's own channel has", async () => {
      const { service, rbac } = setup([
        row({
          latest: {
            message_id: 'm-1',
            sender_id: 'user-2',
            sender_name: 'Jordan Lee',
            from_chapter_id: 'chapter-2',
            content: 'Budgets are due',
            kind: 'text',
            attachment_count: 0,
            has_gif: false,
            created_at: '2026-12-21T00:00:00Z',
          },
        }),
      ]);

      const { councils } = await service.list(CHAPTER, ME);
      expect(councils[0]).toMatchObject({ id: COUNCIL, name: 'The council-1' });
      expect(JSON.stringify(councils)).not.toContain('raw branding');
      expect(councils[0].channels[0]).toEqual({
        id: 'presidents',
        type: 'COUNCIL_JOB',
        job: 'President',
        name: 'presidents',
        can_post: true,
        can_remove: false,
        officers: 17,
        council_officers: 2,
        chapters: 16,
        unread: {
          channel_id: 'presidents',
          unread_count: 3,
          mention_count: 1,
          last_read_at: '2026-12-20T00:00:00Z',
          first_unread_at: '2026-12-21T00:00:00Z',
        },
        latest: {
          channel_id: 'presidents',
          message_id: 'm-1',
          sender_id: 'user-2',
          sender_name: 'Jordan Lee',
          from_chapter_id: 'chapter-2',
          author_name: null,
          content: 'Budgets are due',
          kind: 'text',
          payload: null,
          attachment_count: 0,
          has_gif: false,
          created_at: '2026-12-21T00:00:00Z',
          forwarded_from: null,
          read_status: null,
        },
        notification: {
          channel_id: 'presidents',
          level: 'all',
          from_chapter_level: true,
          set_on_channel: false,
          follow_level: 'all',
          follow_from_chapter_level: true,
          muted_until: null,
        },
      });
      // A chapter's officer never removes another's words, so there is nothing
      // to look up.
      expect(rbac.memberHasAnyPermission).not.toHaveBeenCalled();
    });

    it("takes the level the person set, for the chapter they're using", async () => {
      const { service, preferences } = setup([row()]);
      preferences.findPreferencesForUser.mockResolvedValue([
        {
          scope: 'channel',
          scope_id: 'presidents',
          scope_kind: null,
          level: 'off',
          muted_until: null,
        },
      ]);

      const { councils } = await service.list(CHAPTER, ME);
      expect(preferences.findPreferencesForUser).toHaveBeenCalledWith(
        ME,
        CHAPTER,
      );
      expect(councils[0].channels[0].notification).toMatchObject({
        level: 'off',
        set_on_channel: true,
        follow_level: 'all',
      });
    });

    it("only the council posts announcements, and only who manages its channels removes others' messages", async () => {
      const mine = setup([announcements, row()]);
      const [forChapter] = (await mine.service.list(CHAPTER, ME)).councils;
      expect(forChapter.channels.map((c) => c.can_post)).toEqual([false, true]);

      const theirs = setup([{ ...announcements, speaks_for_council: true }]);
      const [forCouncil] = (await theirs.service.list(COUNCIL, ME)).councils;
      expect(forCouncil.channels[0]).toMatchObject({
        can_post: true,
        can_remove: true,
      });
      expect(theirs.rbac.memberHasAnyPermission).toHaveBeenCalledWith(
        COUNCIL,
        ME,
        ['channels:manage'],
      );

      theirs.rbac.memberHasAnyPermission.mockResolvedValue(false);
      const [without] = (await theirs.service.list(COUNCIL, ME)).councils;
      expect(without.channels[0].can_remove).toBe(false);
    });

    it('says when Frapp stopped them, and nothing takes a message', async () => {
      const { service, shared } = setup([row()]);
      shared.findStop.mockResolvedValue({ until: null });

      const { stopped, councils } = await service.list(CHAPTER, ME);
      expect(stopped).toEqual({ until: null });
      expect(councils[0].channels[0].can_post).toBe(false);
    });
  });

  describe('conversations with one person', () => {
    const only = async (
      over: Partial<SharedDmRow>,
      stopped: object | null = null,
    ) => {
      const { service, shared } = setup([], [direct(over)]);
      shared.findStop.mockResolvedValue(stopped);
      const list = await service.list(CHAPTER, ME);
      expect(list.direct).toHaveLength(1);
      return { list, row: list.direct[0] };
    };

    it('are listed for someone in no council, by what the screen needs', async () => {
      const { list, row } = await only({
        latest: {
          message_id: 'm-1',
          sender_id: ME,
          sender_name: 'Kai Reyes',
          from_chapter_id: CHAPTER,
          content: 'Joint philanthropy?',
          kind: 'text',
          attachment_count: 0,
          has_gif: false,
          created_at: '2026-12-21T00:00:00Z',
          read_status: 'read',
        },
      });

      expect(list.councils).toEqual([]);
      expect(JSON.stringify(list)).not.toContain('raw branding');
      expect(row).toEqual({
        id: 'direct-1',
        type: 'SHARED_DM',
        created_at: '2026-12-20T00:00:00Z',
        person: {
          user_id: 'user-2',
          name: 'Jordan Lee',
          avatar_url: 'signed:user-2',
          title: 'Archon',
        },
        chapter: {
          id: 'chapter-2',
          name: 'Beta',
          mark_text: null,
          color: expect.any(String) as string,
        },
        closed: null,
        can_post: true,
        texts_left: null,
        can_report: true,
        hidden: false,
        request_id: null,
        unread: {
          channel_id: 'direct-1',
          unread_count: 2,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
        latest: expect.objectContaining({
          channel_id: 'direct-1',
          content: 'Joint philanthropy?',
          read_status: 'read',
        }) as object,
        notification: expect.objectContaining({
          channel_id: 'direct-1',
          level: 'all',
        }) as object,
      });
    });

    it.each<
      [
        what: string,
        finder: SharedFinderState,
        setting: Partial<ChatFindableSetting>,
        finds: boolean,
        findable: SharedConversationListView['findable'],
      ]
    >([
      ['an officer with it off', 'open', {}, true, OFF],
      ['an officer with it on', 'open', { findable: true }, true, ON],
      ['an officer who waits', 'unchecked', { offered: false }, false, null],
      ['a member who is on', 'none', { findable: true }, true, ON],
      ['a member who is off', 'none', {}, false, OFF],
      [
        "a member who is on and can't be found",
        'none',
        { findable: true, schools: [] },
        false,
        { ...ON, schools: [] },
      ],
      ["someone it isn't for", 'none', { offered: false }, false, null],
    ])(
      'say who finds people, and who can be found, to %s',
      async (_, finder, over, finds, findable) => {
        // With nothing in the list, and with something.
        for (const directs of [[], [direct()]]) {
          const { service, shared } = setup([], directs);
          shared.finderState.mockResolvedValue(finder);
          shared.findFindableSetting.mockResolvedValue({ ...OFFERED, ...over });
          const list = await service.list(CHAPTER, ME);
          expect(list.finder).toBe(finder);
          expect(list.finds_people).toBe(finds);
          expect(list.findable).toEqual(findable);
          expect(shared.findFindableSetting).toHaveBeenCalledWith(CHAPTER, ME);
        }
      },
    );

    // The finder's own list is the slow read, and this one is asked for again
    // on every message.
    it('never looks for who else there is to write to', async () => {
      const { service, shared } = setup([], [direct()]);
      shared.finderState.mockResolvedValue('unchecked');
      const list = await service.list(CHAPTER, ME);
      expect(list.finder).toBe('unchecked');
      expect(shared.finderState).toHaveBeenCalledWith(CHAPTER, ME);
      expect(shared.findChaptersInReach).not.toHaveBeenCalled();
    });

    it('take no more at the last text, when closed, or while stopped', async () => {
      expect((await only({ texts_left: 1 })).row.can_post).toBe(true);
      expect((await only({ texts_left: 0 })).row).toMatchObject({
        can_post: false,
        texts_left: 0,
        closed: null,
      });
      const left = await only({ closed: true, they_wrote: false });
      expect(left.row).toMatchObject({
        can_post: false,
        texts_left: null,
        can_report: false,
        closed: 'gone',
      });
      const { list, row } = await only({}, { until: null });
      expect(list.stopped).toEqual({ until: null });
      expect(row.can_post).toBe(false);
    });

    it('count nothing while hidden', async () => {
      const { row } = await only({ hidden: true });
      expect(row.hidden).toBe(true);
      expect(row.unread.unread_count).toBe(0);
    });

    it("keep a deleted chapter's name, and nothing of a deleted account", async () => {
      const { row } = await only({
        chapter_id: null,
        chapter_kind: null,
        branding: null,
        closed: true,
      });
      expect(row.chapter).toEqual({
        id: null,
        name: 'Beta',
        mark_text: null,
        color: null,
      });

      const gone = await only({
        user_id: null,
        name: 'Deleted User',
        chapter_id: null,
        chapter_name: null,
        closed: true,
      });
      expect(gone.row.person).toMatchObject({
        user_id: null,
        name: 'Deleted User',
      });
      expect(gone.row.chapter.name).toBeNull();
    });
  });

  describe('groups', () => {
    const only = async (over: Partial<SharedGroupRow> = {}) => {
      const { service, shared, photos } = setup([], [], {}, [groupRow(over)]);
      const list = await service.list(CHAPTER, ME);
      expect(shared.findGroups).toHaveBeenCalledWith(CHAPTER, ME);
      expect(list.groups).toHaveLength(1);
      return { list, row: list.groups[0], photos };
    };

    it('are listed for someone with nothing else, by what the screen needs', async () => {
      const { list, row } = await only();
      expect(list.direct).toEqual([]);
      expect(JSON.stringify(list)).not.toContain('raw branding');
      expect(row).toEqual({
        id: 'group-1',
        type: 'SHARED_GROUP',
        name: 'Formal',
        created_at: '2026-12-20T00:00:00Z',
        people: [
          {
            user_id: 'user-2',
            name: 'Jordan Lee',
            avatar_url: 'signed:user-2',
            chapter_id: 'chapter-2',
          },
          {
            user_id: 'user-3',
            name: 'Sam Ortiz',
            avatar_url: 'signed:user-3',
            chapter_id: CHAPTER,
          },
        ],
        chapters: [
          {
            id: CHAPTER,
            name: 'Alpha',
            mark_text: null,
            color: expect.any(String) as string,
            kind: 'chapter',
          },
          {
            id: 'chapter-2',
            name: 'Beta',
            mark_text: null,
            color: expect.any(String) as string,
            kind: 'chapter',
          },
        ],
        my_chapter_id: CHAPTER,
        closed: null,
        can_post: true,
        texts_left: null,
        unread: {
          channel_id: 'group-1',
          unread_count: 2,
          mention_count: 1,
          last_read_at: null,
          first_unread_at: null,
        },
        latest: null,
        notification: expect.objectContaining({
          channel_id: 'group-1',
          level: 'all',
        }) as object,
      });
    });

    it('have no name until somebody gives them one', async () => {
      expect((await only({ name: unnamedGroupDmName() })).row.name).toBeNull();
    });

    it('take no more at the last text, or with nobody left', async () => {
      expect((await only({ texts_left: 1 })).row.can_post).toBe(true);
      expect((await only({ texts_left: 0 })).row).toMatchObject({
        can_post: false,
        closed: null,
      });
      expect((await only({ people: [], closed: true })).row).toMatchObject({
        can_post: false,
        closed: 'gone',
        people: [],
      });
    });

    it('sign a photo once for someone in many of them', async () => {
      const { service, photos } = setup([], [], {}, [
        groupRow(),
        groupRow({ channel_id: 'group-2' }),
      ]);
      const { groups } = await service.list(CHAPTER, ME);
      const signed = photos.signRows.mock.calls.flatMap(([rows]) => rows);
      expect(signed).toHaveLength(2);
      expect(groups[1].people).toEqual(groups[0].people);
    });
  });

  describe('starting a group', () => {
    const people = [target, { user_id: 'user-3', chapter_id: CHAPTER }];
    const start = (service: SharedConversationService) =>
      service.startGroup(CHAPTER, ME, people, true);

    it('answers the row, and counts it with whoever made it', async () => {
      const { service, shared, analytics } = setup([], [], {}, [
        groupRow({ channel_id: 'other' }),
        groupRow({ texts_left: 3 }),
      ]);
      shared.startGroup.mockResolvedValue({
        channel_id: 'group-1',
        created: true,
      });

      await expect(start(service)).resolves.toMatchObject({
        conversation: { id: 'group-1', texts_left: 3, can_post: true },
        created: true,
      });
      expect(shared.startGroup).toHaveBeenCalledWith(CHAPTER, ME, people, {
        name: expect.stringMatching(/^group-dm-/) as string,
        most: 19,
        perDay: 5,
        afterHours: 24,
      });
      expect(analytics.trackForChapter.mock.calls).toEqual([
        [
          'shared-group-started',
          CHAPTER,
          { people: 3, chapters: 2, from_all: true },
        ],
      ]);
    });

    it('counts nothing for one they already had', async () => {
      const { service, shared, analytics } = setup([], [], {}, [groupRow()]);
      shared.startGroup.mockResolvedValue({
        channel_id: 'group-1',
        created: false,
      });
      expect((await start(service)).created).toBe(false);
      expect(analytics.trackForChapter).not.toHaveBeenCalled();
    });

    it.each([
      ['stopped', 'not_allowed', 'chat.shared_stopped'],
      ['unchecked', 'not_allowed', 'chat.shared_unchecked'],
      ['too_new', 'not_allowed', 'chat.shared_too_new'],
      ['daily_limit', 'rate_limited', 'chat.shared_group_daily_limit'],
      ['wait', 'not_allowed', 'chat.shared_wait'],
    ])('refuses %s with its own code', async (refused, kind, code) => {
      const { service, shared, analytics } = setup([]);
      shared.startGroup.mockResolvedValue({ refused });
      await expect(start(service)).rejects.toMatchObject({
        kind,
        body: { code },
      });
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'shared-conversation-refused',
        CHAPTER,
        { reason: refused, group: true },
      );
    });

    it('says somebody can’t be added, and never who or why', async () => {
      const { service, shared } = setup([]);
      shared.startGroup.mockResolvedValue({ refused: 'not_found' });
      const refusal: unknown = await start(service).catch(
        (error: unknown) => error,
      );
      expect(refusal).toBeInstanceOf(NotFoundError);
      expect(refusal).toMatchObject({
        message: "Someone you picked can't be added.",
      });
      expect(JSON.stringify((refusal as NotFoundError).body)).not.toMatch(
        /code|user-|chapter-/,
      );
    });
  });

  describe('requests', () => {
    // Someone with nothing else has these on their screen, and a stop greys
    // Accept, so neither may be passed over.
    it('are listed for someone with no conversation, with any stop on them', async () => {
      const { service, shared } = setup([], [], {
        received: [{ ...sent(), opened: false }],
      });
      shared.findStop.mockResolvedValue({ until: null });

      const list = await service.list(CHAPTER, ME);
      expect(shared.findRequestsReceived).toHaveBeenCalledWith(CHAPTER, ME);
      expect(list.stopped).toEqual({ until: null });
      expect(list.requests).toEqual({
        received: [
          {
            id: 'request-1',
            person: {
              user_id: 'user-2',
              name: 'Jordan Lee',
              avatar_url: 'signed:user-2',
              title: 'Archon',
            },
            chapter: {
              id: 'chapter-2',
              name: 'Beta',
              mark_text: null,
              color: expect.any(String) as string,
            },
            content: 'Joint philanthropy?',
            sent_at: '2026-12-28T00:00:00Z',
            opened: false,
          },
        ],
        sent: [],
      });
    });

    it('tell whoever sent one nothing more, even if the query began to', async () => {
      const told = { state: 'declined', opened: true, decided_at: 'then' };
      const { service, shared } = setup([], [], {
        sent: [sent(), { ...sent({ id: 'request-2' }), ...told }],
      });

      const { requests } = await service.list(CHAPTER, ME);
      expect(shared.findRequestsSent).toHaveBeenCalledWith(CHAPTER, ME);
      const [waiting, declined] = requests.sent;
      expect({ ...declined, id: waiting.id }).toEqual(waiting);
      expect(Object.keys(waiting).sort()).toEqual([
        'chapter',
        'content',
        'id',
        'person',
        'sent_at',
      ]);
    });

    it('name the conversation one became', async () => {
      const { service } = setup([], [direct({ request_id: 'request-1' })]);
      const list = await service.list(CHAPTER, ME);
      expect(list.direct[0].request_id).toBe('request-1');
    });
  });

  describe('start', () => {
    it('answers the row, and says whether it is new', async () => {
      const { service, shared, analytics } = setup(
        [],
        [direct({ channel_id: 'other' }), direct({ texts_left: 3 })],
      );
      shared.startDirect.mockResolvedValue({
        channel_id: 'direct-1',
        created: true,
        accepted: false,
      });

      await expect(service.start(CHAPTER, ME, target)).resolves.toMatchObject({
        id: 'direct-1',
        texts_left: 3,
        can_post: true,
        accepted: false,
      });
      expect(shared.startDirect).toHaveBeenCalledWith(CHAPTER, ME, target, {
        perDay: 20,
        afterHours: 24,
      });
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'shared-conversation-started',
        CHAPTER,
        { created: true },
      );
      expect(analytics.trackForChapter).toHaveBeenCalledTimes(1);
    });

    it('says when it accepted what they had asked', async () => {
      const { service, shared, analytics } = setup([], [direct()]);
      shared.startDirect.mockResolvedValue({
        channel_id: 'direct-1',
        created: false,
        accepted: true,
      });

      const started = await service.start(CHAPTER, ME, target);
      expect(started.accepted).toBe(true);
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'shared-request-accepted',
        CHAPTER,
        { how: 'wrote' },
      );
    });

    it('asks an app that knows no requests to update, for someone to ask', async () => {
      const { service, shared, analytics } = setup([]);
      shared.startDirect.mockResolvedValue({
        refused: 'not_found',
        ask_first: true,
      });
      await expect(service.start(CHAPTER, ME, target)).rejects.toMatchObject({
        kind: 'not_allowed',
        body: { code: 'chat.shared_ask_first' },
      });
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'shared-conversation-refused',
        CHAPTER,
        { reason: 'ask_first' },
      );
    });

    it.each([
      ['stopped', 'not_allowed', 'chat.shared_stopped'],
      ['unchecked', 'not_allowed', 'chat.shared_unchecked'],
      ['too_new', 'not_allowed', 'chat.shared_too_new'],
      ['daily_limit', 'rate_limited', 'chat.shared_daily_limit'],
    ])('refuses %s with its own code', async (refused, kind, code) => {
      const { service, shared, analytics } = setup([]);
      shared.startDirect.mockResolvedValue({ refused });

      await expect(service.start(CHAPTER, ME, target)).rejects.toMatchObject({
        kind,
        body: { code },
      });
      expect(shared.findDirects).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'shared-conversation-refused',
        CHAPTER,
        { reason: refused },
      );
    });

    it('says nothing about someone it may not reach', async () => {
      const { service, shared } = setup([]);
      shared.startDirect.mockResolvedValue({
        refused: 'not_found',
        ask_first: false,
      });
      const refusal: unknown = await service
        .start(CHAPTER, ME, target)
        .catch((error: unknown) => error);
      expect(refusal).toBeInstanceOf(NotFoundError);
      expect(refusal).toMatchObject({ message: "They can't be found." });
      expect(JSON.stringify((refusal as NotFoundError).body)).not.toContain(
        'code',
      );
    });
  });

  describe('people', () => {
    const person = {
      user_id: 'user-2',
      name: 'Jordan Lee',
      avatar_url: 'profiles/user-2/a.jpg',
      chapter_id: 'chapter-2',
      here: true,
      council: false,
      title: 'President',
      chapter_name: 'Beta',
    };
    // Who wrote and is gone, from a chapter that was deleted.
    const past = {
      ...person,
      user_id: 'user-3',
      name: 'Sam Ortiz',
      chapter_id: null,
      here: false,
      title: null,
      chapter_name: 'Gamma',
    };

    it('answers them with signed photos, their chapter’s last name, and their chapters without the raw branding', async () => {
      const { service, shared, access } = setup([]);
      access.assertChannelAccess.mockResolvedValue({ seat: {} });
      shared.findPeople.mockResolvedValue({
        people: [person, past],
        chapters: [
          {
            id: 'chapter-2',
            name: 'Beta',
            branding: { primary: '#112233', secret: 'raw branding' },
          },
        ],
      });

      const view = await service.people('presidents', CHAPTER, ME);
      expect(access.assertChannelAccess).toHaveBeenCalledWith(
        'presidents',
        CHAPTER,
        ME,
        'read',
        { between: true },
      );
      expect(shared.findPeople).toHaveBeenCalledWith('presidents', ME);
      expect(view.people).toEqual([
        { ...person, avatar_url: 'signed:user-2' },
        { ...past, avatar_url: 'signed:user-3' },
      ]);
      expect(Object.keys(view.chapters[0]).sort()).toEqual([
        'color',
        'id',
        'mark_text',
        'name',
      ]);
    });

    it("never lists a chapter's own channel", async () => {
      const { service, shared, access } = setup([]);
      access.assertChannelAccess.mockResolvedValue({ id: 'general' });

      await expect(service.people('general', CHAPTER, ME)).rejects.toThrow(
        NotFoundError,
      );
      expect(shared.findPeople).not.toHaveBeenCalled();
    });

    it('is not found when they lost their place meanwhile', async () => {
      const { service, shared, access } = setup([]);
      access.assertChannelAccess.mockResolvedValue({ seat: {} });
      shared.findPeople.mockResolvedValue(null);

      await expect(service.people('presidents', CHAPTER, ME)).rejects.toThrow(
        NotFoundError,
      );
    });
  });
});
