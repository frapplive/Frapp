import { SupabaseRushPipelineRepository } from './supabase-rush-pipeline.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type Row,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';
import {
  pagedAt,
  pagedId,
  pagedIds,
  pagedNs,
  pagedRows,
} from '#test/helpers/paged-rows.fixture';

const STAGE_A = '0a000000-0000-4000-8000-000000005924';
const STAGE_B = '0b000000-0000-4000-8000-000000005924';
const CANDIDATE_A = '0a000000-0000-4000-8000-000000005925';
const CANDIDATE_B = '0b000000-0000-4000-8000-000000005925';
const TAG_A = '0a000000-0000-4000-8000-000000005926';
const TAG_B = '0b000000-0000-4000-8000-000000005926';
const NOTE_A = '0a000000-0000-4000-8000-000000005927';
const NOTE_B = '0b000000-0000-4000-8000-000000005927';
const NEW_TAG_B = '0b000000-0000-4000-8000-000000005928';
const AT = '2026-01-01T00:00:00.000Z';

const stage = (id: string) => ({
  id,
  key: 'new',
  label: 'New',
  category: 'new',
  position: 0,
  hidden: false,
  created_at: AT,
  updated_at: AT,
});
const candidate = (id: string) => ({
  id,
  display_name: 'Jane Doe',
  name_key: 'jane doe',
  user_id: null,
  stage: 'new',
  closed_reason: null,
  bid_status: 'none',
  created_by: USER_SHARED,
  created_at: AT,
});
const tag = (id: string) => ({ id, label: 'Legacy', created_at: AT });
// `rush_candidate_tags` and `rush_candidate_ratings` are keyed by
// (candidate_id, tag_id) and (candidate_id, rater_id), with no `id` column;
// each seeded row carries a synthetic one the repository never reads, because
// the harness tracks rows by `id`.
const candidateTag = (id: string, candidate_id: string, tag_id: string) => ({
  id,
  candidate_id,
  tag_id,
  created_at: AT,
});
const rating = (id: string, candidate_id: string) => ({
  id,
  candidate_id,
  rater_id: USER_SHARED,
  rating: 4,
  created_at: AT,
  updated_at: AT,
});
const vote = (id: string, candidate_id: string) => ({
  id,
  candidate_id,
  voter_id: USER_SHARED,
  created_at: AT,
});
const note = (id: string, candidate_id: string) => ({
  id,
  candidate_id,
  author_id: USER_SHARED,
  body: 'Great conversation',
  created_at: AT,
  updated_at: AT,
});

const submission = (
  id: string,
  candidate_id: string | null,
  link: string | null,
  created_at = AT,
) => ({
  id,
  candidate_id,
  link_candidate_id: link,
  class_year: 2030,
  referrer_user_id: null,
  referrer_text: 'Finn',
  created_at,
});
const LATER = '2026-01-02T00:00:00.000Z';
const twin = (side: 'a' | 'b', n: number) =>
  `0${side}000000-0000-4000-8000-00000000${n}`;
/** Two sign-ups, and one whose prospect is gone. */
const submissions = (side: 'a' | 'b', newest: string) => [
  submission(`sub-${side}-older`, twin(side, 5930), null),
  submission(`sub-${side}`, newest, twin(side, 5931), LATER),
  submission(`sub-${side}-gone`, null, null, LATER),
];

const invite = (id: string, over: object = {}) => ({
  id,
  created_by: USER_SHARED,
  created_at: AT,
  used_at: null,
  expires_at: LATER,
  revoked_at: null,
  email_failed_at: null,
  ...over,
});
/** Two sent from the chapter's prospect, and three the board never shows. */
const invites = (side: 'a' | 'b', rush_candidate_id: string) => [
  invite(`invite-${side}-older`, { rush_candidate_id, used_at: AT }),
  invite(`invite-${side}`, { rush_candidate_id, created_at: LATER }),
  invite(`invite-${side}-off`, { rush_candidate_id, revoked_at: AT }),
  invite(`invite-${side}-lost`, { rush_candidate_id, email_failed_at: AT }),
  invite(`invite-${side}-plain`, { rush_candidate_id: null }),
];

