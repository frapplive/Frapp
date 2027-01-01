import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { SUPABASE_CLIENT } from '../supabase.provider';
import { SupabaseScheduledJobsRepository } from './supabase-scheduled-jobs.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const mockBetaOff: { keys: string[] } = { keys: [] };
jest.mock('@repo/validation', () => ({
  ...jest.requireActual<typeof import('@repo/validation')>('@repo/validation'),
  isBetaOffModule: (key: string) => mockBetaOff.keys.includes(key),
}));

const captureException = jest.mocked(Sentry.captureException);

/** Reported fingerprints, in call order. */
function reportedFingerprints(): string[][] {
  return captureException.mock.calls.map(
    ([, context]) => (context as { fingerprint: string[] }).fingerprint,
  );
}

/** Mirrors `SWEEP_PAGE_SIZE` in the repository under test. */
const PAGE_SIZE = 500;

type Page = { data: unknown[] | null; error: unknown };

/**
 * Minimal PostgREST query-builder stand-in: every filter method returns the
 * builder, and the terminal call resolves. `range` records its bounds so the
 * paging walk itself can be asserted.
 */
function makeSupabase(pages: Page[]) {
  const ranges: Array<[number, number]> = [];
  let pageIndex = 0;
  let insertPayload: Record<string, unknown> | null = null;
  let updatePayload: Record<string, unknown> | null = null;
  const deleteFilters: Record<string, unknown> = {};
  let deleting = false;

  const builder: Record<string, unknown> = {};
  for (const method of [
    'select',
    'gte',
    'lte',
    'in',
    'or',
    'order',
    'is',
    'neq',
    'not',
    'gt',
  ]) {
    builder[method] = jest.fn(() => builder);
  }

  builder.eq = jest.fn((column: string, value: unknown) => {
    if (deleting) deleteFilters[column] = value;
    return builder;
  });

  builder.range = jest.fn((from: number, to: number) => {
    ranges.push([from, to]);
    return Promise.resolve(pages[pageIndex++] ?? { data: [], error: null });
  });

  builder.insert = jest.fn((payload: Record<string, unknown>) => {
    insertPayload = payload;
    return Promise.resolve(pages[pageIndex++] ?? { error: null });
  });

  // `claimDispatch` is insert-or-ignore: `upsert(..., { ignoreDuplicates })`
  // then `select`, resolved through `then` below.
  builder.upsert = jest.fn((payload: Record<string, unknown>) => {
    insertPayload = payload;
    return builder;
  });

  builder.delete = jest.fn(() => {
    deleting = true;
    return builder;
  });

  // Like delete, the update path resolves at the end of its chain (here a
  // trailing `.select('id')`), through `then` below.
  builder.update = jest.fn((payload: Record<string, unknown>) => {
    updatePayload = payload;
    return builder;
  });

  // The delete path awaits the end of the `.eq()` chain rather than a
  // terminal method, so the builder itself has to be thenable.
  builder.then = (resolve: (value: Page) => unknown) =>
    resolve(pages[pageIndex++] ?? { data: null, error: null });

  return {
    client: { from: jest.fn(() => builder) },
    ranges,
    getInsertPayload: () => insertPayload,
    getUpdatePayload: () => updatePayload,
    deleteFilters,
    builder: builder as Record<string, jest.Mock>,
  };
}

async function buildRepo(pages: Page[]) {
  const supabase = makeSupabase(pages);
  const mod = await Test.createTestingModule({
    providers: [
      SupabaseScheduledJobsRepository,
      { provide: SUPABASE_CLIENT, useValue: supabase.client },
    ],
  }).compile();
  return { repo: mod.get(SupabaseScheduledJobsRepository), supabase };
}

function rows(count: number, base: Record<string, unknown> = {}) {
  return Array.from({ length: count }, (_, i) => ({
    id: `row-${i}`,
    chapter_id: 'chap-1',
    ...base,
  }));
}

