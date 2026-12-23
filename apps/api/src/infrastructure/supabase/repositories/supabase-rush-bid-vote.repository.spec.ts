import { SupabaseRushBidVoteRepository } from './supabase-rush-bid-vote.repository';
import { SupabaseQueryError } from '../supabase-query-error';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  USER_SHARED,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

const VOTE_A = '0a000000-0000-4000-8000-000000007674';
const VOTE_B = '0b000000-0000-4000-8000-000000007674';
const ENDED_A = '0a000000-0000-4000-8000-000000007675';
const ENDED_B = '0b000000-0000-4000-8000-000000007675';
const NAME_A = '0a000000-0000-4000-8000-000000000001';
const NAME_B = '0b000000-0000-4000-8000-000000000001';
const LATER_A = '0a000000-0000-4000-8000-000000000002';
const LATER_B = '0b000000-0000-4000-8000-000000000002';
const OPEN_A = '0a000000-0000-4000-8000-000000000003';
const OPEN_B = '0b000000-0000-4000-8000-000000000003';

const STATUSES = ['open', 'ended'];
const vote = (id: string, status: string) => ({ id, mode: 'until', status });

/** One vote's names: two settled, the later one last, and one open between. */
const names = (vote_id: string, [first, later, open]: string[]) => [
  {
    id: first,
    vote_id,
    position: 0,
    status: 'closed',
    closed_at: '2026-11-20T02:00:00.000Z',
  },
  {
    id: later,
    vote_id,
    position: 2,
    status: 'closed',
    closed_at: '2026-11-21T02:00:00.000Z',
  },
  { id: open, vote_id, position: 1, status: 'open', closed_at: null },
];

describe('SupabaseRushBidVoteRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseRushBidVoteRepository;

  beforeEach(() => {
    const done = { data: { ok: true, vote_id: VOTE_B } };
    harness = createTenantHarness({
      tables: {
        rush_bid_votes: [
          ...[VOTE_A, ENDED_A].map((id, i) => inA(vote(id, STATUSES[i]))),
          ...[VOTE_B, ENDED_B].map((id, i) => inB(vote(id, STATUSES[i]))),
        ],
        rush_bid_vote_names: [
          ...names(VOTE_A, [NAME_A, LATER_A, OPEN_A]).map(inA),
          ...names(VOTE_B, [NAME_B, LATER_B, OPEN_B]).map(inB),
        ],
      },
      // A name belongs to its own chapter's vote.
      collisionExempt: { rush_bid_vote_names: ['vote_id'] },
      rpc: {
        start_rush_bid_vote: done,
        record_rush_bid_vote_results: done,
        cast_rush_bid_vote: { data: { ok: true, voted: 1, mode: 'room' } },
        open_rush_bid_vote_name: done,
        skip_rush_bid_vote_name: done,
        close_rush_bid_vote: done,
        extend_rush_bid_vote: done,
        end_rush_bid_vote: done,
        settle_due_rush_bid_votes: { data: { ok: true, votes: [] } },
        rush_bid_vote_names_for: { data: [] },
        rush_bid_vote_members: { data: [USER_SHARED] },
      },
    });
    repo = new SupabaseRushBidVoteRepository(harness.client);
  });

  it('finds only the caller chapter’s running vote', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () => repo.findRunning(CHAPTER_B)),
    ).resolves.toMatchObject({ id: VOTE_B });
  });

  it("answers null for another chapter's vote or name", async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.findVote(VOTE_A, CHAPTER_B),
      ),
    ).resolves.toBeNull();
    await expect(repo.findVote(ENDED_B, CHAPTER_B)).resolves.toMatchObject({
      id: ENDED_B,
    });
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.findName(NAME_A, CHAPTER_B),
      ),
    ).resolves.toBeNull();
    await expect(repo.findName(NAME_B, CHAPTER_B)).resolves.toMatchObject({
      id: NAME_B,
    });
  });

  it("lists a vote's names in order", async () => {
    const listed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.listNames(VOTE_B, CHAPTER_B),
    );
    expect(listed.map((row) => row.id)).toEqual([NAME_B, OPEN_B, LATER_B]);
    await expect(repo.listNames(VOTE_A, CHAPTER_B)).resolves.toEqual([]);
  });

  it('lists the settled names alone, oldest result first', async () => {
    const listed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.listSettledNames(CHAPTER_B),
    );
    expect(listed.map((row) => row.id)).toEqual([NAME_B, LATER_B]);
  });

  // Every write and count is a database function that takes the chapter.
  const calls: [
    string,
    (
      repo: SupabaseRushBidVoteRepository,
      chapterId: string,
    ) => Promise<unknown>,
    Record<string, unknown>,
  ][] = [
    [
      'start_rush_bid_vote',
      (r, ch) => r.start(ch, USER_SHARED, 'until', '2026-12-24T01:00:00Z'),
      {
        p_actor_id: USER_SHARED,
        p_mode: 'until',
        p_closes_at: '2026-12-24T01:00:00Z',
      },
    ],
    [
      'record_rush_bid_vote_results',
      (r, ch) =>
        r.recordResults(ch, USER_SHARED, [
          { candidate_id: 'cand-1', passed: true },
        ]),
      {
        p_actor_id: USER_SHARED,
        p_results: [{ candidate_id: 'cand-1', passed: true }],
      },
    ],
    [
      'cast_rush_bid_vote',
      (r, ch) => r.cast(ch, NAME_B, USER_SHARED, 'no'),
      { p_name_id: NAME_B, p_user_id: USER_SHARED, p_answer: 'no' },
    ],
    [
      'open_rush_bid_vote_name',
      (r, ch) => r.openName(ch, NAME_B),
      { p_name_id: NAME_B },
    ],
    [
      'skip_rush_bid_vote_name',
      (r, ch) => r.skipName(ch, NAME_B),
      { p_name_id: NAME_B },
    ],
    [
      'close_rush_bid_vote',
      (r, ch) => r.closeName(ch, NAME_B),
      { p_vote_id: null, p_name_id: NAME_B },
    ],
    [
      'close_rush_bid_vote',
      (r, ch) => r.closeDay(ch, VOTE_B),
      { p_vote_id: VOTE_B, p_name_id: null },
    ],
    [
      'extend_rush_bid_vote',
      (r, ch) => r.extend(ch, VOTE_B),
      { p_vote_id: VOTE_B },
    ],
    ['end_rush_bid_vote', (r, ch) => r.end(ch, VOTE_B), { p_vote_id: VOTE_B }],
    ['settle_due_rush_bid_votes', (r, ch) => r.settleDue(ch), {}],
    [
      'rush_bid_vote_names_for',
      (r, ch) => r.listReadings(VOTE_B, ch, USER_SHARED),
      { p_vote_id: VOTE_B, p_user_id: USER_SHARED },
    ],
    ['rush_bid_vote_members', (r, ch) => r.listMemberIds(ch), {}],
  ];

  it.each(calls)('%s takes the chapter', async (fn, call, args) => {
    await harness.expectTenantScoped(CHAPTER_B, () => call(repo, CHAPTER_B));
    expect(harness.rpcCalls).toEqual([
      { fn, args: { p_chapter_id: CHAPTER_B, ...args } },
    ]);
  });

  it('settles every chapter at once for the sweep', async () => {
    await repo.settleDue(null);
    expect(harness.rpcCalls).toEqual([
      { fn: 'settle_due_rush_bid_votes', args: { p_chapter_id: null } },
    ]);
  });
});

describe('SupabaseRushBidVoteRepository — ballots', () => {
  // A ballot carries no chapter: the caller has read its name in its own.
  it('reads one name’s ballots', async () => {
    const harness = createTenantHarness({
      tables: {
        rush_bid_vote_ballots: [
          { name_id: NAME_A, user_id: USER_SHARED, answer: 'no' },
          { name_id: NAME_B, user_id: USER_SHARED, answer: 'yes' },
        ],
      },
      untenantedTables: ['rush_bid_vote_ballots'],
    });
    await expect(
      new SupabaseRushBidVoteRepository(harness.client).listBallots(NAME_B),
    ).resolves.toEqual([
      expect.objectContaining({ user_id: USER_SHARED, answer: 'yes' }),
    ]);
  });

  it('throws what a function raises', async () => {
    const harness = createTenantHarness({
      tables: {
        rush_bid_votes: [inA(vote(VOTE_A, 'open')), inB(vote(VOTE_B, 'open'))],
      },
      rpc: { end_rush_bid_vote: { error: { code: '55P03', message: 'lock' } } },
    });
    await expect(
      new SupabaseRushBidVoteRepository(harness.client).end(CHAPTER_A, VOTE_A),
    ).rejects.toBeInstanceOf(SupabaseQueryError);
  });
});
