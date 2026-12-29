import { SupabaseMeetingRepository } from './supabase-meeting.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `meetings` and `meeting_templates` (#4312). Minutes are
 * read by a meeting's audience, so a chapter filter that slipped would hand
 * one chapter's Exec minutes to another.
 */

const MEETING_A = '0a000000-0000-4000-8000-000000000090';
const MEETING_B = '0b000000-0000-4000-8000-000000000090';
// The same event id in both chapters, so only the chapter filter separates
// them (the harness's rule for twins).
const EVENT = '0c000000-0000-4000-8000-000000000091';
const UPDATED = '2026-11-10T00:00:00.000Z';
const RECORDED = '0d000000-0000-4000-8000-000000000092';
const FAILED = '0d000000-0000-4000-8000-000000000093';

const row = {
  event_name: 'Chapter meeting',
  event_start_time: '2026-11-09T00:00:00.000Z',
  meeting_type: 'chapter',
  other_label: null,
  status: 'draft',
  content: { summary: 'Secret' },
  created_by: null,
  updated_by: null,
  posted_by: null,
  posted_at: null,
  created_at: UPDATED,
  updated_at: UPDATED,
};

const seed = () => ({
  meetings: [
    inA({ id: MEETING_A, event_id: EVENT, ...row }),
    inB({ id: MEETING_B, event_id: EVENT, ...row }),
  ],
  // The same meeting ids in both chapters, so only the chapter filter
  // separates them; one recording failed in each.
  meeting_recordings: [
    inA({ id: 'rec-a', meeting_id: RECORDED, status: 'ready' }),
    inB({ id: 'rec-b', meeting_id: RECORDED, status: 'ready' }),
    inA({ id: 'failed-a', meeting_id: FAILED, status: 'failed' }),
    inB({ id: 'failed-b', meeting_id: FAILED, status: 'failed' }),
  ],
  // The table's key is chapter_id; the harness tracks rows by an id.
  meeting_templates: [
    inA({
      id: 'tpl-a',
      sections: ['summary'],
      updated_by: null,
      updated_at: UPDATED,
    }),
    inB({
      id: 'tpl-b',
      sections: ['summary'],
      updated_by: null,
      updated_at: UPDATED,
    }),
  ],
});

