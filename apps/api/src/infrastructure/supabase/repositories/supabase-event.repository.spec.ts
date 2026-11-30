import { SupabaseEventRepository } from './supabase-event.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `events`. `events.chapter_id` is also the only thing that
 * scopes `event_attendance`, which carries no chapter of its own — so this
 * repository's filters are load-bearing for a table beyond its own.
 */

const EVENT_A = '0a000000-0000-4000-8000-000000000070';
const EVENT_B = '0b000000-0000-4000-8000-000000000070';
// A member of both chapters, who made one event in each.
const MAKER = '0c000000-0000-4000-8000-000000000070';

const seed = () => ({
  events: [
    inA({
      id: EVENT_A,
      name: 'Chapter meeting',
      description: null,
      location: 'House',
      start_time: '2026-09-01T18:00:00.000Z',
      end_time: '2026-09-01T19:00:00.000Z',
      point_value: 10,
      is_mandatory: true,
      required_role_ids: [],
      created_by: MAKER,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
    inB({
      id: EVENT_B,
      name: 'Chapter meeting',
      description: null,
      location: 'House',
      start_time: '2026-09-01T18:00:00.000Z',
      end_time: '2026-09-01T19:00:00.000Z',
      point_value: 10,
      is_mandatory: true,
      required_role_ids: [],
      created_by: MAKER,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
  ],
});

describe('SupabaseEventRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseEventRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseEventRepository(harness.client);
  });

  it('findByChapter returns only the caller chapter calendar', async () => {
    const events = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapter(CHAPTER_B),
    );

    expect(events.map((e) => e.id)).toEqual([EVENT_B]);
  });

  it('findByChapter keeps the chapter predicate alongside a time window', async () => {
    // Both chapters' events sit inside the window; only the chapter separates them.
    const inside = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapter(CHAPTER_B, {
        endsAfter: '2026-09-01T00:00:00.000Z',
        startsBefore: '2026-09-02T00:00:00.000Z',
      }),
    );
    // An event that ended before the window, or starts after it, is left out.
    const after = await repo.findByChapter(CHAPTER_B, {
      endsAfter: '2026-09-02T00:00:00.000Z',
      startsBefore: '2026-09-30T00:00:00.000Z',
    });
    const before = await repo.findByChapter(CHAPTER_B, {
      endsAfter: '2026-08-01T00:00:00.000Z',
      startsBefore: '2026-08-31T00:00:00.000Z',
    });

    expect(inside.map((e) => e.id)).toEqual([EVENT_B]);
    expect(after).toEqual([]);
    expect(before).toEqual([]);
  });

  it('findByIds returns only the ids that are in the caller chapter', async () => {
    const events = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByIds([EVENT_A, EVENT_B], CHAPTER_B),
    );

    expect(events.map((e) => e.id)).toEqual([EVENT_B]);
    expect(await repo.findByIds([], CHAPTER_B)).toEqual([]);
  });

  it('findById refuses an id belonging to another chapter', async () => {
    // `AttendanceService` treats a null here as "event not found" and is what
    // keeps every attendance read and write inside the chapter.
    const foreign = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findById(EVENT_A, CHAPTER_B),
    );

    expect(foreign).toBeNull();
  });

  it('delete leaves another chapter event in place', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.delete(EVENT_A, CHAPTER_B),
    );

    expect(
      harness
        .rows('events')
        .map((e) => e.id)
        .sort(),
    ).toEqual([EVENT_A, EVENT_B].sort());
  });

  // A series' occurrences must land together or not at all (#3235): one
  // array insert, which PostgREST runs as a single INSERT statement.
  it('createMany sends every occurrence in one insert', async () => {
    const occurrence = (n: number) =>
      inB({
        id: `0b000000-0000-4000-8000-00000000007${n}`,
        name: 'Chapter meeting',
        start_time: `2026-09-0${n + 1}T18:00:00.000Z`,
        end_time: `2026-09-0${n + 1}T19:00:00.000Z`,
        parent_event_id: EVENT_B,
      });

    const created = await repo.createMany([occurrence(1), occurrence(2)]);

    const inserts = harness.ops.filter((op) => op.mode === 'insert');
    expect(inserts).toHaveLength(1);
    expect(inserts[0].payload).toHaveLength(2);
    expect(created.map((e) => e.id)).toEqual([
      '0b000000-0000-4000-8000-000000000071',
      '0b000000-0000-4000-8000-000000000072',
    ]);
  });

  it('createMany writes nothing for an empty list', async () => {
    await expect(repo.createMany([])).resolves.toEqual([]);

    expect(harness.ops).toEqual([]);
  });

  // The carry and the delete are one RPC, so they commit together (#4620).
  it('deleteReplacedOccurrences passes the chapter and the pairs to the RPC', async () => {
    const dropped = await repo.deleteReplacedOccurrences([EVENT_B], CHAPTER_B, [
      { from: EVENT_B, to: EVENT_A },
    ]);

    expect(harness.rpcCalls).toHaveLength(1);
    expect(harness.rpcCalls[0].args).toEqual({
      p_chapter_id: CHAPTER_B,
      p_old_ids: [EVENT_B],
      p_from_ids: [EVENT_B],
      p_to_ids: [EVENT_A],
    });
    expect(dropped).toEqual([]);
  });

  it('deleteReplacedOccurrences calls nothing for an empty list', async () => {
    await expect(
      repo.deleteReplacedOccurrences([], CHAPTER_B, []),
    ).resolves.toEqual([]);

    expect(harness.rpcCalls).toEqual([]);
  });
});