describe('SupabaseScheduledJobsRepository', () => {
  beforeEach(() => {
    captureException.mockClear();
  });

  describe('paging', () => {
    // PostgREST caps responses at max_rows and reports truncation as a plain
    // 200 with a null error, so an unpaged read drops rows silently.
    it('keeps reading until a page comes back empty', async () => {
      const { repo, supabase } = await buildRepo([
        { data: rows(PAGE_SIZE, { due_date: '2026-08-06' }), error: null },
        { data: rows(7, { due_date: '2026-08-06' }), error: null },
      ]);

      const result = await repo.findIncompleteTasksDueBetween(
        '2026-08-01',
        '2026-08-06',
      );

      expect(result).toHaveLength(PAGE_SIZE + 7);
      // Three requests, not two: the 7-row page is *short*, not empty, so it
      // does not prove the rows ran out. The third window also starts at 507 —
      // where the rows actually ended — rather than at a multiple of the page
      // size, which is the half of #1628 that dropped rows outright.
      expect(supabase.ranges).toEqual([
        [0, PAGE_SIZE - 1],
        [PAGE_SIZE, PAGE_SIZE * 2 - 1],
        [PAGE_SIZE + 7, PAGE_SIZE * 2 + 6],
      ]);
    });

    // The direct regression test for #1628. A server whose `max_rows` sits
    // below SWEEP_PAGE_SIZE hands back a short first page; the old loop read
    // that as "no more rows" and silently skipped every due row after it.
    it('does not end the sweep on a short-but-non-empty first page', async () => {
      const { repo, supabase } = await buildRepo([
        // Asked for 500, capped at 200 by the server.
        { data: rows(200, { due_date: '2026-08-06' }), error: null },
        { data: rows(200, { due_date: '2026-08-06' }), error: null },
        { data: rows(50, { due_date: '2026-08-06' }), error: null },
        { data: [], error: null },
      ]);

      const result = await repo.findIncompleteTasksDueBetween(
        '2026-08-01',
        '2026-08-06',
      );

      expect(result).toHaveLength(450);
      // Each window opens where the last one actually ended, never where the
      // request had asked it to end.
      expect(supabase.ranges).toEqual([
        [0, PAGE_SIZE - 1],
        [200, 200 + PAGE_SIZE - 1],
        [400, 400 + PAGE_SIZE - 1],
        [450, 450 + PAGE_SIZE - 1],
      ]);
    });

    it('terminates when the row count is an exact multiple of the page size', async () => {
      const { repo, supabase } = await buildRepo([
        { data: rows(PAGE_SIZE, { due_date: '2026-08-06' }), error: null },
        { data: [], error: null },
      ]);

      const result = await repo.findIncompleteTasksDueBetween(
        '2026-08-01',
        '2026-08-06',
      );

      expect(result).toHaveLength(PAGE_SIZE);
      expect(supabase.ranges).toHaveLength(2);
    });

    // The cost of the guarantee above when the backend sends no count: one
    // extra, empty round-trip once the rows run out. Cheap next to a silently
    // short sweep. With the count, a first page that holds every row is the
    // whole read (#5756; `supabase.utils.spec.ts`).
    it('confirms a short page with one more request before stopping', async () => {
      const { repo, supabase } = await buildRepo([
        { data: rows(3, { due_date: '2026-08-06' }), error: null },
      ]);

      const result = await repo.findIncompleteTasksDueBetween(
        '2026-08-01',
        '2026-08-06',
      );

      expect(result).toHaveLength(3);
      expect(supabase.ranges).toEqual([
        [0, PAGE_SIZE - 1],
        [3, 3 + PAGE_SIZE - 1],
      ]);
    });

    // A partial batch is worse than none: the sweep would treat the missing
    // rows as "nothing to do" and the next tick would not revisit them.
    it('returns nothing when a later page errors, rather than a partial batch', async () => {
      const { repo } = await buildRepo([
        { data: rows(PAGE_SIZE, { due_date: '2026-08-06' }), error: null },
        { data: null, error: { message: 'connection reset' } },
      ]);

      const result = await repo.findIncompleteTasksDueBetween(
        '2026-08-01',
        '2026-08-06',
      );

      expect(result).toEqual([]);
    });

    // Six sweeps share this read, so a down database must be one issue per
    // sweep, not one issue whose events hide which sweeps stopped.
    it('a caught failure that drops work reports to Sentry, once per sweep', async () => {
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      try {
        const down = { data: null, error: { message: 'connection reset' } };
        const { repo } = await buildRepo([down, down]);

        await expect(
          repo.findEventsStartingBetween(
            new Date('2026-08-01T00:00:00.000Z'),
            new Date('2026-08-06T00:00:00.000Z'),
          ),
        ).resolves.toEqual([]);
        await expect(
          repo.findIncompleteTasksDueBetween('2026-08-01', '2026-08-06'),
        ).resolves.toEqual([]);

        expect(captureException).toHaveBeenCalledTimes(2);
        expect(reportedFingerprints().map((f) => f.slice(0, 2))).toEqual([
          ['caught-failure', 'scheduled-sweep-candidate-read:event-reminder'],
          ['caught-failure', 'scheduled-sweep-candidate-read:task'],
        ]);
        expect(error).toHaveBeenCalledWith(
          'event-reminder sweep: event lookup failed: connection reset',
          expect.any(String),
        );
      } finally {
        error.mockRestore();
      }
    });
  });

  // That the filter keeps the right chapters is the integration suite's
  // (`sweep-modules-off`); a beta-off module is off whatever the chapter says.
  it('reads nothing for a module the beta turned off everywhere', async () => {
    const { repo, supabase } = await buildRepo([{ data: [], error: null }]);
    mockBetaOff.keys = ['rush'];
    try {
      await repo.findOwnedOpenRushCandidates();
    } finally {
      mockBetaOff.keys = [];
    }
    expect(supabase.builder.or).toHaveBeenCalledWith('id.is.null', {
      referencedTable: 'chapters',
    });
  });

  describe('findIncompleteTimedTasksDueBetween', () => {
    // The timed reminders' only "done means no reminder" guard (#5279): a
    // task completed before its hour-before push is never read.
    it('reads open tasks only, inside the due_at window', async () => {
      const { repo, supabase } = await buildRepo([{ data: [], error: null }]);
      const from = new Date('2026-08-05T12:00:00.000Z');
      const to = new Date('2026-08-05T13:00:00.000Z');

      await repo.findIncompleteTimedTasksDueBetween(from, to);

      expect(supabase.builder.in).toHaveBeenCalledWith('status', [
        'TODO',
        'IN_PROGRESS',
        'OVERDUE',
      ]);
      expect(supabase.builder.gte).toHaveBeenCalledWith(
        'due_at',
        from.toISOString(),
      );
      expect(supabase.builder.lte).toHaveBeenCalledWith(
        'due_at',
        to.toISOString(),
      );
    });
  });

  describe('findEventsStartingBetween', () => {
    it('reads only timed events that take attendance (#6098)', async () => {
      const { repo, supabase } = await buildRepo([{ data: [], error: null }]);

      await repo.findEventsStartingBetween(
        new Date('2026-08-05T10:00:00Z'),
        new Date('2026-08-05T10:30:00Z'),
      );

      // A dated event's start is a midnight bound, not a time to remind at.
      expect(supabase.builder.eq).toHaveBeenCalledWith('timing', 'timed');
      expect(supabase.builder.eq).toHaveBeenCalledWith('calendar_only', false);
    });

    // The reminder's audience is read from this row, so a column missing here
    // would remind members the event leaves out (#8816).
    it('reads every column that says who the event leaves out', async () => {
      const { repo, supabase } = await buildRepo([{ data: [], error: null }]);

      await repo.findEventsStartingBetween(
        new Date('2026-08-05T10:00:00Z'),
        new Date('2026-08-05T10:30:00Z'),
      );

      const [[columns]] = supabase.builder.select.mock.calls as [[string]];
      expect(columns.split(', ')).toEqual(
        expect.arrayContaining([
          'required_role_ids',
          'optional_role_ids',
          'excluded_role_ids',
          'required_user_ids',
          'optional_user_ids',
          'excluded_user_ids',
          'others_invited',
          'no_base_role',
          'base_role_ids',
          'unheld_role_ids',
        ]),
      );
    });

    it('keeps an event that requires only members with no base role', async () => {
      const row = {
        id: 'evt-1',
        is_mandatory: false,
        required_role_ids: null,
        others_invited: true,
        base_role_ids: ['role-actives'],
      };
      const { repo, supabase } = await buildRepo([
        {
          data: [
            { ...row, no_base_role: 'required' },
            { ...row, id: 'evt-2', no_base_role: 'not_invited' },
          ],
          error: null,
        },
      ]);

      const events = await repo.findEventsStartingBetween(
        new Date('2026-08-05T10:00:00Z'),
        new Date('2026-08-05T10:30:00Z'),
      );

      expect(events.map((event) => event.id)).toEqual(['evt-1']);
      expect(supabase.builder.or).toHaveBeenCalledWith(
        expect.stringContaining('no_base_role.eq.required'),
      );
    });
  });

  describe('findEventsPendingAutoAbsent', () => {
    it('drops events whose required_role_ids is an empty array', async () => {
      const { repo, supabase } = await buildRepo([
        {
          data: [
            {
              id: 'evt-mandatory',
              chapter_id: 'chap-1',
              end_time: '2026-08-05T10:00:00Z',
              is_mandatory: true,
              required_role_ids: null,
              chapters: { enabled_modules: null },
            },
            {
              id: 'evt-targeted',
              chapter_id: 'chap-1',
              end_time: '2026-08-05T10:00:00Z',
              is_mandatory: false,
              required_role_ids: ['role-1'],
              chapters: { enabled_modules: { events: false } },
            },
            {
              // Cleared multi-select: stored as [], not null, so the
              // `not.is.null` filter still matches it server-side.
              id: 'evt-empty-target',
              chapter_id: 'chap-1',
              end_time: '2026-08-05T10:00:00Z',
              is_mandatory: false,
              required_role_ids: [],
            },
          ],
          error: null,
        },
      ]);

      const result = await repo.findEventsPendingAutoAbsent(
        new Date('2026-08-04T12:00:00Z'),
        new Date('2026-08-05T11:45:00Z'),
      );

      expect(result.map((e) => e.id)).toEqual([
        'evt-mandatory',
        'evt-targeted',
      ]);
      // Nobody is held to an event that takes no attendance (#6098).
      expect(supabase.builder.eq).toHaveBeenCalledWith('calendar_only', false);
      expect(supabase.builder.neq).toHaveBeenCalledWith('timing', 'time_tbd');
      // The service only needs these fields; the filter columns stay in the
      // repository.
      expect(result[0]).toEqual({
        id: 'evt-mandatory',
        chapter_id: 'chap-1',
        end_time: '2026-08-05T10:00:00Z',
        events_off: false,
      });
      expect(result[1]?.events_off).toBe(true);
    });
  });

  describe('findExpiredPollsPendingNotice', () => {
    // The fixtures below carry `expires_at` at the top level, as the alias
    // makes PostgREST return it, and the mock ignores the select list. So the
    // alias itself is pinned here: selecting `metadata` instead would leave
    // `row.expires_at` undefined in production and drop every poll as malformed.
    it('selects expires_at out of metadata by alias, not the whole jsonb', async () => {
      const { repo, supabase } = await buildRepo([{ data: [], error: null }]);

      await repo.findExpiredPollsPendingNotice(
        new Date('2026-08-04T12:00:00Z'),
        new Date('2026-08-05T12:00:00Z'),
      );

      expect(supabase.builder.select).toHaveBeenCalledWith(
        'id, channel_id, expires_at:metadata->>expires_at, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id)',
        { count: 'exact' },
      );
    });

    it('extracts chapter_id and expires_at through the chat_channels embed', async () => {
      const { repo } = await buildRepo([
        {
          data: [
            {
              id: 'poll-1',
              channel_id: 'chan-1',
              // The select aliases `metadata->>expires_at`, so PostgREST returns
              // the one field rather than the whole jsonb.
              expires_at: '2026-08-05T10:00:00Z',
              // PostgREST projects a to-one embed as an object.
              chat_channels: { chapter_id: 'chap-1' },
            },
            {
              id: 'poll-2',
              channel_id: 'chan-2',
              expires_at: '2026-08-05T11:00:00Z',
              // Some clients/typings hand back a single-element array instead.
              chat_channels: [{ chapter_id: 'chap-2' }],
            },
          ],
          error: null,
        },
      ]);

      const result = await repo.findExpiredPollsPendingNotice(
        new Date('2026-08-04T12:00:00Z'),
        new Date('2026-08-05T12:00:00Z'),
      );

      expect(result).toEqual([
        {
          id: 'poll-1',
          chapter_id: 'chap-1',
          channel_id: 'chan-1',
          expires_at: '2026-08-05T10:00:00Z',
        },
        {
          id: 'poll-2',
          chapter_id: 'chap-2',
          channel_id: 'chan-2',
          expires_at: '2026-08-05T11:00:00Z',
        },
      ]);
    });

    it('drops a row missing its embed or expires_at rather than throwing', async () => {
      const { repo } = await buildRepo([
        {
          data: [
            {
              id: 'poll-no-embed',
              channel_id: 'chan-1',
              expires_at: '2026-08-05T10:00:00Z',
              chat_channels: null,
            },
            {
              id: 'poll-no-expiry',
              channel_id: 'chan-1',
              expires_at: null,
              chat_channels: { chapter_id: 'chap-1' },
            },
            {
              id: 'poll-ok',
              channel_id: 'chan-1',
              expires_at: '2026-08-05T10:00:00Z',
              chat_channels: { chapter_id: 'chap-1' },
            },
          ],
          error: null,
        },
      ]);

      const result = await repo.findExpiredPollsPendingNotice(
        new Date('2026-08-04T12:00:00Z'),
        new Date('2026-08-05T12:00:00Z'),
      );

      expect(result.map((r) => r.id)).toEqual(['poll-ok']);
    });
  });

  describe('findUnendedFindTimes (#9181)', () => {
    it('hands back each card with its channel and chapter apart, and drops one with no channel', async () => {
      const channel = {
        id: 'chan-1',
        type: 'GROUP_DM',
        member_ids: ['u'],
        who_can_see: null,
        who_can_post: null,
        archived_at: null,
        is_audit_log: false,
      };
      const embed = { ...channel, chapter_id: 'chap-1' };
      const { repo } = await buildRepo([
        {
          data: [
            { id: 'a', payload: { on_end: 'ask' }, chat_channels: embed },
            { id: 'b', payload: {}, chat_channels: [embed] },
            { id: 'c', payload: {}, chat_channels: null },
          ],
          error: null,
        },
      ]);

      expect(await repo.findUnendedFindTimes()).toEqual([
        { id: 'a', chapter_id: 'chap-1', channel, payload: { on_end: 'ask' } },
        { id: 'b', chapter_id: 'chap-1', channel, payload: {} },
      ]);
    });
  });

  describe('findChaptersWithStalePalette', () => {
    it('asks for unstamped or older rows, with the seed read as text, in id order', async () => {
      const { repo, supabase } = await buildRepo([
        { data: [{ id: 'ch-1', seed: '#8B0000' }], error: null },
      ]);

      const result = await repo.findChaptersWithStalePalette(3);

      expect(result).toEqual([{ id: 'ch-1', seed: '#8B0000' }]);
      expect(supabase.client.from).toHaveBeenCalledWith('chapters');
      // `->>`, not `->`: the seed is compared as text by the guarded write, so
      // it has to be read as text too.
      expect(supabase.builder.select).toHaveBeenCalledWith(
        'id, seed:branding->colors->>accent',
        { count: 'exact' },
      );
      expect(supabase.builder.or).toHaveBeenCalledWith(
        'theme_palette_engine_version.is.null,theme_palette_engine_version.lt.3',
      );
      expect(supabase.builder.order).toHaveBeenCalledWith('id', {
        ascending: true,
      });
    });

    it('returns nothing on a read failure, so the sweep writes nothing', async () => {
      const { repo } = await buildRepo([
        { data: null, error: { message: 'boom' } },
      ]);

      await expect(repo.findChaptersWithStalePalette(1)).resolves.toEqual([]);
    });
  });

  describe('writeRecomputedPalette', () => {
    const columns = {
      theme_palette: { '--accent-primary': '#C34437' },
      theme_palette_engine_version: 2,
    };

    it('writes only while the row is still stale and its seed unchanged', async () => {
      const { repo, supabase } = await buildRepo([
        { data: [{ id: 'ch-1' }], error: null },
      ]);

      const written = await repo.writeRecomputedPalette(
        { id: 'ch-1', seed: '#8B0000' },
        columns,
      );

      expect(written).toBe(true);
      expect(supabase.getUpdatePayload()).toEqual(columns);
      expect(supabase.builder.eq).toHaveBeenCalledWith('id', 'ch-1');
      expect(supabase.builder.or).toHaveBeenCalledWith(
        'theme_palette_engine_version.is.null,theme_palette_engine_version.lt.2',
      );
      expect(supabase.builder.eq).toHaveBeenCalledWith(
        'branding->colors->>accent',
        '#8B0000',
      );
      // Returns the matched rows, which is how a lost race is told apart.
      expect(supabase.builder.select).toHaveBeenCalledWith('id');
    });

    it('guards a chapter with no accent on the accent still being absent', async () => {
      const { repo, supabase } = await buildRepo([
        { data: [{ id: 'ch-1' }], error: null },
      ]);

      await repo.writeRecomputedPalette({ id: 'ch-1', seed: null }, columns);

      // `eq(null)` would compile to `= null`, which matches nothing.
      expect(supabase.builder.is).toHaveBeenCalledWith(
        'branding->colors->>accent',
        null,
      );
      expect(supabase.builder.eq).not.toHaveBeenCalledWith(
        'branding->colors->>accent',
        expect.anything(),
      );
    });

    it('reports a lost race as not written, without throwing', async () => {
      const { repo } = await buildRepo([{ data: [], error: null }]);

      await expect(
        repo.writeRecomputedPalette({ id: 'ch-1', seed: '#8B0000' }, columns),
      ).resolves.toBe(false);
    });

    it('throws a database error for the sweep to log against the row', async () => {
      const failure = { message: 'boom', code: '57014' };
      const { repo } = await buildRepo([{ data: null, error: failure }]);

      await expect(
        repo.writeRecomputedPalette({ id: 'ch-1', seed: '#8B0000' }, columns),
      ).rejects.toMatchObject({
        name: 'SupabaseQueryError',
        code: '57014',
        message: '57014: boom',
      });
    });

    it('refuses a non-integer engine version rather than interpolate it into a filter', async () => {
      const { repo } = await buildRepo([]);

      await expect(
        repo.writeRecomputedPalette(
          { id: 'ch-1', seed: '#8B0000' },
          { ...columns, theme_palette_engine_version: 1.5 },
        ),
      ).rejects.toThrow('engine version must be an integer');
    });
  });

  describe('claimDispatch', () => {
    it('claims the reminder and records the due date in the key', async () => {
      const { repo, supabase } = await buildRepo([
        { data: [{ entity_id: 'inv-1' }], error: null },
      ]);

      const claimed = await repo.claimDispatch(
        'chap-1',
        'TASK',
        'inv-1',
        'DUE_SOON',
        '2026-08-06',
      );

      expect(claimed).toBe(true);
      expect(supabase.getInsertPayload()).toEqual({
        chapter_id: 'chap-1',
        entity_type: 'TASK',
        entity_id: 'inv-1',
        threshold: 'DUE_SOON',
        due_date: '2026-08-06',
      });
      expect(supabase.builder.upsert).toHaveBeenCalledWith(expect.anything(), {
        onConflict: 'entity_type,entity_id,threshold,due_date',
        ignoreDuplicates: true,
      });
    });

    // The ordinary case on every sweep after the first: `on conflict do
    // nothing` returns no row, so Postgres logs no unique-violation error.
    it('loses the claim when the insert returns no row', async () => {
      const { repo } = await buildRepo([{ data: [], error: null }]);

      await expect(
        repo.claimDispatch('chap-1', 'TASK', 'task-1', 'OVERDUE', '2026-08-04'),
      ).resolves.toBe(false);
      expect(reportedFingerprints()).toEqual([]);
    });

    it('loses the claim on a unique violation without treating it as an error', async () => {
      const { repo } = await buildRepo([
        { data: null, error: { code: '23505' } },
      ]);

      await expect(
        repo.claimDispatch('chap-1', 'TASK', 'task-1', 'OVERDUE', '2026-08-04'),
      ).resolves.toBe(false);
    });

    // An insert whose outcome is unknown must not authorize a send: a
    // duplicate reminder is worse than a missed one.
    it('does not claim when the insert fails for any other reason', async () => {
      const { repo } = await buildRepo([
        { data: null, error: { code: '08006', message: 'connection failure' } },
      ]);

      await expect(
        repo.claimDispatch('chap-1', 'TASK', 'task-1', 'OVERDUE', '2026-08-04'),
      ).resolves.toBe(false);
      expect(reportedFingerprints()[0]?.slice(0, 2)).toEqual([
        'caught-failure',
        'scheduled-dispatch-claim-failed:task.overdue',
      ]);
    });
  });

  describe('releaseDispatch', () => {
    it('deletes exactly the claimed row', async () => {
      const { repo, supabase } = await buildRepo([{ data: null, error: null }]);

      await repo.releaseDispatch(
        'chap-1',
        'EVENT',
        'evt-1',
        'AUTO_ABSENT',
        '2026-08-05',
      );

      expect(supabase.deleteFilters).toEqual({
        chapter_id: 'chap-1',
        entity_type: 'EVENT',
        entity_id: 'evt-1',
        threshold: 'AUTO_ABSENT',
        due_date: '2026-08-05',
      });
    });

    // A failed release strands the claim, so the reminder is never sent.
    it('reports a failed release, without throwing', async () => {
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      try {
        const { repo } = await buildRepo([
          {
            data: null,
            error: { code: '08006', message: 'connection failure' },
          },
        ]);

        await expect(
          repo.releaseDispatch(
            'chap-1',
            'EVENT',
            'evt-1',
            'AUTO_ABSENT',
            '2026-08-05',
          ),
        ).resolves.toBeUndefined();

        expect(captureException).toHaveBeenCalledTimes(1);
        expect(reportedFingerprints()[0]?.slice(0, 2)).toEqual([
          'caught-failure',
          'scheduled-dispatch-release-failed:event.auto-absent',
        ]);
      } finally {
        error.mockRestore();
      }
    });
  });
});