/**
 * Twins in every pipeline table. The child tables point at their own
 * chapter's candidate and tag, so those columns are exempt from collision;
 * each read below filters on them too, which is why a cross-chapter id is
 * also tried against every keyed read and write.
 */
const seed = () => ({
  rush_stages: [inA(stage(STAGE_A)), inB(stage(STAGE_B))],
  rush_candidates: [inA(candidate(CANDIDATE_A)), inB(candidate(CANDIDATE_B))],
  rush_tags: [inA(tag(TAG_A)), inB(tag(TAG_B))],
  rush_candidate_tags: [
    inA(candidateTag('link-a', CANDIDATE_A, TAG_A)),
    inB(candidateTag('link-b', CANDIDATE_B, TAG_B)),
  ],
  rush_candidate_ratings: [
    inA(rating('rating-a', CANDIDATE_A)),
    inB(rating('rating-b', CANDIDATE_B)),
  ],
  rush_candidate_votes: [
    inA(vote('0a000000-0000-4000-8000-000000005929', CANDIDATE_A)),
    inB(vote('0b000000-0000-4000-8000-000000005929', CANDIDATE_B)),
  ],
  rush_candidate_notes: [
    inA(note(NOTE_A, CANDIDATE_A)),
    inB(note(NOTE_B, CANDIDATE_B)),
  ],
  interest_form_submissions: [
    ...submissions('a', CANDIDATE_A).map(inA),
    ...submissions('b', CANDIDATE_B).map(inB),
  ],
  invites: [
    ...invites('a', CANDIDATE_A).map(inA),
    ...invites('b', CANDIDATE_B).map(inB),
  ],
});

const collisionExempt = {
  rush_candidate_tags: ['candidate_id', 'tag_id'],
  rush_candidate_ratings: ['candidate_id'],
  rush_candidate_votes: ['candidate_id'],
  rush_candidate_notes: ['candidate_id'],
  interest_form_submissions: ['candidate_id', 'link_candidate_id'],
  invites: ['rush_candidate_id'],
};