describe('SupabaseEventRepository — Activity’s event reads in one call (#6061)', () => {
  const READS = {
    invited: [{ id: EVENT_B }],
    made: [],
    ended: [],
    alumni_role_id: null,
    attendance: [],
  };
  const WINDOWS = {
    invited: {
      endsAfter: '2026-09-01T00:00:00.000Z',
      startsBefore: '2026-09-15T00:00:00.000Z',
    },
    made: { endsAfter: '2026-09-01T12:00:00.000Z', limit: 200 },
    ended: null,
  };

  it('calls activity_event_reads once, inside the chapter, for the caller', async () => {
    const harness = createTenantHarness({
      tables: {},
      rpc: { activity_event_reads: { data: READS } },
    });
    const repo = new SupabaseEventRepository(harness.client);

    const reads = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.readActivityEvents(CHAPTER_B, MAKER, {
        ...WINDOWS,
        ended: {
          endsAfter: '2026-08-02T12:00:00.000Z',
          startsBefore: '2026-09-01T12:00:00.000Z',
        },
      }),
    );

    expect(reads).toEqual(READS);
    expect(harness.ops).toHaveLength(0);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'activity_event_reads',
        args: {
          p_chapter_id: CHAPTER_B,
          p_user_id: MAKER,
          p_invited_ends_after: '2026-09-01T00:00:00.000Z',
          p_invited_starts_before: '2026-09-15T00:00:00.000Z',
          p_made_ends_after: '2026-09-01T12:00:00.000Z',
          p_made_limit: 200,
          p_ended_ends_after: '2026-08-02T12:00:00.000Z',
          p_ended_starts_before: '2026-09-01T12:00:00.000Z',
        },
      },
    ]);
  });

  it('asks for no events on a list it has no window for', async () => {
    const harness = createTenantHarness({
      tables: {},
      rpc: { activity_event_reads: { data: READS } },
    });
    const repo = new SupabaseEventRepository(harness.client);

    await repo.readActivityEvents(CHAPTER_B, MAKER, WINDOWS);
    // Events off: only Minutes' ended window is read.
    await repo.readActivityEvents(CHAPTER_B, MAKER, {
      invited: null,
      made: null,
      ended: {
        endsAfter: '2026-08-02T12:00:00.000Z',
        startsBefore: '2026-09-01T12:00:00.000Z',
      },
    });

    expect(harness.rpcCalls[0]?.args).toMatchObject({
      p_ended_ends_after: null,
      p_ended_starts_before: null,
    });
    expect(harness.rpcCalls[1]?.args).toMatchObject({
      p_invited_ends_after: null,
      p_invited_starts_before: null,
      p_made_ends_after: null,
      p_ended_ends_after: '2026-08-02T12:00:00.000Z',
    });
  });

  it('throws on a database error rather than reading it as no events', async () => {
    const harness = createTenantHarness({
      tables: {},
      rpc: {
        activity_event_reads: { error: { message: 'boom', code: 'XX000' } },
      },
    });
    const repo = new SupabaseEventRepository(harness.client);

    await expect(
      repo.readActivityEvents(CHAPTER_B, MAKER, WINDOWS),
    ).rejects.toThrow('boom');
  });
});

/** Five rows read through a server cap of two rows a page: three pages and
 * an end, so a read that stops at PostgREST's cap loses rows. Pairs share a
 * timestamp, so the `id` tie-break decides the order across a page boundary. */
const PAGED = 5;
const pagedId = (prefix: string, n: number) =>
  `${prefix}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pagedAt = (n: number) =>
  new Date(Date.UTC(2026, 0, 1, 0, 0, Math.floor(n / 2))).toISOString();
const pagedRows = (row: (n: number) => Record<string, unknown>) =>
  Array.from({ length: PAGED }, (_, n) => [
    inA({ id: pagedId('0a', n), ...row(n) }),
    inB({ id: pagedId('0b', n), ...row(n) }),
  ]).flat();
const ascending = (prefix = '0a') =>
  Array.from({ length: PAGED }, (_, n) => pagedId(prefix, n));
const descending = (prefix = '0a') => ascending(prefix).reverse();

describe('SupabaseEventRepository — findByChapter across pages', () => {
  it('reads every event past the server cap, in start order', async () => {
    const harness = createTenantHarness({
      tables: {
        events: pagedRows((n) => ({
          start_time: pagedAt(n),
          end_time: pagedAt(n),
        })),
      },
      maxRows: 2,
    });
    const repo = new SupabaseEventRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findByChapter(CHAPTER_A),
    );

    expect(rows.map((r) => r.id)).toEqual(ascending());
  });
});
