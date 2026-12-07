import { SupabaseServiceEntryRepository } from './supabase-service-entry.repository';
import type { FrappSupabaseClient } from '../database.types';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';
import { CreateKeyTakenError } from '#domain/repositories/create-key-taken.error';
import {
  pagedAt,
  pagedId,
  pagedIds,
  pagedNs,
  pagedRows,
} from '#test/helpers/paged-rows.fixture';

/**
 * Tenant scope for `service_entries` (backs `use-service-entries`).
 *
 * Approving an entry awards points, so both write paths are covered: the
 * `.eq()`-scoped `update` and the `approve_service_entry` RPC, whose only
 * tenancy control is the `p_chapter_id` argument.
 */

const ENTRY_A = '0a000000-0000-4000-8000-0000000000f0';
const ENTRY_B = '0b000000-0000-4000-8000-0000000000f0';

const seed = () => ({
  service_entries: [
    inA({
      id: ENTRY_A,
      user_id: USER_SHARED,
      date: '2026-05-01',
      duration_minutes: 120,
      description: 'Food bank',
      proof_path: null,
      status: 'PENDING',
      reviewed_by: null,
      review_comment: null,
      points_awarded: 0,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
    inB({
      id: ENTRY_B,
      user_id: USER_SHARED,
      date: '2026-05-01',
      duration_minutes: 120,
      description: 'Food bank',
      proof_path: null,
      status: 'PENDING',
      reviewed_by: null,
      review_comment: null,
      points_awarded: 0,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
  ],
});

describe('SupabaseServiceEntryRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseServiceEntryRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseServiceEntryRepository(harness.client);
  });

  it('findByChapterFiltered returns only the caller chapter entries', async () => {
    const entries = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapterFiltered(CHAPTER_B, {}),
    );

    expect(entries.map((e) => e.id)).toEqual([ENTRY_B]);
  });

  it('findByChapterFiltered keeps the chapter predicate alongside filters', async () => {
    const entries = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapterFiltered(CHAPTER_B, {
        status: 'PENDING',
        userId: USER_SHARED,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      }),
    );

    expect(entries.map((e) => e.id)).toEqual([ENTRY_B]);
  });

  it('findById refuses an id belonging to another chapter', async () => {
    const foreign = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findById(ENTRY_A, CHAPTER_B),
    );

    expect(foreign).toBeNull();
  });

  it("findByIds answers only the caller chapter's entries among the ids", async () => {
    const entries = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByIds(CHAPTER_B, [ENTRY_A, ENTRY_B]),
    );

    expect(entries.map((e) => e.id)).toEqual([ENTRY_B]);
  });

  it('findByIds reads nothing for no ids', async () => {
    await expect(repo.findByIds(CHAPTER_B, [])).resolves.toEqual([]);
  });

  it('rejectIfPending leaves another chapter entry untouched', async () => {
    const rejected = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.rejectIfPending(ENTRY_B, CHAPTER_B, USER_SHARED, 'No receipt'),
    );

    expect(rejected?.status).toBe('REJECTED');
    const rows = harness.rows('service_entries');
    expect(rows.find((e) => e.id === ENTRY_B)?.review_comment).toBe(
      'No receipt',
    );
    expect(rows.find((e) => e.id === ENTRY_A)?.status).toBe('PENDING');
  });

  /** The seed with some entries changed, in a fresh harness. */
  const reseed = (change: (entry: Record<string, unknown>) => void) => {
    const tables = seed();
    tables.service_entries.forEach(change);
    harness = createTenantHarness({ tables });
    repo = new SupabaseServiceEntryRepository(harness.client);
  };

  it('rejectIfPending changes nothing on an entry no longer PENDING', async () => {
    reseed((entry) => {
      entry.status = 'APPROVED';
    });

    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.rejectIfPending(ENTRY_B, CHAPTER_B, USER_SHARED, null),
      ),
    ).resolves.toBeNull();
    expect(
      harness.rows('service_entries').find((e) => e.id === ENTRY_B)?.status,
    ).toBe('APPROVED');
  });

  it('deleteIfPending deletes a PENDING entry in the caller chapter only', async () => {
    const deleted = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.deleteIfPending(ENTRY_B, CHAPTER_B),
    );
    expect(deleted?.id).toBe(ENTRY_B);
    expect(harness.rows('service_entries').map((e) => e.id)).toEqual([ENTRY_A]);
  });

  it('deleteIfPending keeps an entry no longer PENDING', async () => {
    reseed((entry) => {
      entry.status = 'APPROVED';
    });
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.deleteIfPending(ENTRY_B, CHAPTER_B),
      ),
    ).resolves.toBeNull();
    expect(harness.rows('service_entries')).toHaveLength(2);
  });

  it('countByProofPath counts only the caller chapter entries', async () => {
    const path = 'chapters/x/service/p/proof.pdf';
    reseed((entry) => {
      entry.proof_path = path;
    });

    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.countByProofPath(CHAPTER_B, path),
      ),
    ).resolves.toBe(1);
  });

  it('findByProofPath reads only the caller chapter entries', async () => {
    const path = 'chapters/x/service/p/proof.pdf';
    reseed((entry) => {
      entry.proof_path = path;
    });

    const holder = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByProofPath(CHAPTER_B, path),
    );
    expect(holder?.id).toBe(ENTRY_B);
  });

  it('approveAtomic and leaderboard pass the chapter to their RPCs', async () => {
    harness = createTenantHarness({
      tables: seed(),
      rpc: {
        approve_service_entry: { data: [{ id: ENTRY_B }] },
        get_service_leaderboard: { data: [] },
      },
    });
    repo = new SupabaseServiceEntryRepository(harness.client);

    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.approveAtomic(ENTRY_B, CHAPTER_B, USER_SHARED, null, 10),
    );
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.leaderboard(CHAPTER_B, {}),
    );

    expect(harness.rpcCalls.map((c) => c.args)).toEqual([
      expect.objectContaining({ p_chapter_id: CHAPTER_B }),
      expect.objectContaining({ p_chapter_id: CHAPTER_B }),
    ]);
  });
});