describe('SupabaseRushPipelineRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseRushPipelineRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed(), collisionExempt });
    repo = new SupabaseRushPipelineRepository(harness.client);
  });

  const row = (table: string, id: string): Row | undefined =>
    harness.rows(table).find((r) => r.id === id);

  describe('reads return only the caller chapter rows', () => {
    it.each([
      ['listStages', STAGE_B],
      ['listCandidates', CANDIDATE_B],
      ['listTags', TAG_B],
    ] as const)('%s', async (method, id) => {
      const rows: { id: string }[] = await harness.expectTenantScoped(
        CHAPTER_B,
        (): Promise<{ id: string }[]> => repo[method](CHAPTER_B),
      );
      expect(rows.map((r) => r.id)).toEqual([id]);
    });

    it('listCandidateTags', async () => {
      const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.listCandidateTags(CHAPTER_B),
      );
      expect(rows.map((r) => [r.candidate_id, r.tag_id])).toEqual([
        [CANDIDATE_B, TAG_B],
      ]);
    });

    it('listRatings', async () => {
      const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.listRatings(CHAPTER_B),
      );
      expect(rows.map((r) => r.candidate_id)).toEqual([CANDIDATE_B]);
    });

    it('listVotes', async () => {
      const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.listVotes(CHAPTER_B),
      );
      expect(rows.map((r) => r.candidate_id)).toEqual([CANDIDATE_B]);
    });

    it('listFormSubmissions, those with a prospect, newest first', async () => {
      const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.listFormSubmissions(CHAPTER_B),
      );
      expect(rows.map((r) => [r.candidate_id, r.link_candidate_id])).toEqual([
        [CANDIDATE_B, twin('b', 5931)],
        [twin('b', 5930), null],
      ]);
      expect(rows[0]).toMatchObject({
        class_year: 2030,
        referrer_text: 'Finn',
        created_at: LATER,
      });
    });

    it('listProspectInvites, those still on and sent from a prospect, newest first', async () => {
      const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.listProspectInvites(CHAPTER_B),
      );
      expect(
        rows.map((r) => [r.rush_candidate_id, r.created_at, r.used_at]),
      ).toEqual([
        [CANDIDATE_B, LATER, null],
        [CANDIDATE_B, AT, AT],
      ]);
    });

    it("listNotes, and none for another chapter's candidate", async () => {
      const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.listNotes(CANDIDATE_B, CHAPTER_B),
      );
      expect(rows.map((r) => r.id)).toEqual([NOTE_B]);

      const leaked = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.listNotes(CANDIDATE_A, CHAPTER_B),
      );
      expect(leaked).toEqual([]);
    });

    it("findTag and findNote miss another chapter's id", async () => {
      await expect(
        harness.expectTenantScoped(CHAPTER_B, () =>
          repo.findTag(TAG_B, CHAPTER_B),
        ),
      ).resolves.toMatchObject({ id: TAG_B });
      await expect(
        harness.expectTenantScoped(CHAPTER_B, () =>
          repo.findTag(TAG_A, CHAPTER_B),
        ),
      ).resolves.toBeNull();
      await expect(
        harness.expectTenantScoped(CHAPTER_B, () =>
          repo.findNote(NOTE_B, CANDIDATE_B, CHAPTER_B),
        ),
      ).resolves.toMatchObject({ id: NOTE_B });
      await expect(
        harness.expectTenantScoped(CHAPTER_B, () =>
          repo.findNote(NOTE_A, CANDIDATE_A, CHAPTER_B),
        ),
      ).resolves.toBeNull();
    });
  });

  describe('stages', () => {
    it('insertStagesIfMissing skips a key the chapter has and writes only its own rows', async () => {
      await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.insertStagesIfMissing(CHAPTER_B, [
          {
            key: 'new',
            label: 'Renamed',
            category: 'new',
            position: 0,
            hidden: false,
          },
          {
            key: 'closed',
            label: 'Closed',
            category: 'closed',
            position: 5,
            hidden: false,
          },
        ]),
      );
      const b = harness
        .rows('rush_stages')
        .filter((r) => r.chapter_id === CHAPTER_B);
      expect(b.map((r) => [r.key, r.label])).toEqual([
        ['new', 'New'],
        ['closed', 'Closed'],
      ]);
      expect(
        harness.rows('rush_stages').filter((r) => r.chapter_id === CHAPTER_A),
      ).toHaveLength(1);
    });

    it("saveStages can't update another chapter's stage by its id", async () => {
      const saved = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.saveStages(CHAPTER_B, [
          {
            id: STAGE_A,
            key: 'new',
            label: 'Hijacked',
            category: 'new',
            position: 3,
            hidden: true,
          },
          {
            id: STAGE_B,
            key: 'new',
            label: 'Lead',
            category: 'new',
            position: 0,
            hidden: false,
          },
          {
            key: 's_added',
            label: 'Walk-in',
            category: 'new',
            position: 1,
            hidden: false,
          },
        ]),
      );

      expect(row('rush_stages', STAGE_A)).toMatchObject({
        label: 'New',
        position: 0,
        hidden: false,
      });
      expect(saved.map((s) => s.label)).toEqual(['Lead', 'Walk-in']);
      expect(saved.every((s) => s.chapter_id === CHAPTER_B)).toBe(true);
    });
  });

  it('setCandidateStage refuses an id belonging to another chapter', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.setCandidateStage(CANDIDATE_A, CHAPTER_B, 'closed', 'withdrew'),
      ),
    ).rejects.toMatchObject({ code: 'PGRST116' });
    expect(row('rush_candidates', CANDIDATE_A)).toMatchObject({
      stage: 'new',
      closed_reason: null,
    });

    const moved = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.setCandidateStage(CANDIDATE_B, CHAPTER_B, 'closed', 'no_response'),
    );
    expect(moved).toMatchObject({
      stage: 'closed',
      closed_reason: 'no_response',
    });
  });

  describe('tags', () => {
    it('createTag stamps the caller chapter', async () => {
      const created = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.createTag(CHAPTER_B, 'Athlete'),
      );
      expect(created.chapter_id).toBe(CHAPTER_B);
    });

    it('renameTag refuses an id belonging to another chapter', async () => {
      await expect(
        harness.expectTenantScoped(CHAPTER_B, () =>
          repo.renameTag(TAG_A, CHAPTER_B, 'Hijacked'),
        ),
      ).rejects.toMatchObject({ code: 'PGRST116' });
      expect(row('rush_tags', TAG_A)?.label).toBe('Legacy');
    });

    it("deleteTag leaves another chapter's tag in place", async () => {
      await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.deleteTag(TAG_A, CHAPTER_B),
      );
      expect(row('rush_tags', TAG_A)).toBeDefined();
      expect(row('rush_tags', TAG_B)).toBeDefined();
    });

    it('setCandidateTags deletes and writes only caller chapter rows', async () => {
      await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.setCandidateTags(CANDIDATE_B, CHAPTER_B, [NEW_TAG_B]),
      );
      const links = harness
        .rows('rush_candidate_tags')
        .map((r) => [r.chapter_id, r.candidate_id, r.tag_id]);
      expect(links).toEqual([
        [CHAPTER_A, CANDIDATE_A, TAG_A],
        [CHAPTER_B, CANDIDATE_B, NEW_TAG_B],
      ]);
    });

    it("setCandidateTags with another chapter's candidate deletes nothing", async () => {
      await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.setCandidateTags(CANDIDATE_A, CHAPTER_B, []),
      );
      expect(harness.rows('rush_candidate_tags')).toHaveLength(2);
    });

    it('setCandidateTags keeps a tag on both sides untouched', async () => {
      await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.setCandidateTags(CANDIDATE_B, CHAPTER_B, [TAG_B, NEW_TAG_B]),
      );
      const b = harness
        .rows('rush_candidate_tags')
        .filter((r) => r.chapter_id === CHAPTER_B);
      expect(b.map((r) => r.tag_id)).toEqual([TAG_B, NEW_TAG_B]);
      expect(b[0].created_at).toBe(AT);
    });
  });

  it('upsertRating replaces the caller chapter rating only', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.upsertRating(CANDIDATE_B, CHAPTER_B, USER_SHARED, 2),
    );
    const ratings = harness
      .rows('rush_candidate_ratings')
      .map((r) => [r.chapter_id, r.rating]);
    expect(ratings).toEqual([
      [CHAPTER_A, 4],
      [CHAPTER_B, 2],
    ]);
  });

  describe('notes', () => {
    it('createNote stamps the caller chapter', async () => {
      const created = await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.createNote(CANDIDATE_B, CHAPTER_B, USER_SHARED, 'Second chat'),
      );
      expect(created.chapter_id).toBe(CHAPTER_B);
    });

    it('updateNote refuses an id belonging to another chapter', async () => {
      await expect(
        harness.expectTenantScoped(CHAPTER_B, () =>
          repo.updateNote(NOTE_A, CHAPTER_B, 'Hijacked'),
        ),
      ).rejects.toMatchObject({ code: 'PGRST116' });
      expect(row('rush_candidate_notes', NOTE_A)?.body).toBe(
        'Great conversation',
      );
    });

    it("deleteNote leaves another chapter's note in place", async () => {
      await harness.expectTenantScoped(CHAPTER_B, () =>
        repo.deleteNote(NOTE_A, CHAPTER_B),
      );
      expect(row('rush_candidate_notes', NOTE_A)).toBeDefined();
      expect(row('rush_candidate_notes', NOTE_B)).toBeDefined();
    });
  });
});

