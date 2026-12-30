import {
  CHAPTER_A,
  createTenantHarness,
  USER_A,
} from '#test/helpers/tenant-scope.harness';
import { SupabaseSharedConversationRepository } from './supabase-shared-conversation.repository';

/**
 * A council's channels, read for a person in one of its chapters. The rows
 * belong to the council, so what keeps a reader to theirs is the function's
 * own rule about who has a place; these pin that each call names the person
 * and the chapter they speak for, and that a failed one is never "no place".
 */
const COUNCIL = 'council-1';
const CHANNEL = 'channel-1';
const REQUEST = 'request-1';

function setup(rpc: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const harness = createTenantHarness({
    tables: {},
    rpc,
    rpcChapterArg: 'p_chapter_id',
  });
  return {
    harness,
    repo: new SupabaseSharedConversationRepository(harness.client),
  };
}

describe('SupabaseSharedConversationRepository — tenant scope', () => {
  it('findSeats names the chapter, and marks each channel with the seat', async () => {
    const { harness, repo } = setup({
      chat_shared_seats: {
        data: [
          {
            channel: { id: CHANNEL, council_id: COUNCIL, type: 'COUNCIL_JOB' },
            since: '2026-12-01T00:00:00Z',
            council: false,
            closed: false,
            texts_left: 2,
            stopped: true,
          },
        ],
      },
    });

    const seats = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findSeats(USER_A, CHAPTER_A, [CHANNEL]),
    );

    expect(seats).toEqual([
      {
        channel: {
          id: CHANNEL,
          council_id: COUNCIL,
          type: 'COUNCIL_JOB',
          seat: {
            chapter_id: CHAPTER_A,
            since: '2026-12-01T00:00:00Z',
            council: false,
            closed: false,
            texts_left: 2,
          },
        },
        stopped: true,
      },
    ]);
    expect(harness.rpcCalls[0].args).toEqual({
      p_user_id: USER_A,
      p_chapter_id: CHAPTER_A,
      p_channel_ids: [CHANNEL],
    });
  });

  it('findSeats with no list asks for all of them, and with an empty one for none', async () => {
    const { harness, repo } = setup({ chat_shared_seats: { data: null } });

    await expect(repo.findSeats(USER_A, CHAPTER_A, [])).resolves.toEqual([]);
    expect(harness.rpcCalls).toEqual([]);
    await expect(repo.findSeats(USER_A, CHAPTER_A)).resolves.toEqual([]);
    expect(harness.rpcCalls[0].args.p_channel_ids).toBeNull();
  });

  it('findForPerson names the chapter', async () => {
    const { harness, repo } = setup({ shared_conversations: { data: [] } });
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findForPerson(CHAPTER_A, USER_A),
    );
    expect(harness.rpcCalls[0].args.p_user_id).toBe(USER_A);
  });
});

/**
 * The finder names two chapters: the caller's own and somebody else's. Which
 * argument is which is what decides whose reach is asked.
 */
