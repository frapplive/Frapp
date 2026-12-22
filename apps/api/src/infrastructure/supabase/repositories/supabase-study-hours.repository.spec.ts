import { SupabaseStudyHoursRepository } from './supabase-study-hours.repository';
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

/**
 * Tenant scope for study hours (#8758). Who owes hours is private to the
 * member and whoever manages study hours, so a list that reached another
 * chapter would tell someone the one thing the feature promises not to. What
 * the RPCs count is proven where their SQL runs
 * (`scripts/pglite/tiers/study-hours.mjs`).
 */

const WEEK = '2026-12-13';
const TODAY = '2026-12-16';
const OTHER_MEMBER = '44444444-4444-4444-8444-444444444444';

/** One requirement in each chapter, alike but for the id and the chapter. */
const twins = (name: string, columns: Row): Row[] => {
  const row = {
    user_id: USER_SHARED,
    minutes: 180,
    kind: 'weekly',
    starts_on: '2026-11-29',
    due_on: null,
    ends_on: null,
    set_by: USER_SHARED,
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
    ...columns,
  };
  return [inA({ id: `a-${name}`, ...row }), inB({ id: `b-${name}`, ...row })];
};

const seed = () => ({
  study_hour_requirements: [
    ...twins('standing', {}),
    ...twins('from-this-week', { user_id: OTHER_MEMBER, starts_on: WEEK }),
    ...twins('from-next-week', { starts_on: '2026-12-20' }),
    // `ends_on` is the Sunday it stopped holding.
    ...twins('ended-this-week', { ends_on: WEEK }),
    ...twins('ends-next-week', { ends_on: '2026-12-20' }),
    ...twins('due-last-week', { kind: 'once', due_on: '2026-12-12' }),
    ...twins('due-this-sunday', { kind: 'once', due_on: WEEK }),
  ],
});

const ZONE = 'America/New_York';

describe('SupabaseStudyHoursRepository — tenant scope', () => {
  const entry = { id: 'attendance-1', minutes: 60 };
  let harness: TenantHarness;
  let repo: SupabaseStudyHoursRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: seed(),
      rpc: {
        study_hours_entries: { data: [entry] },
        study_hours_totals: { data: { hosted_sessions: 2, members: [] } },
        set_study_hour_requirements: { data: [USER_SHARED] },
        end_study_hour_requirement: { data: true },
      },
    });
    repo = new SupabaseStudyHoursRepository(harness.client);
  });

  it('entries asks for the chapter, the window, the members and the timer cap', async () => {
    const entries = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.entries(
        CHAPTER_B,
        {
          from: new Date('2026-12-13T05:00:00.000Z'),
          to: new Date('2026-12-20T05:00:00.000Z'),
          timeZone: ZONE,
        },
        [USER_SHARED],
      ),
    );

    expect(entries).toEqual([entry]);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'study_hours_entries',
        args: {
          p_chapter_id: CHAPTER_B,
          p_from: '2026-12-13T05:00:00.000Z',
          p_to: '2026-12-20T05:00:00.000Z',
          p_user_ids: [USER_SHARED],
          // Three hours: when a timer nobody stopped stops itself.
          p_timer_cap: 180,
          p_time_zone: ZONE,
        },
      },
    ]);
  });

  it('entries reads nobody for an empty list, never everybody', async () => {
    await expect(
      repo.entries(CHAPTER_B, { from: null, to: null, timeZone: ZONE }, []),
    ).resolves.toEqual([]);
    expect(harness.rpcCalls).toEqual([]);
  });

  it('entries with no list and no ends asks for everyone, all time', async () => {
    await repo.entries(CHAPTER_B, { from: null, to: null, timeZone: ZONE });

    expect(harness.rpcCalls[0].args).toMatchObject({
      p_from: null,
      p_to: null,
      p_user_ids: null,
    });
  });

  it('totals asks for the chapter and the window', async () => {
    const totals = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.totals(CHAPTER_B, {
        from: new Date('2026-09-02T00:00:00.000Z'),
        to: null,
        timeZone: ZONE,
      }),
    );

    expect(totals.hosted_sessions).toBe(2);
    expect(harness.rpcCalls[0]).toMatchObject({
      fn: 'study_hours_totals',
      args: {
        p_chapter_id: CHAPTER_B,
        p_from: '2026-09-02T00:00:00.000Z',
        p_to: null,
        p_timer_cap: 180,
        p_time_zone: ZONE,
      },
    });
  });

  const names = (rows: { id: string }[]) => rows.map(({ id }) => id).sort();

  it("requirements in a week are the chapter's standing ones, not one ended, past due or yet to start", async () => {
    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.requirements(CHAPTER_B, { week: WEEK }),
    );

    expect(names(rows)).toEqual([
      'b-due-this-sunday',
      'b-ends-next-week',
      'b-from-this-week',
      'b-standing',
    ]);
  });

  it('requirements of a member are every one they have had in this chapter, theirs alone', async () => {
    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.requirements(CHAPTER_B, { userId: USER_SHARED }),
    );

    expect(names(rows)).toEqual([
      'b-due-last-week',
      'b-due-this-sunday',
      'b-ended-this-week',
      'b-ends-next-week',
      'b-from-next-week',
      'b-standing',
    ]);
  });

  it('setRequirements passes the chapter, the members, the amount and who set it', async () => {
    const changed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.setRequirements(CHAPTER_B, {
        userIds: [USER_SHARED, OTHER_MEMBER],
        minutes: 300,
        kind: 'once',
        dueOn: '2027-01-31',
        week: WEEK,
        today: TODAY,
        setBy: OTHER_MEMBER,
      }),
    );

    expect(changed).toEqual([USER_SHARED]);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'set_study_hour_requirements',
        args: {
          p_chapter_id: CHAPTER_B,
          p_user_ids: [USER_SHARED, OTHER_MEMBER],
          p_minutes: 300,
          p_kind: 'once',
          p_due_on: '2027-01-31',
          p_week: WEEK,
          p_today: TODAY,
          p_set_by: OTHER_MEMBER,
        },
      },
    ]);
  });

  it('endRequirement passes the chapter and says whether anything was standing', async () => {
    const ended = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.endRequirement(CHAPTER_B, USER_SHARED, WEEK),
    );

    expect(ended).toBe(true);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'end_study_hour_requirement',
        args: {
          p_chapter_id: CHAPTER_B,
          p_user_id: USER_SHARED,
          p_week: WEEK,
        },
      },
    ]);
  });

  it.each([
    [
      'study_hours_entries',
      (r: SupabaseStudyHoursRepository) =>
        r.entries(CHAPTER_A, { from: null, to: null, timeZone: ZONE }),
    ],
    [
      'study_hours_totals',
      (r: SupabaseStudyHoursRepository) =>
        r.totals(CHAPTER_A, { from: null, to: null, timeZone: ZONE }),
    ],
    [
      'end_study_hour_requirement',
      (r: SupabaseStudyHoursRepository) =>
        r.endRequirement(CHAPTER_A, USER_SHARED, WEEK),
    ],
  ])(
    'throws when %s fails, rather than answering no hours',
    async (fn, call) => {
      const failing = createTenantHarness({
        tables: seed(),
        rpc: { [fn]: { error: { code: '57014', message: 'canceled' } } },
      });

      await expect(
        call(new SupabaseStudyHoursRepository(failing.client)),
      ).rejects.toThrow();
    },
  );
});