describe('SupabaseRushPipelineRepository — chapter-wide board reads across pages', () => {
  // Every row in a pair shares a candidate, so the second key decides.
  const candidate = (n: number) => pagedId('0c', Math.floor(n / 2));
  const other = (n: number) => pagedId('0e', n);
  const harness = () =>
    createTenantHarness({
      tables: {
        rush_candidates: pagedRows(
          (n) => ({ created_at: pagedAt(n) }),
          'descending',
        ),
        rush_candidate_tags: pagedRows(
          (n) => ({
            candidate_id: candidate(n),
            tag_id: other(n),
          }),
          'ascending',
        ),
        rush_candidate_ratings: pagedRows(
          (n) => ({
            candidate_id: candidate(n),
            rater_id: other(n),
            rating: 3,
          }),
          'ascending',
        ),
        rush_candidate_votes: pagedRows(
          (n) => ({
            candidate_id: candidate(n),
            voter_id: other(n),
          }),
          'ascending',
        ),
      },
      maxRows: 2,
    });

  it('listCandidates reads every candidate, newest first', async () => {
    const h = harness();
    const rows = await h.expectTenantScoped(CHAPTER_A, () =>
      new SupabaseRushPipelineRepository(h.client).listCandidates(CHAPTER_A),
    );
    expect(rows.map((r) => r.id)).toEqual(pagedIds('descending'));
  });

  it('listCandidateTags reads every tag link', async () => {
    const h = harness();
    const rows = await h.expectTenantScoped(CHAPTER_A, () =>
      new SupabaseRushPipelineRepository(h.client).listCandidateTags(CHAPTER_A),
    );
    expect(rows.map((r) => r.tag_id)).toEqual(pagedNs('ascending').map(other));
  });

  it('listRatings reads every rating', async () => {
    const h = harness();
    const rows = await h.expectTenantScoped(CHAPTER_A, () =>
      new SupabaseRushPipelineRepository(h.client).listRatings(CHAPTER_A),
    );
    expect(rows.map((r) => r.rater_id)).toEqual(
      pagedNs('ascending').map(other),
    );
  });

  it('listVotes reads every vote', async () => {
    const h = harness();
    const rows = await h.expectTenantScoped(CHAPTER_A, () =>
      new SupabaseRushPipelineRepository(h.client).listVotes(CHAPTER_A),
    );
    expect(rows.map((r) => r.voter_id)).toEqual(
      pagedNs('ascending').map(other),
    );
  });
});

