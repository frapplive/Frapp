import { SupabasePointTransactionRepository } from './supabase-point-transaction.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';
import {
  pagedAt,
  pagedId,
  pagedIds,
  pagedNs,
  pagedRows,
} from '#test/helpers/paged-rows.fixture';

/**
 * Tenant scope for `point_transactions` — the points ledger. Every method here
 * already takes a `chapterId`, which is exactly the situation where a dropped
 * predicate is invisible in review: the signature keeps promising a scope the
 * query no longer applies.
 *
 * `countRecentAdjustments` is the one that matters most. It backs the
 * admin-adjustment rate limit, so a count that silently spans chapters does not
 * leak data — it mis-throttles, which is the kind of bug that gets diagnosed as
 * "flaky" for months.
 */

const TXN_A = '0a000000-0000-4000-8000-000000000030';
const TXN_B = '0b000000-0000-4000-8000-000000000030';
const SHARED_KEY = '0c000000-0000-4000-8000-000000000030';

const seed = () => ({
  point_transactions: [
    inA({
      id: TXN_A,
      user_id: USER_SHARED,
      amount: 5,
      category: 'MANUAL',
      description: 'Adjustment',
      metadata: { adjusted_by: USER_SHARED },
      // Both chapters carry the SAME idempotency key. The dedupe index is
      // scoped `(chapter_id, client_message_id)`, so this is legal — and it is
      // what makes the lookup's chapter predicate testable.
      client_message_id: SHARED_KEY,
      created_at: '2026-06-01T00:00:00.000Z',
    }),
    inB({
      id: TXN_B,
      user_id: USER_SHARED,
      amount: 5,
      category: 'MANUAL',
      description: 'Adjustment',
      metadata: { adjusted_by: USER_SHARED },
      client_message_id: SHARED_KEY,
      created_at: '2026-06-01T00:00:00.000Z',
    }),
  ],
});

describe('SupabasePointTransactionRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabasePointTransactionRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabasePointTransactionRepository(harness.client);
  });

  it('leaderboard passes the caller chapter to the aggregation RPC', async () => {
    // Since #522 the leaderboard sum happens in Postgres, so the chapter
    // predicate lives in `get_points_leaderboard`'s WHERE clause rather than in
    // a PostgREST filter this harness can inspect. What is still checkable here
    // — and is the half that can silently rot — is that the repository actually
    // forwards the caller's chapter as `p_chapter_id`. Drop that argument and
    // the RPC aggregates on `null` rather than across chapters, but the scope
    // the signature promises is gone either way.
    harness = createTenantHarness({
      tables: seed(),
      rpc: {
        get_points_leaderboard: { data: [{ user_id: USER_SHARED, total: 5 }] },
      },
    });
    repo = new SupabasePointTransactionRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.leaderboard(CHAPTER_B, {}),
    );

    expect(rows).toEqual([{ user_id: USER_SHARED, total: 5 }]);
  });

  it('findByUser scopes a member ledger to the caller chapter', async () => {
    // The same user earns points in both chapters. `user_id` alone would total
    // their points across every chapter they belong to.
    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByUser(CHAPTER_B, USER_SHARED),
    );

    expect(rows.map((r) => r.id)).toEqual([TXN_B]);
  });

  it('findByChapterFiltered keeps the chapter predicate alongside optional filters', async () => {
    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapterFiltered(CHAPTER_B, {
        userId: USER_SHARED,
        category: 'MANUAL',
        limit: 50,
      }),
    );

    expect(rows.map((r) => r.id)).toEqual([TXN_B]);
  });

  it('countRecentAdjustments counts only the caller chapter', async () => {
    const count = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.countRecentAdjustments(
        USER_SHARED,
        CHAPTER_B,
        new Date('2026-01-01T00:00:00.000Z'),
      ),
    );

    // Two identical adjustments exist, one per chapter. A cross-chapter count
    // returns 2 and rate-limits an admin for activity in a chapter they may not
    // even be able to see.
    expect(count).toBe(1);
  });

  it('create writes the ledger row under the caller chapter', async () => {
    const created = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.create({
        id: '0b000000-0000-4000-8000-000000000031',
        chapter_id: CHAPTER_B,
        user_id: USER_SHARED,
        amount: 10,
        category: 'MANUAL',
        description: 'Bonus',
      }),
    );

    expect(created.chapter_id).toBe(CHAPTER_B);
  });

  it('findByClientMessageId resolves the key within the caller chapter only', async () => {
    // #1719: this lookup decides whether an adjustment already committed. If it
    // dropped the chapter predicate, chapter B's replay would return chapter
    // A's row and the officer would be told a grant landed that never did —
    // and a legitimate first grant would be silently refused as a duplicate.
    const row = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByClientMessageId(CHAPTER_B, SHARED_KEY),
    );

    expect(row?.id).toBe(TXN_B);
  });

  it('findByClientMessageId returns null for an unused key', async () => {
    const row = await repo.findByClientMessageId(
      CHAPTER_B,
      '0d000000-0000-4000-8000-000000000030',
    );

    expect(row).toBeNull();
  });
});