/**
 * Tenant-scope half of this file. Sweeps (`findEventsPendingAutoAbsent`,
 * `findIncompleteTasksDueBetween`,
 * `findExpiredPollsPendingNotice`) are cross-chapter by design: the worker
 * has no caller chapter and pages every tenant. Those paths are
 * characterised as unscoped, not asserted with `expectTenantScoped`.
 *
 * `claimDispatch` and `releaseDispatch` are the tenant-bound writes: they
 * insert and delete `scheduled_notification_dispatches` with the chapter
 * taken from the sweep row, not from ambient context. A colliding twin in
 * another chapter is neither claimed nor released.
 */

const EVENT_A = '0a000000-0000-4000-8000-000000000220';
const EVENT_B = '0b000000-0000-4000-8000-000000000220';
const DISPATCH_A = '0a000000-0000-4000-8000-000000000222';
const DISPATCH_B = '0b000000-0000-4000-8000-000000000222';
const DISPATCH_ENTITY = '0c000000-0000-4000-8000-000000000223';
const TASK_A = '0a000000-0000-4000-8000-000000000224';
const TASK_B = '0b000000-0000-4000-8000-000000000224';
const CHANNEL_A = '0a000000-0000-4000-8000-000000000225';
const CHANNEL_B = '0b000000-0000-4000-8000-000000000225';
const POLL_A = '0a000000-0000-4000-8000-000000000226';
const POLL_B = '0b000000-0000-4000-8000-000000000226';