describe('SupabaseMeetingRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseMeetingRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseMeetingRepository(harness.client);
  });

  it("findByChapter returns only the caller chapter's minutes", async () => {
    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapter(CHAPTER_B, 10),
    );
    expect(rows.map((r) => r.id)).toEqual([MEETING_B]);
  });

  it('findByChapter selects without transcript, sets has_transcript, orders newest first with id tie-breaker, cuts at limit, and scopes both reads to the chapter', async () => {
    const posted = { ...row, status: 'posted' };
    const seeded = [
      {
        ...posted,
        id: 'newest-heard',
        event_start_time: '2026-11-20T00:00:00.000Z',
        transcript: 'Speaker 1: hello',
      },
      {
        ...posted,
        id: 'middle-quiet',
        event_start_time: '2026-11-15T00:00:00.000Z',
        transcript: null,
      },
      {
        ...posted,
        id: 'oldest-heard',
        event_start_time: '2026-11-10T00:00:00.000Z',
        // Recorded, and what readers see of it is still being made.
        transcript: '',
      },
    ];
    harness = createTenantHarness({
      tables: {
        meetings: seeded.flatMap((item) => [
          inA({ ...item, id: `${item.id}-a`, event_id: null }),
          inB({ ...item, id: `${item.id}-b`, event_id: null }),
        ]),
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);
    const from = jest.spyOn(harness.client, 'from');

    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapter(CHAPTER_B, 2),
    );
    expect(harness.ops.filter((op) => op.mode === 'select')).toHaveLength(2);
    expect(found.map((r) => [r.id, r.has_transcript])).toEqual([
      ['newest-heard-b', true],
      ['middle-quiet-b', false],
    ]);

    const builders = from.mock.results.map(
      (r) => r.value as { select: jest.Mock; order: jest.Mock },
    );
    expect(builders).toHaveLength(2);
    for (const builder of builders) {
      const [columns] = builder.select.mock.calls[0] as [string];
      expect(columns).toEqual(expect.any(String));
      expect(columns).not.toContain('*');
      expect(columns).not.toContain('transcript');
      expect(builder.order).toHaveBeenLastCalledWith('id', {
        ascending: true,
      });
    }
  });

  it("findDrafts returns only the caller chapter's drafts that have an event (#6434)", async () => {
    harness = createTenantHarness({
      tables: {
        ...seed(),
        meetings: [
          inA({ id: MEETING_A, event_id: EVENT, ...row }),
          inB({ id: MEETING_B, event_id: EVENT, ...row }),
          inA({ id: 'posted-a', event_id: EVENT, ...row, status: 'posted' }),
          inB({ id: 'posted-b', event_id: EVENT, ...row, status: 'posted' }),
          inA({ id: 'loose-a', event_id: null, ...row }),
          inB({ id: 'loose-b', event_id: null, ...row }),
          // A newer draft in each, so the limit keeps the newest.
          inA({
            id: 'newer-a',
            event_id: EVENT,
            ...row,
            event_start_time: '2026-11-20T00:00:00.000Z',
          }),
          inB({
            id: 'newer-b',
            event_id: EVENT,
            ...row,
            event_start_time: '2026-11-20T00:00:00.000Z',
          }),
        ],
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);
    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findDrafts(CHAPTER_B, 10),
    );
    expect(rows.map((r) => r.id)).toEqual(['newer-b', MEETING_B]);
    expect((await repo.findDrafts(CHAPTER_B, 1)).map((r) => r.id)).toEqual([
      'newer-b',
    ]);
  });

  it('findPostedSince returns only the caller chapter’s posted minutes in the window', async () => {
    const posted = { ...row, status: 'posted' };
    const rows = [
      { id: 'recent', event_id: null, ...posted },
      // Posted, but for a meeting before the window.
      {
        id: 'old',
        event_id: null,
        ...posted,
        event_start_time: '2026-08-01T00:00:00.000Z',
      },
      // In the window, still a draft.
      { id: 'draft', event_id: null, ...row },
    ];
    harness = createTenantHarness({
      tables: {
        meetings: [
          ...rows.map((item) => inA({ ...item, id: `${item.id}-a` })),
          ...rows.map((item) => inB({ ...item, id: `${item.id}-b` })),
        ],
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findPostedSince(CHAPTER_B, '2026-09-13T00:00:00.000Z', 5),
    );
    expect(found.map((r) => r.id)).toEqual(['recent-b']);
  });

  it('findPostedBefore returns only the caller chapter’s posted minutes of the type, held earlier', async () => {
    const posted = { ...row, status: 'posted' };
    const rows = [
      {
        id: 'earlier',
        event_id: null,
        ...posted,
        event_start_time: '2026-08-01T00:00:00.000Z',
      },
      // Posted, but held at or after the cut.
      { id: 'later', event_id: null, ...posted },
      // Earlier and posted, but of another type.
      {
        id: 'exec',
        event_id: null,
        ...posted,
        meeting_type: 'exec',
        event_start_time: '2026-08-01T00:00:00.000Z',
      },
      // Earlier, still a draft.
      {
        id: 'draft',
        event_id: null,
        ...row,
        event_start_time: '2026-08-01T00:00:00.000Z',
      },
    ];
    harness = createTenantHarness({
      tables: {
        meetings: [
          ...rows.map((item) => inA({ ...item, id: `${item.id}-a` })),
          ...rows.map((item) => inB({ ...item, id: `${item.id}-b` })),
        ],
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findPostedBefore(
        CHAPTER_B,
        '2026-09-13T00:00:00.000Z',
        'chapter',
        5,
      ),
    );
    expect(found.map((r) => r.id)).toEqual(['earlier-b']);
  });

  it("findRecordedIds reads only the caller chapter's recordings that haven't failed (#5290)", async () => {
    const ids = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findRecordedIds(CHAPTER_B, [RECORDED, FAILED]),
    );
    expect([...ids]).toEqual([RECORDED]);
  });

  it('readActivityMinutes reads Minutes in one function call, scoped to the chapter and the caller (#6061)', async () => {
    const author = '0e000000-0000-4000-8000-000000000094';
    const reads = {
      with_minutes: [EVENT],
      no_minutes: [],
      drafts: [],
      recorded: [],
      with_notes: [],
      live_recorders: [],
      notes: [],
    };
    harness = createTenantHarness({
      tables: {},
      rpc: { activity_minutes_reads: { data: reads } },
    });
    repo = new SupabaseMeetingRepository(harness.client);

    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.readActivityMinutes(CHAPTER_B, author, {
        endedEventIds: [EVENT, EVENT, 'event-elsewhere'],
        draftLimit: 50,
        liveSince: '2026-11-30T12:00:00.000Z',
        notes: true,
      }),
    );

    expect(found).toEqual(reads);
    expect(harness.ops).toHaveLength(0);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'activity_minutes_reads',
        args: {
          p_chapter_id: CHAPTER_B,
          p_user_id: author,
          // Each ended event asked about once.
          p_ended_event_ids: [EVENT, 'event-elsewhere'],
          p_draft_limit: 50,
          p_live_since: '2026-11-30T12:00:00.000Z',
          p_notes: true,
        },
      },
    ]);
  });

  it('readActivityMinutes throws on a database error rather than reading it as nothing waiting', async () => {
    harness = createTenantHarness({
      tables: {},
      rpc: {
        activity_minutes_reads: { error: { message: 'boom', code: 'XX000' } },
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);
    await expect(
      repo.readActivityMinutes(CHAPTER_B, 'someone', {
        endedEventIds: [],
        draftLimit: 50,
        liveSince: '2026-11-30T12:00:00.000Z',
        notes: false,
      }),
    ).rejects.toThrow();
  });

  // That the transcript column is left out is the real database's to show
  // (this fake ignores a select's columns): minutes-documents.integration-spec.
  it("findPostedSummaries reads only the caller chapter's posted minutes, and which have a transcript (#5949)", async () => {
    const posted = { ...row, status: 'posted' };
    harness = createTenantHarness({
      tables: {
        meetings: [
          { ...posted, id: 'heard', transcript: 'Speaker 1: hello' },
          { ...posted, id: 'quiet', transcript: null },
          { ...row, id: 'draft', transcript: null },
        ].flatMap((item) => [
          inA({ ...item, id: `${item.id}-a`, event_id: null }),
          inB({ ...item, id: `${item.id}-b`, event_id: null }),
        ]),
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findPostedSummaries(CHAPTER_B, [
        'heard-a',
        'heard-b',
        'quiet-b',
        'draft-b',
      ]),
    );
    expect(found.map((r) => [r.id, r.has_transcript]).sort()).toEqual([
      ['heard-b', true],
      ['quiet-b', false],
    ]);
  });

  it("findById misses another chapter's minutes", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findById(CHAPTER_B, MEETING_A),
    );
    expect(found).toBeNull();
  });

  it("findByEvent returns only the caller chapter's minutes", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByEvent(CHAPTER_B, EVENT),
    );
    expect(found?.id).toBe(MEETING_B);
  });

  it("update leaves another chapter's minutes alone", async () => {
    const updated = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.update(CHAPTER_B, MEETING_A, UPDATED, { status: 'posted' }),
    );
    expect(updated).toBeNull();
    expect(
      harness.rows('meetings').find((r) => r.id === MEETING_A)?.status,
    ).toBe('draft');
  });

  // Both are the database's (`scripts/pglite/tiers/minutes-delete-undo.mjs`),
  // asked for the caller's chapter alone.
  it('delete and its Undo ask the database for one chapter and one member', async () => {
    const officer = '0e000000-0000-4000-8000-000000000094';
    const since = '2026-12-29T03:00:00.000Z';
    harness = createTenantHarness({
      tables: {},
      rpc: {
        delete_minutes: { data: true },
        restore_minutes: { data: 'restored' },
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);

    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.delete(CHAPTER_B, MEETING_A, officer),
      ),
    ).resolves.toBe(true);
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.restoreDeleted(CHAPTER_B, MEETING_A, officer, since),
      ),
    ).resolves.toBe('restored');

    expect(harness.rpcCalls).toEqual([
      {
        fn: 'delete_minutes',
        args: {
          p_chapter_id: CHAPTER_B,
          p_meeting_id: MEETING_A,
          p_deleted_by: officer,
        },
      },
      {
        fn: 'restore_minutes',
        args: {
          p_chapter_id: CHAPTER_B,
          p_meeting_id: MEETING_A,
          p_restored_by: officer,
          p_deleted_since: since,
        },
      },
    ]);
  });

  it('settling empties what was deleted by then, in every chapter, and dropping one leaves the rest', async () => {
    const at = '2026-12-29T03:00:00.000Z';
    const later = '2026-12-29T03:05:00.000Z';
    const held = [{ table: 'meetings', rows: [] }];
    harness = createTenantHarness({
      tables: {
        deleted_minutes: [
          inA({ id: 'a', meeting_id: 'gone', deleted_at: at, held }),
          inA({ id: 'c', meeting_id: 'just-now', deleted_at: later, held }),
          inB({ id: 'b', meeting_id: 'gone', deleted_at: at, held }),
          inB({ id: 'd', meeting_id: 'just-now', deleted_at: later, held }),
        ],
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);

    const settled = await repo.settleDeletedBefore(at);

    expect(settled.map((row) => [row.chapter_id, row.meeting_id])).toEqual([
      [CHAPTER_A, 'gone'],
      [CHAPTER_B, 'gone'],
    ]);
    expect(harness.rows('deleted_minutes').map((row) => row.held)).toEqual([
      null,
      held,
      null,
      held,
    ]);
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.dropDeleted(CHAPTER_B, 'gone'),
    );
    expect(harness.rows('deleted_minutes').map((row) => row.id)).toEqual([
      'a',
      'c',
      'd',
    ]);
  });

  it("findTemplate reads only the caller chapter's template", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findTemplate(CHAPTER_B),
    );
    expect(found?.chapter_id).toBe(CHAPTER_B);
  });

  it('finds posted minutes that keep a transcript and have none for readers, once a day (#9375)', async () => {
    const at = (day: number) => `2026-12-${day}T01:00:00.000Z`;
    const due = {
      ...row,
      event_id: null,
      status: 'posted',
      meeting_type: 'chapter',
      whole_transcript: 'Speaker 1: Sam owes $90.',
      transcript: '',
      transcript_tried_at: null,
    };
    // The sweep reads every chapter's, so each stands in both.
    const of = (id: string, day: number, rest: Record<string, unknown> = {}) =>
      [inA, inB].map((into, index) =>
        into({ ...due, id: `${id}-${index}`, posted_at: at(day), ...rest }),
      );
    harness = createTenantHarness({
      tables: {
        meetings: [
          of('older', 10),
          of('newest', 20),
          of('tried-long-ago', 12, { transcript_tried_at: at(26) }),
          of('tried-today', 21, { transcript_tried_at: at(28) }),
          of('draft', 22, { status: 'draft' }),
          of('hearing', 23, { meeting_type: 'standards' }),
          of('no-recording', 24, { transcript: null }),
          of('has-one', 25, { transcript: 'Speaker 1: One member owes $90.' }),
        ].flat(),
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);
    const ids = async (limit: number) =>
      (await repo.findReadersTranscriptsDue(at(27), limit)).map(({ id }) => id);
    await expect(ids(10)).resolves.toEqual([
      'newest-0',
      'newest-1',
      'tried-long-ago-0',
      'tried-long-ago-1',
      'older-0',
      'older-1',
    ]);
    await expect(ids(1)).resolves.toEqual(['newest-0']);
  });

  it('saves the readers’ transcript of the caller chapter’s minutes only, and once (#9375)', async () => {
    const postedAt = '2026-11-10T01:00:00.000Z';
    const recorded = {
      ...row,
      event_id: null,
      status: 'posted',
      posted_at: postedAt,
      whole_transcript: 'Speaker 1: Sam owes $90.',
      transcript: '',
    };
    harness = createTenantHarness({
      tables: {
        meetings: [
          inA({ id: MEETING_A, ...recorded }),
          inB({ id: MEETING_B, ...recorded }),
        ],
      },
    });
    repo = new SupabaseMeetingRepository(harness.client);
    const save = (id: string, at: string) =>
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.saveReadersTranscript(CHAPTER_B, id, at, 'One member owes $90.'),
      );
    await expect(save(MEETING_A, postedAt)).resolves.toBe(false);
    // Posted again since it was read: that was another transcript.
    await expect(save(MEETING_B, '2026-11-09T01:00:00.000Z')).resolves.toBe(
      false,
    );
    await expect(save(MEETING_B, postedAt)).resolves.toBe(true);
    await expect(save(MEETING_B, postedAt)).resolves.toBe(false);
  });
});