describe('SupabasePointTransactionRepository — dedupe error mapping', () => {
  const KEY = '0c000000-0000-4000-8000-000000000030';

  /** A client whose insert fails with one given PostgREST error. */
  const clientRejecting = (error: unknown) =>
    ({
      from: () => ({
        insert: () => ({
          select: () => ({
            single: async () => ({ data: null, error }),
          }),
        }),
      }),
    }) as never;

  it('maps a unique violation to PointTransactionDuplicateError', async () => {
    // The service relies on the TYPE, not the code, to tell "already granted"
    // from a real failure. If this mapping regressed to a bare throw, a replay
    // would 500 instead of returning the original row.
    const repo = new SupabasePointTransactionRepository(
      clientRejecting({ code: '23505', message: 'duplicate key value' }),
    );

    await expect(
      repo.create({
        chapter_id: CHAPTER_B,
        user_id: USER_SHARED,
        amount: 5,
        category: 'MANUAL',
        client_message_id: KEY,
      }),
    ).rejects.toMatchObject({
      name: 'PointTransactionDuplicateError',
      chapter_id: CHAPTER_B,
      client_message_id: KEY,
    });
  });

  it('rethrows a non-unique-violation error, wrapped with its code', async () => {
    const original = { code: '23503', message: 'foreign key violation' };
    const repo = new SupabasePointTransactionRepository(
      clientRejecting(original),
    );

    await expect(
      repo.create({
        chapter_id: CHAPTER_B,
        user_id: USER_SHARED,
        amount: 5,
        category: 'MANUAL',
        client_message_id: KEY,
      }),
    ).rejects.toMatchObject({
      name: 'SupabaseQueryError',
      code: '23503',
      message: '23503: foreign key violation',
    });
  });

  it('rethrows a unique violation carrying no key rather than mislabelling it', async () => {
    // A 23505 on a dashboard adjustment cannot be this index — it sends no key.
    // Reporting it as a dedupe would send the service looking for an original
    // that does not exist.
    const original = { code: '23505', message: 'some other unique index' };
    const repo = new SupabasePointTransactionRepository(
      clientRejecting(original),
    );

    await expect(
      repo.create({
        chapter_id: CHAPTER_B,
        user_id: USER_SHARED,
        amount: 5,
        category: 'MANUAL',
      }),
    ).rejects.toMatchObject({
      name: 'SupabaseQueryError',
      code: '23505',
      message: '23505: some other unique index',
    });
  });
});

const OTHER_MEMBER = '0d000000-0000-4000-8000-000000000031';
const OTHER_MEMBER_TXN = [
  '0a000000-0000-4000-8000-000000000031',
  '0b000000-0000-4000-8000-000000000031',
];

describe('SupabasePointTransactionRepository — findByUser across pages', () => {
  it("reads a member's whole ledger past the server cap, newest first", async () => {
    // The balance is summed from this list, so a read cut at the cap is a
    // wrong balance, not only a short history.
    const harness = createTenantHarness({
      tables: {
        point_transactions: [
          ...pagedRows(
            (n) => ({
              user_id: USER_SHARED,
              amount: 1,
              category: 'MANUAL',
              created_at: pagedAt(n),
            }),
            'descending',
          ),
          // Another member's row in the same chapter stays out.
          ...[inA, inB].map((inChapter, i) =>
            inChapter({
              id: OTHER_MEMBER_TXN[i],
              user_id: OTHER_MEMBER,
              amount: 1,
              category: 'MANUAL',
              created_at: pagedAt(0),
            }),
          ),
        ],
      },
      maxRows: 2,
    });
    const repo = new SupabasePointTransactionRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findByUser(CHAPTER_A, USER_SHARED),
    );

    expect(rows.map((r) => r.id)).toEqual(pagedIds('descending'));
  });
});

describe('SupabasePointTransactionRepository — leaderboard across pages', () => {
  it('reads every ranked member past the server cap, in rank order', async () => {
    // An unpaged read stops at the cap, and because the board is ranked the
    // members it drops are the lowest scorers, who then show no standing at
    // all (#1695). Totals rise with the id, so the ranked order is the reverse
    // of the paging order: a read that returned pages as they came, or ranked
    // on anything but the total, fails. Members `2k` and `2k + 1` tie, and the
    // smaller id comes first.
    const member = (n: number) => ({
      user_id: pagedId('0a', n),
      total: Math.floor(n / 2),
    });
    const harness = createTenantHarness({
      tables: seed(),
      rpc: {
        get_points_leaderboard: { data: pagedNs('ascending').map(member) },
      },
      maxRows: 2,
    });
    const repo = new SupabasePointTransactionRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.leaderboard(CHAPTER_A, { since: '2026-01-01T00:00:00.000Z' }),
    );

    expect(rows).toEqual([4, 2, 3, 0, 1].map(member));
    expect(harness.rpcCalls[0].args).toEqual({
      p_chapter_id: CHAPTER_A,
      p_since: '2026-01-01T00:00:00.000Z',
      p_until: null,
    });
  });

  it('reads a board that fits one page in one request', async () => {
    // Uncounted, the read would end on a second, empty request, and an award
    // landing between the two could repeat a member.
    const harness = createTenantHarness({
      tables: seed(),
      rpc: {
        get_points_leaderboard: {
          data: [{ user_id: USER_SHARED, total: 5 }],
        },
      },
    });
    const repo = new SupabasePointTransactionRepository(harness.client);

    await repo.leaderboard(CHAPTER_A, {});

    expect(harness.rpcCalls).toHaveLength(1);
  });
});