describe('SupabaseSharedConversationRepository — who is asking, and about whom', () => {
  const them = { user_id: 'them', chapter_id: 'their-chapter' };
  const viewer = { p_viewer: USER_A, p_viewer_chapter: CHAPTER_A };
  const REQUEST_ARGS = {
    p_user_id: USER_A,
    p_chapter_id: CHAPTER_A,
    p_id: REQUEST,
  };

  it.each<
    [
      string,
      string,
      (repo: SupabaseSharedConversationRepository) => Promise<unknown>,
      Record<string, unknown>,
    ]
  >([
    [
      'findDirects',
      'shared_dms',
      (r) => r.findDirects(CHAPTER_A, USER_A),
      { p_chapter_id: CHAPTER_A, p_user_id: USER_A },
    ],
    [
      'finderState',
      'shared_finder_state',
      (r) => r.finderState(CHAPTER_A, USER_A),
      { p_chapter_id: CHAPTER_A, p_user_id: USER_A },
    ],
    [
      'findFindableSetting',
      'chat_findable_setting',
      (r) => r.findFindableSetting(CHAPTER_A, USER_A),
      { p_chapter_id: CHAPTER_A, p_user_id: USER_A },
    ],
    [
      'setFindable',
      'set_chat_findable',
      (r) => r.setFindable(CHAPTER_A, USER_A, true),
      { p_chapter_id: CHAPTER_A, p_user_id: USER_A, p_findable: true },
    ],
    [
      'findChaptersInReach',
      'find_chapters_between',
      (r) => r.findChaptersInReach(CHAPTER_A, USER_A),
      viewer,
    ],
    [
      'findChapterInReach',
      'find_chapters_between',
      (r) => r.findChapterInReach(CHAPTER_A, USER_A, them.chapter_id),
      { ...viewer, p_chapter: them.chapter_id },
    ],
    [
      'findPeopleInReach, by name',
      'find_people_between_chapters',
      (r) => r.findPeopleInReach(CHAPTER_A, USER_A, { query: 'jo', limit: 20 }),
      { ...viewer, p_query: 'jo', p_limit: 20 },
    ],
    [
      'findPeopleInReach, in a chapter',
      'find_people_between_chapters',
      (r) =>
        r.findPeopleInReach(CHAPTER_A, USER_A, {
          targetChapterId: them.chapter_id,
          limit: 500,
        }),
      { ...viewer, p_chapter: them.chapter_id, p_limit: 500 },
    ],
    [
      'findPersonCard',
      'person_between_chapters',
      (r) => r.findPersonCard(CHAPTER_A, USER_A, them),
      { ...viewer, p_person: them.user_id, p_chapter: them.chapter_id },
    ],
    [
      'startDirect',
      'start_shared_dm',
      (r) =>
        r.startDirect(CHAPTER_A, USER_A, them, { perDay: 20, afterHours: 24 }),
      {
        p_user_id: USER_A,
        p_chapter_id: CHAPTER_A,
        p_target: them.user_id,
        p_target_chapter: them.chapter_id,
        p_daily_limit: 20,
        p_min_hours: 24,
      },
    ],
    [
      'findGroups',
      'shared_groups',
      (r) => r.findGroups(CHAPTER_A, USER_A),
      { p_chapter_id: CHAPTER_A, p_user_id: USER_A },
    ],
    [
      'findGroupPeople',
      'shared_group_own_people',
      (r) => r.findGroupPeople(CHAPTER_A, USER_A),
      { p_chapter_id: CHAPTER_A, p_viewer: USER_A },
    ],
    [
      'startGroup',
      'start_shared_group',
      (r) =>
        r.startGroup(
          CHAPTER_A,
          USER_A,
          [them, { user_id: 'user-3', chapter_id: CHAPTER_A }],
          { name: 'x', most: 19, perDay: 5, afterHours: 24 },
        ),
      {
        p_user_id: USER_A,
        p_chapter_id: CHAPTER_A,
        p_people: [them.user_id, 'user-3'],
        p_chapters: [them.chapter_id, CHAPTER_A],
        p_name: 'x',
        p_most: 19,
        p_daily_limit: 5,
        p_min_hours: 24,
      },
    ],
    [
      'nameGroup',
      'name_shared_group',
      (r) => r.nameGroup(CHANNEL, CHAPTER_A, USER_A, 'Formal'),
      {
        p_channel_id: CHANNEL,
        p_chapter_id: CHAPTER_A,
        p_user_id: USER_A,
        p_name: 'Formal',
      },
    ],
    [
      'leaveGroup',
      'leave_shared_group',
      (r) => r.leaveGroup(CHANNEL, CHAPTER_A, USER_A),
      { p_channel_id: CHANNEL, p_chapter_id: CHAPTER_A, p_user_id: USER_A },
    ],
    [
      'findRequestsSent',
      'shared_requests_sent',
      (r) => r.findRequestsSent(CHAPTER_A, USER_A),
      { p_chapter_id: CHAPTER_A, p_user_id: USER_A },
    ],
    [
      'findRequestsSent, one of them',
      'shared_requests_sent',
      (r) => r.findRequestsSent(CHAPTER_A, USER_A, REQUEST),
      REQUEST_ARGS,
    ],
    [
      'findRequestsReceived',
      'shared_requests_received',
      (r) => r.findRequestsReceived(CHAPTER_A, USER_A),
      { p_chapter_id: CHAPTER_A, p_user_id: USER_A },
    ],
    [
      'findRequestsReceived, one of them',
      'shared_requests_received',
      (r) => r.findRequestsReceived(CHAPTER_A, USER_A, REQUEST),
      REQUEST_ARGS,
    ],
    [
      'sendRequest',
      'send_shared_request',
      (r) =>
        r.sendRequest(
          CHAPTER_A,
          USER_A,
          them,
          { words: 'Hello', clientMessageId: 'client-1' },
          {
            startsPerDay: 20,
            afterHours: 24,
            perDay: 10,
            perWeek: 30,
            perChapter: 3,
          },
        ),
      {
        p_user_id: USER_A,
        p_chapter_id: CHAPTER_A,
        p_target: them.user_id,
        p_target_chapter: them.chapter_id,
        p_words: 'Hello',
        p_client_message_id: 'client-1',
        p_starts_per_day: 20,
        p_min_hours: 24,
        p_per_day: 10,
        p_per_week: 30,
        p_per_chapter: 3,
      },
    ],
    [
      'openRequest',
      'open_shared_request',
      (r) => r.openRequest(CHAPTER_A, USER_A, REQUEST),
      REQUEST_ARGS,
    ],
    [
      'acceptRequest',
      'accept_shared_request',
      (r) => r.acceptRequest(CHAPTER_A, USER_A, REQUEST),
      REQUEST_ARGS,
    ],
    [
      'declineRequest',
      'decline_shared_request',
      (r) => r.declineRequest(CHAPTER_A, USER_A, REQUEST, true),
      { ...REQUEST_ARGS, p_block: true },
    ],
    [
      'acceptRequestByWriting',
      'accept_request_by_writing',
      (r) => r.acceptRequestByWriting(USER_A, CHANNEL),
      { p_user_id: USER_A, p_channel_id: CHANNEL },
    ],
    [
      'reportRequest',
      'report_shared_request',
      (r) =>
        r.reportRequest({
          reporterId: USER_A,
          chapterId: CHAPTER_A,
          requestId: REQUEST,
          reason: 'spam',
          details: null,
        }),
      {
        p_reporter: USER_A,
        p_chapter_id: CHAPTER_A,
        p_id: REQUEST,
        p_reason: 'spam',
        p_details: null,
      },
    ],
    [
      'reportPerson',
      'report_shared_person',
      (r) =>
        r.reportPerson({
          reporterId: USER_A,
          chapterId: CHAPTER_A,
          channelId: CHANNEL,
          personId: them.user_id,
          reason: 'spam',
          details: null,
        }),
      {
        p_reporter: USER_A,
        p_chapter_id: CHAPTER_A,
        p_channel_id: CHANNEL,
        p_person: them.user_id,
        p_reason: 'spam',
        p_details: null,
      },
    ],
  ])('%s', async (_name, fn, call, args) => {
    const asked = setup({ [fn]: { data: null } });
    await call(asked.repo);
    expect(asked.harness.rpcCalls).toEqual([
      expect.objectContaining({ fn, args }),
    ]);

    // A failed read is never "nobody", nor a start or a report that didn't
    // happen.
    const failing = setup({
      [fn]: { data: null, error: { message: 'down', code: '57014' } },
    });
    await expect(call(failing.repo)).rejects.toThrow();
  });
});