const tenantSeed = () => ({
  // The tenant table itself, keyed on its own `id` (`tenantColumns` below):
  // colliding twins for the stale-palette sweep.
  chapters: [
    {
      id: CHAPTER_A,
      name: 'Alpha',
      university: 'State U',
      branding: { colors: { accent: '#8B0000' } },
      theme_palette: { '--accent-primary': '#8B0000' },
      theme_palette_engine_version: null,
      synthetic: false,
    },
    {
      id: CHAPTER_B,
      name: 'Alpha',
      university: 'State U',
      branding: { colors: { accent: '#8B0000' } },
      theme_palette: { '--accent-primary': '#8B0000' },
      theme_palette_engine_version: null,
      synthetic: false,
    },
  ],
  events: [
    inA({
      id: EVENT_A,
      name: 'Chapter meeting',
      description: null,
      location: 'House',
      start_time: '2026-09-01T18:00:00.000Z',
      end_time: '2026-09-01T19:00:00.000Z',
      timing: 'timed',
      calendar_only: false,
      point_value: 10,
      is_mandatory: true,
      required_role_ids: [],
      created_at: '2026-01-01T00:00:00.000Z',
    }),
    inB({
      id: EVENT_B,
      name: 'Chapter meeting',
      description: null,
      location: 'House',
      start_time: '2026-09-01T18:00:00.000Z',
      end_time: '2026-09-01T19:00:00.000Z',
      timing: 'timed',
      calendar_only: false,
      point_value: 10,
      is_mandatory: true,
      required_role_ids: [],
      created_at: '2026-01-01T00:00:00.000Z',
    }),
  ],
  scheduled_notification_dispatches: [
    inA({
      id: DISPATCH_A,
      entity_type: 'TASK',
      entity_id: DISPATCH_ENTITY,
      threshold: 'DUE_SOON',
      due_date: '2026-09-01',
      dispatched_at: '2026-08-31T12:00:00.000Z',
    }),
    inB({
      id: DISPATCH_B,
      entity_type: 'TASK',
      entity_id: DISPATCH_ENTITY,
      threshold: 'DUE_SOON',
      due_date: '2026-09-01',
      dispatched_at: '2026-08-31T12:00:00.000Z',
    }),
  ],
  tasks: [
    inA({
      id: TASK_A,
      title: 'Collect dues',
      description: null,
      assignee_id: USER_SHARED,
      created_by: USER_SHARED,
      due_date: '2026-09-15',
      status: 'TODO',
      point_reward: 5,
      points_awarded: false,
      completed_at: null,
      confirmed_at: null,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
    inB({
      id: TASK_B,
      title: 'Collect dues',
      description: null,
      assignee_id: USER_SHARED,
      created_by: USER_SHARED,
      due_date: '2026-09-15',
      status: 'TODO',
      point_reward: 5,
      points_awarded: false,
      completed_at: null,
      confirmed_at: null,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
  ],
  chat_channels: [
    inA({ id: CHANNEL_A, name: 'general', type: 'PUBLIC' }),
    inB({ id: CHANNEL_B, name: 'general', type: 'PUBLIC' }),
  ],
  chat_messages: [
    inA({
      id: POLL_A,
      channel_id: CHANNEL_A,
      sender_id: USER_SHARED,
      content: 'Pizza or tacos?',
      type: 'POLL',
      metadata: {
        question: 'Pizza or tacos?',
        options: ['Pizza', 'Tacos'],
        choice_mode: 'single',
        expires_at: '2026-09-01T00:00:00.000Z',
      },
      is_deleted: false,
      created_at: '2026-01-01T00:00:00.000Z',
      // How PostgREST projects `chat_channels!inner(chapter_id)` back onto
      // the row — the harness resolves an embed from whatever the seed row
      // carries, it does not perform the join itself. Likewise the
      // `expires_at:metadata->>expires_at` alias: the harness ignores the
      // select list, so the seed carries the projected field.
      expires_at: '2026-09-01T00:00:00.000Z',
      chat_channels: { chapter_id: CHAPTER_A },
    }),
    inB({
      id: POLL_B,
      channel_id: CHANNEL_B,
      sender_id: USER_SHARED,
      content: 'Pizza or tacos?',
      type: 'POLL',
      metadata: {
        question: 'Pizza or tacos?',
        options: ['Pizza', 'Tacos'],
        choice_mode: 'single',
        expires_at: '2026-09-01T00:00:00.000Z',
      },
      is_deleted: false,
      created_at: '2026-01-01T00:00:00.000Z',
      expires_at: '2026-09-01T00:00:00.000Z',
      chat_channels: { chapter_id: CHAPTER_B },
    }),
  ],
});

describe('SupabaseScheduledJobsRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseScheduledJobsRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: tenantSeed(),
      tenantColumns: { chapters: 'id' },
      // `chat_messages` has no `chapter_id`; resolved through `chat_channels`
      // the same way `SupabaseChatMessageRepository`'s tenant-scope spec does.
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    repo = new SupabaseScheduledJobsRepository(harness.client);
  });

  it('findEventsPendingAutoAbsent is a cross-chapter sweep (characterised)', async () => {
    const rows = await repo.findEventsPendingAutoAbsent(
      new Date('2026-09-01T00:00:00.000Z'),
      new Date('2026-09-02T00:00:00.000Z'),
    );

    expect(rows.map((r) => r.id).sort()).toEqual([EVENT_A, EVENT_B].sort());
    const [op] = harness.ops;
    expect(op.filters.some((f) => f.column === 'chapter_id')).toBe(false);
  });

  it('findIncompleteTasksDueBetween is a cross-chapter sweep (characterised)', async () => {
    const rows = await repo.findIncompleteTasksDueBetween(
      '2026-09-01',
      '2026-09-30',
    );

    expect(rows.map((r) => r.id).sort()).toEqual([TASK_A, TASK_B].sort());
    const [op] = harness.ops;
    expect(op.filters.some((f) => f.column === 'chapter_id')).toBe(false);
    // A timed task is the five-minute sweep's, not the daily one's (#4788).
    expect(op.filters).toContainEqual(
      expect.objectContaining({ column: 'due_at' }),
    );
  });

  it('findExpiredPollsPendingNotice is a cross-chapter sweep (characterised)', async () => {
    const rows = await repo.findExpiredPollsPendingNotice(
      new Date('2026-08-01T00:00:00.000Z'),
      new Date('2026-09-15T00:00:00.000Z'),
    );

    expect(rows.map((r) => r.id).sort()).toEqual([POLL_A, POLL_B].sort());
    const [op] = harness.ops;
    expect(op.filters.some((f) => f.column === 'chapter_id')).toBe(false);
  });

  it('findChaptersWithStalePalette is a cross-chapter sweep (characterised)', async () => {
    const rows = await repo.findChaptersWithStalePalette(1);

    expect(rows.map((r) => r.id).sort()).toEqual([CHAPTER_A, CHAPTER_B].sort());
    const [op] = harness.ops;
    expect(op.filters.some((f) => f.column === 'id')).toBe(false);
  });

  it('writeRecomputedPalette writes only the chapter the sweep row names', async () => {
    const written = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.writeRecomputedPalette(
        { id: CHAPTER_B, seed: '#8B0000' },
        {
          theme_palette: { '--accent-primary': '#C34437' },
          theme_palette_engine_version: 1,
        },
      ),
    );

    expect(written).toBe(true);
    const byId = new Map(harness.rows('chapters').map((r) => [r.id, r]));
    expect(byId.get(CHAPTER_B)?.theme_palette_engine_version).toBe(1);
    expect(byId.get(CHAPTER_A)?.theme_palette_engine_version).toBeNull();
    expect(byId.get(CHAPTER_A)?.theme_palette).toEqual({
      '--accent-primary': '#8B0000',
    });
  });

  it('claimDispatch writes the dispatch row under the given chapter', async () => {
    const claimed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.claimDispatch(
        CHAPTER_B,
        'EVENT',
        EVENT_B,
        'AUTO_ABSENT',
        '2026-09-01',
      ),
    );

    expect(claimed).toBe(true);
    const inserted = harness
      .rows('scheduled_notification_dispatches')
      .filter((r) => r.entity_type === 'EVENT');
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.chapter_id).toBe(CHAPTER_B);
    expect(
      harness
        .rows('scheduled_notification_dispatches')
        .find((r) => r.id === DISPATCH_A)?.chapter_id,
    ).toBe(CHAPTER_A);
  });

  it('releaseDispatch leaves another chapter dispatch in place', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.releaseDispatch(
        CHAPTER_B,
        'TASK',
        DISPATCH_ENTITY,
        'DUE_SOON',
        '2026-09-01',
      ),
    );

    const remaining = harness.rows('scheduled_notification_dispatches');
    expect(remaining.map((r) => r.id).sort()).toEqual([DISPATCH_A]);
    expect(remaining[0]?.chapter_id).toBe(CHAPTER_A);
  });
});