/**
 * A create resent after a lost response, racing the first past the service's
 * lookup, meets `service_entries_chapter_proof_path_key`. The tenant harness
 * cannot reach that: its `insert` appends unconditionally, so it never raises
 * the `23505` the index does.
 */
describe('SupabaseServiceEntryRepository — create when the proof path is taken', () => {
  const PATH = 'chapters/c/service/p/proof.jpg';
  const holder = {
    id: '0c000000-0000-4000-8000-0000000000f0',
    chapter_id: CHAPTER_A,
    user_id: USER_SHARED,
    proof_path: PATH,
  };

  /**
   * Minimal PostgREST double: `.insert(...).select().single()` answers with
   * `insertError`, and the re-read's `.select().eq().eq().order().limit()
   * .maybeSingle()` answers with `reread`. `filters` records its predicates.
   */
  function createClient(options: {
    insertError: unknown;
    reread: Record<string, unknown> | null;
  }) {
    const filters: Array<[string, unknown]> = [];
    const builder: Record<string, unknown> = {
      insert: jest.fn(() => builder),
      select: jest.fn(() => builder),
      order: jest.fn(() => builder),
      limit: jest.fn(() => builder),
      eq: jest.fn((column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      }),
      single: jest.fn(() =>
        Promise.resolve({ data: null, error: options.insertError }),
      ),
      maybeSingle: jest.fn(() =>
        Promise.resolve({ data: options.reread, error: null }),
      ),
    };
    const client = {
      from: jest.fn(() => builder),
    } as unknown as FrappSupabaseClient;
    return { client, filters };
  }

  const insert = {
    chapter_id: CHAPTER_A,
    user_id: USER_SHARED,
    date: '2026-05-01',
    duration_minutes: 60,
    description: 'Food bank',
    proof_path: PATH,
  };

  it('returns the entry holding the path instead of surfacing 23505, read in the caller chapter', async () => {
    const { client, filters } = createClient({
      insertError: { code: '23505', message: 'duplicate key value' },
      reread: holder,
    });

    await expect(
      new SupabaseServiceEntryRepository(client).create(insert),
    ).resolves.toEqual(holder);
    expect(filters).toEqual([
      ['chapter_id', CHAPTER_A],
      ['proof_path', PATH],
    ]);
  });

  it('throws CreateKeyTakenError, not the path re-read, when the create key is taken (#3984)', async () => {
    const { client, filters } = createClient({
      insertError: {
        code: '23505',
        message:
          'duplicate key value violates unique constraint "idx_service_entries_create_dedupe"',
      },
      reread: holder,
    });

    await expect(
      new SupabaseServiceEntryRepository(client).create({
        ...insert,
        client_message_id: 'key-1',
      }),
    ).rejects.toBeInstanceOf(CreateKeyTakenError);
    expect(filters).toEqual([]);
  });

  it('rethrows when the holder vanished between the insert and the re-read', async () => {
    const { client } = createClient({
      insertError: { code: '23505', message: 'duplicate key value' },
      reread: null,
    });

    await expect(
      new SupabaseServiceEntryRepository(client).create(insert),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('rethrows an error that is not a unique violation', async () => {
    const { client, filters } = createClient({
      insertError: { code: '23503', message: 'foreign key violation' },
      reread: holder,
    });

    await expect(
      new SupabaseServiceEntryRepository(client).create(insert),
    ).rejects.toMatchObject({ code: '23503' });
    expect(filters).toEqual([]);
  });
});

describe('SupabaseServiceEntryRepository — findByChapterFiltered across pages', () => {
  it('reads every entry past the server cap, newest first', async () => {
    const harness = createTenantHarness({
      tables: {
        service_entries: pagedRows(
          (n) => ({
            user_id: USER_SHARED,
            status: 'APPROVED',
            created_at: pagedAt(n),
          }),
          'descending',
        ),
      },
      maxRows: 2,
    });
    const repo = new SupabaseServiceEntryRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findByChapterFiltered(CHAPTER_A, {}),
    );

    expect(rows.map((r) => r.id)).toEqual(pagedIds('descending'));
  });
});

describe('SupabaseServiceEntryRepository — leaderboard across pages', () => {
  it('reads every ranked member past the server cap, in the function order', async () => {
    // Minutes rise with the id, so a read ranked on anything else fails.
    // Members 2 and 3 tie on minutes and their names run against their ids,
    // so the name must decide them; members 0 and 1 tie on both and are canned
    // in reverse id order, so only the `user_id` tie-break orders them.
    const names = ['Same', 'Same', 'Bea', 'Ada', 'Cy'];
    const member = (n: number) => ({
      user_id: pagedId('0a', n),
      member_name: names[n],
      total_minutes: 60 * Math.floor(n / 2),
      entry_count: 1,
    });
    const harness = createTenantHarness({
      tables: seed(),
      rpc: {
        get_service_leaderboard: { data: pagedNs('descending').map(member) },
      },
      maxRows: 2,
    });
    const repo = new SupabaseServiceEntryRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.leaderboard(CHAPTER_A, { startDate: '2026-01-01' }),
    );

    expect(rows).toEqual([4, 3, 2, 0, 1].map(member));
    expect(harness.rpcCalls[0].args).toEqual({
      p_chapter_id: CHAPTER_A,
      p_start_date: '2026-01-01',
      p_end_date: null,
    });
  });

  it('reads a board that fits one page in one request', async () => {
    const harness = createTenantHarness({
      tables: seed(),
      rpc: {
        get_service_leaderboard: {
          data: [
            {
              user_id: USER_SHARED,
              member_name: 'Ada',
              total_minutes: 60,
              entry_count: 1,
            },
          ],
        },
      },
    });
    const repo = new SupabaseServiceEntryRepository(harness.client);

    await repo.leaderboard(CHAPTER_A, {});

    expect(harness.rpcCalls).toHaveLength(1);
  });
});

describe('SupabaseServiceEntryRepository — findPendingWithMemberNames (#6061 step 2)', () => {
  /** An entry in chapter A, and its twin in chapter B. */
  const entry = (n: string, columns: Record<string, unknown>) => {
    const row = {
      user_id: USER_SHARED,
      date: '2026-05-01',
      duration_minutes: 60,
      description: 'Food bank',
      proof_path: null,
      status: 'PENDING',
      reviewed_by: null,
      review_comment: null,
      points_awarded: 0,
      created_at: '2026-01-01T00:00:00.000Z',
      ...columns,
    };
    return [
      inA({ id: `0a000000-0000-4000-8000-0000000000${n}`, ...row }),
      inB({ id: `0b000000-0000-4000-8000-0000000000${n}`, ...row }),
    ];
  };

  it("reads the chapter's pending entries with each member's name, newest first", async () => {
    // The fake serves the embed as stored; PostgREST may hand a to-one
    // embed back as an object or, from an older server, a one-row array.
    const harness = createTenantHarness({
      tables: {
        service_entries: [
          ...entry('a1', {
            created_at: '2026-01-01T00:00:00.000Z',
            member: { display_name: 'Ada' },
          }),
          ...entry('a2', {
            created_at: '2026-01-03T00:00:00.000Z',
            member: [{ display_name: 'Bea' }],
          }),
          ...entry('a3', {
            created_at: '2026-01-02T00:00:00.000Z',
            member: null,
          }),
          ...entry('a4', {
            status: 'APPROVED',
            member: { display_name: 'Approved' },
          }),
        ],
      },
    });
    const repo = new SupabaseServiceEntryRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findPendingWithMemberNames(CHAPTER_A),
    );

    expect(rows.map((row) => [row.id, row.member_name])).toEqual([
      ['0a000000-0000-4000-8000-0000000000a2', 'Bea'],
      ['0a000000-0000-4000-8000-0000000000a3', ''],
      ['0a000000-0000-4000-8000-0000000000a1', 'Ada'],
    ]);
    // The embed is folded into `member_name`, not passed on.
    for (const row of rows) expect(row).not.toHaveProperty('member');
  });
});