describe("SupabaseRushPipelineRepository — the card channel's once-only notice (#5985)", () => {
  const CHAN = '0b000000-0000-4000-8000-000000005985';
  const OTHER_CHAN = '0b000000-0000-4000-8000-000000005986';
  // `rush_settings` is keyed by chapter, with no `id`; the harness tracks
  // rows by one, which the repository never reads.
  const settings = (warned: string | null) => ({
    id: 'settings',
    card_channel_id: CHAN,
    card_channel_warned_at: warned,
  });
  const make = (warned: string | null) => {
    const harness = createTenantHarness({
      tables: {
        rush_settings: [
          inA({ ...settings(warned), id: 'settings-a' }),
          inB({ ...settings(warned), id: 'settings-b' }),
        ],
      },
    });
    return {
      harness,
      repo: new SupabaseRushPipelineRepository(harness.client),
      warnedAt: () =>
        harness.rows('rush_settings').find((r) => r.id === 'settings-b')
          ?.card_channel_warned_at,
    };
  };

  it('claims once, only for the channel still picked, and only its own chapter', async () => {
    const { harness, repo, warnedAt } = make(null);
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.claimCardChannelWarning(CHAPTER_B, OTHER_CHAN),
      ),
    ).resolves.toBe(false);
    expect(warnedAt()).toBeNull();
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.claimCardChannelWarning(CHAPTER_B, CHAN),
      ),
    ).resolves.toBe(true);
    expect(warnedAt()).toEqual(expect.any(String));
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.claimCardChannelWarning(CHAPTER_B, CHAN),
      ),
    ).resolves.toBe(false);
    expect(
      harness.rows('rush_settings').find((r) => r.id === 'settings-a')
        ?.card_channel_warned_at,
    ).toBeNull();
  });

  it('releases the mark only for the channel still picked', async () => {
    const { harness, repo, warnedAt } = make('2026-12-21T00:00:00.000Z');
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.releaseCardChannelWarning(CHAPTER_B, OTHER_CHAN),
    );
    expect(warnedAt()).toBe('2026-12-21T00:00:00.000Z');
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.releaseCardChannelWarning(CHAPTER_B, CHAN),
    );
    expect(warnedAt()).toBeNull();
    expect(
      harness.rows('rush_settings').find((r) => r.id === 'settings-a')
        ?.card_channel_warned_at,
    ).toBe('2026-12-21T00:00:00.000Z');
  });
});