describe('SupabaseSharedConversationRepository', () => {
  it('findPeople asks for the viewer, whose place decides what is in it', async () => {
    const { harness, repo } = setup({
      shared_conversation_people: { data: null },
    });
    await expect(repo.findPeople(CHANNEL, USER_A)).resolves.toBeNull();
    expect(harness.rpcCalls[0].args).toEqual({
      p_channel_id: CHANNEL,
      p_viewer_id: USER_A,
    });
  });

  // An error read as nobody would hand an ordinary refusal, or an empty list,
  // to someone who has a place; and a failed stop would let them write.
  it.each<
    [string, string, (repo: SupabaseSharedConversationRepository) => unknown]
  >([
    ['findSeats', 'chat_shared_seats', (r) => r.findSeats(USER_A, CHAPTER_A)],
    [
      'findForPerson',
      'shared_conversations',
      (r) => r.findForPerson(CHAPTER_A, USER_A),
    ],
    [
      'findPeople',
      'shared_conversation_people',
      (r) => r.findPeople(CHANNEL, USER_A),
    ],
  ])('%s throws when its read fails', async (_name, fn, call) => {
    const { repo } = setup({
      [fn]: { data: null, error: { message: 'down', code: '57014' } },
    });
    await expect(call(repo)).rejects.toThrow();
  });

  it.each([
    ['findReaders', 'chat_channel_people'],
    ['findShownPeople', 'chat_channel_shown_people'],
  ] as const)('%s reads past the row cap', async (read, fn) => {
    const readers = Array.from({ length: 1500 }, (_, i) => ({
      user_id: `user-${i}`,
      chapter_id: CHAPTER_A,
      since: null,
    }));
    const ranges: [number, number][] = [];
    const page = {
      order: () => page,
      range: (from: number, to: number) => {
        ranges.push([from, to]);
        return Promise.resolve({
          data: readers.slice(from, to + 1),
          error: null,
          count: readers.length,
        });
      },
    };
    const rpc = jest.fn(() => page);
    const repo = new SupabaseSharedConversationRepository({ rpc } as never);

    await expect(repo[read](CHANNEL)).resolves.toHaveLength(1500);
    expect(rpc).toHaveBeenCalledWith(fn, expect.anything(), expect.anything());
    expect(ranges).toHaveLength(2);
  });

  describe('conversations with nobody left', () => {
    const answering = (answer: { data: unknown; error: unknown }) => {
      const rpc = jest.fn().mockResolvedValue(answer);
      return {
        rpc,
        repo: new SupabaseSharedConversationRepository({ rpc } as never),
      };
    };

    it('finds up to the limit', async () => {
      const { rpc, repo } = answering({ data: [CHANNEL], error: null });
      await expect(repo.findEnded(100)).resolves.toEqual([CHANNEL]);
      expect(rpc).toHaveBeenCalledWith('find_ended_shared_conversations', {
        p_limit: 100,
      });
    });

    it('deletes one, and says whether it is gone', async () => {
      const { rpc, repo } = answering({ data: true, error: null });
      await expect(repo.deleteEnded(CHANNEL)).resolves.toBe(true);
      expect(rpc).toHaveBeenCalledWith('delete_ended_shared_conversation', {
        p_channel_id: CHANNEL,
      });
      const kept = answering({ data: false, error: null });
      await expect(kept.repo.deleteEnded(CHANNEL)).resolves.toBe(false);
    });

    it('forgets one by its id', async () => {
      const { rpc, repo } = answering({ data: null, error: null });
      await repo.forgetEnded(CHANNEL);
      expect(rpc).toHaveBeenCalledWith('forget_ended_shared_conversation', {
        p_channel_id: CHANNEL,
      });
    });

    it('throws what the database refused', async () => {
      const { repo } = answering({ data: null, error: { message: 'no' } });
      await expect(repo.findEnded(1)).rejects.toThrow();
      await expect(repo.deleteEnded(CHANNEL)).rejects.toThrow();
      await expect(repo.forgetEnded(CHANNEL)).rejects.toThrow();
    });
  });

  describe('findStop', () => {
    const stoppedUntil = (until: string | null) => {
      const chain: Record<string, jest.Mock> = {
        select: jest.fn(() => chain),
        eq: jest.fn(() => chain),
        maybeSingle: jest
          .fn()
          .mockResolvedValue({ data: { until }, error: null }),
      };
      const repo = new SupabaseSharedConversationRepository({
        from: () => chain,
      } as never);
      return { chain, stop: repo.findStop(USER_A) };
    };

    it('answers one with no end, or one still running, of that person', async () => {
      const { chain, stop } = stoppedUntil(null);
      await expect(stop).resolves.toEqual({ until: null });
      expect(chain.eq).toHaveBeenCalledWith('user_id', USER_A);

      const later = new Date(Date.now() + 60_000).toISOString();
      await expect(stoppedUntil(later).stop).resolves.toEqual({ until: later });
    });

    it('is nothing once it has run out', async () => {
      const past = new Date(Date.now() - 60_000).toISOString();
      await expect(stoppedUntil(past).stop).resolves.toBeNull();
    });
  });
});
