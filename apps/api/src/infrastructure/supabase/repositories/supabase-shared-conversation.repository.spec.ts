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

  it('findReaders reads past the row cap', async () => {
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
    const repo = new SupabaseSharedConversationRepository({
      rpc: () => page,
    } as never);

    await expect(repo.findReaders(CHANNEL)).resolves.toHaveLength(1500);
    expect(ranges).toHaveLength(2);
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
