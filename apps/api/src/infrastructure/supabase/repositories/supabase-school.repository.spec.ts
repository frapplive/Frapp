import { SupabaseSchoolRepository } from './supabase-school.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for the school layer (#5929; school-layer.md § 4.3, "two
 * schools (`school_members`, …)").
 *
 * The tenant here is the school, not a chapter: the harness's two tenant ids
 * stand for school A and school B, and `school_id` is each table's tenant
 * column. One person holds a colliding row at both schools, so only the
 * school filter can tell them apart. A second harness keys `school_members`
 * on `user_id`, for the read that lists one person's own schools.
 */
const SCHOOL_A = CHAPTER_A;
const SCHOOL_B = CHAPTER_B;
const PERSON = '00000000-0000-4000-8000-0000000000aa';

function memberRow(schoolId: string, userId: string) {
  return {
    id: `m-${schoolId.slice(-4)}-${userId.slice(-2)}`,
    school_id: schoolId,
    user_id: userId,
    status: 'member',
    verified_via: 'email_code',
    verified_email: 'student@example.edu',
    verified_at: '2026-11-23T00:00:00Z',
    directory_visibility: 'hidden',
    left_at: null,
    created_at: '2026-11-23T00:00:00Z',
  };
}

function verificationRow(schoolId: string) {
  return {
    id: `v-${schoolId.slice(-4)}`,
    school_id: schoolId,
    user_id: PERSON,
    email: 'student@example.edu',
    code_salt: 'salt',
    code_hash: 'hash',
    ip_hash: null,
    attempts: 0,
    expires_at: '2026-11-23T00:10:00Z',
    closed_at: null,
    outcome: null,
    created_at: '2026-11-23T00:00:00Z',
  };
}

describe('SupabaseSchoolRepository — school scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseSchoolRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: {
        school_members: [
          memberRow(SCHOOL_A, PERSON),
          memberRow(SCHOOL_B, PERSON),
        ],
        school_email_verifications: [
          verificationRow(SCHOOL_A),
          verificationRow(SCHOOL_B),
        ],
        school_slugs: [
          {
            // The harness tracks rows by `id`; the table's key is the slug.
            id: 'slug-a',
            slug: 'school-a',
            school_id: SCHOOL_A,
            retired_at: null,
            created_at: '2026-11-23T00:00:00Z',
          },
          {
            id: 'slug-b',
            slug: 'school-b',
            school_id: SCHOOL_B,
            retired_at: null,
            created_at: '2026-11-23T00:00:00Z',
          },
        ],
        school_email_domains: [
          {
            id: 'd-a',
            school_id: SCHOOL_A,
            domain: 'example.edu',
            include_subdomains: false,
            status: 'verified',
            verified_via: 'staff',
            verified_by: null,
            verified_at: '2026-11-23T00:00:00Z',
            created_at: '2026-11-23T00:00:00Z',
          },
          {
            id: 'd-b',
            school_id: SCHOOL_B,
            domain: 'example.edu',
            include_subdomains: false,
            status: 'verified',
            verified_via: 'staff',
            verified_by: null,
            verified_at: '2026-11-23T00:00:00Z',
            created_at: '2026-11-23T00:00:00Z',
          },
        ],
      },
      tenantColumns: {
        school_members: 'school_id',
        school_email_verifications: 'school_id',
        school_slugs: 'school_id',
        school_email_domains: 'school_id',
      },
      // Row ids and slugs are keys, so twins can't share them; every column
      // a scoped read filters on collides.
      collisionExempt: {
        school_slugs: ['slug'],
      },
    });
    repo = new SupabaseSchoolRepository(harness.client);
  });

  it("findLiveMembership reads one school's row for the person", async () => {
    const row = await harness.expectTenantScoped(SCHOOL_A, () =>
      repo.findLiveMembership(SCHOOL_A, PERSON),
    );

    expect(row).toMatchObject({ school_id: SCHOOL_A, user_id: PERSON });
  });

  it("findLatestVerification reads one school's newest code for the person", async () => {
    const row = await harness.expectTenantScoped(SCHOOL_B, () =>
      repo.findLatestVerification(SCHOOL_B, PERSON),
    );

    expect(row).toMatchObject({ id: 'v-' + SCHOOL_B.slice(-4) });
  });

  it('findCurrentSlugs and findVerifiedDomains read only the schools named', async () => {
    const slugs = await repo.findCurrentSlugs([SCHOOL_A]);
    const domains = await repo.findVerifiedDomains([SCHOOL_A]);

    expect([...slugs.entries()]).toEqual([[SCHOOL_A, 'school-a']]);
    expect([...domains.keys()]).toEqual([SCHOOL_A]);
  });

  it('findCurrentSlugs and findVerifiedDomains ask nothing for no schools', async () => {
    await expect(repo.findCurrentSlugs([])).resolves.toEqual(new Map());
    await expect(repo.findVerifiedDomains([])).resolves.toEqual(new Map());
    expect(harness.ops).toHaveLength(0);
  });
});

describe("SupabaseSchoolRepository — a person's own schools", () => {
  it('findLiveMembershipsByUser reads only that person’s rows', async () => {
    const harness = createTenantHarness({
      tables: {
        school_members: [
          { ...memberRow(SCHOOL_A, CHAPTER_A), user_id: CHAPTER_A },
          { ...memberRow(SCHOOL_A, CHAPTER_B), user_id: CHAPTER_B },
        ],
      },
      tenantColumns: { school_members: 'user_id' },
    });
    const repo = new SupabaseSchoolRepository(harness.client);

    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findLiveMembershipsByUser(CHAPTER_A),
    );

    expect(rows.map((r) => r.user_id)).toEqual([CHAPTER_A]);
  });
});

describe('SupabaseSchoolRepository — verified addresses for the join match', () => {
  it('findLiveVerifiedEmailsByUsers reads only the named people’s live addresses', async () => {
    const harness = createTenantHarness({
      tables: {
        school_members: [
          {
            ...memberRow(SCHOOL_A, CHAPTER_A),
            verified_email: 'a@example.edu',
          },
          {
            ...memberRow(SCHOOL_B, CHAPTER_A),
            verified_email: 'gone@example.edu',
            left_at: '2026-11-24T00:00:00Z',
          },
          {
            ...memberRow(SCHOOL_A, CHAPTER_B),
            verified_email: 'a@example.edu',
          },
          {
            ...memberRow(SCHOOL_B, CHAPTER_B),
            verified_email: 'gone@example.edu',
            left_at: '2026-11-24T00:00:00Z',
          },
        ],
      },
      tenantColumns: { school_members: 'user_id' },
    });
    const repo = new SupabaseSchoolRepository(harness.client);

    // Scoped by the named people (`.in`), not one chapter, so the harness's
    // single-tenant assertion doesn't apply: the result is the check.
    const byUser = await repo.findLiveVerifiedEmailsByUsers([CHAPTER_A]);

    expect([...byUser.entries()]).toEqual([[CHAPTER_A, ['a@example.edu']]]);
  });

  it('findLiveEmailsAtSchool reads one school’s live addresses, for the people named', async () => {
    const row = (school: string, user: string, over = {}) => ({
      ...memberRow(school, user),
      verified_email: `${user.slice(-4)}-${school.slice(-4)}@example.edu`,
      ...over,
    });
    const harness = createTenantHarness({
      tables: {
        school_members: [
          row(SCHOOL_A, CHAPTER_A),
          row(SCHOOL_B, CHAPTER_A),
          row(SCHOOL_A, CHAPTER_B),
          row(SCHOOL_B, CHAPTER_B, { left_at: '2026-11-24T00:00:00Z' }),
        ],
      },
      tenantColumns: { school_members: 'user_id' },
      // Each address names its person and school; one has left.
      collisionExempt: { school_members: ['verified_email', 'left_at'] },
    });
    const repo = new SupabaseSchoolRepository(harness.client);
    const at = (school: string, people: string[]) =>
      repo.findLiveEmailsAtSchool(school, people);
    const email = row(SCHOOL_B, CHAPTER_A).verified_email;

    expect([...(await at(SCHOOL_B, [CHAPTER_A, CHAPTER_B]))]).toEqual([
      [CHAPTER_A, email],
    ]);
    expect((await at(SCHOOL_B, [])).size).toBe(0);
  });

  it('asks nothing for nobody', async () => {
    const harness = createTenantHarness({
      tables: {
        school_members: [
          memberRow(SCHOOL_A, CHAPTER_A),
          memberRow(SCHOOL_A, CHAPTER_B),
        ],
      },
      tenantColumns: { school_members: 'user_id' },
    });
    const repo = new SupabaseSchoolRepository(harness.client);

    expect((await repo.findLiveVerifiedEmailsByUsers([])).size).toBe(0);
    expect(harness.client.from).not.toHaveBeenCalled();
  });
});

describe("SupabaseSchoolRepository — chapter setup's school link", () => {
  const SCHOOL = '00000000-0000-4000-8000-0000000000c1';
  const OTHER_SCHOOL = '00000000-0000-4000-8000-0000000000c2';
  const linkRow = (chapterId: string) => ({
    id: `link-${chapterId.slice(-4)}`,
    school_id: OTHER_SCHOOL,
    chapter_id: chapterId,
    is_primary: true,
    status: 'active',
    proposed_by: null,
    confirmed_by: null,
    confirmed_at: null,
    created_at: '2026-11-23T00:00:00Z',
  });

  function harnessWithDirectory() {
    return createTenantHarness({
      tables: {
        school_chapters: [linkRow(CHAPTER_A), linkRow(CHAPTER_B)],
        chapter_directory: [
          {
            id: 'dir-rpi',
            university: 'Rensselaer Polytechnic Institute',
            source: 'wikipedia',
          },
          { id: 'dir-old', university: 'RPI', source: 'retired' },
          {
            id: 'dir-none',
            university: 'Nowhere College',
            source: 'wikipedia',
          },
        ],
        schools: [
          {
            id: SCHOOL,
            name: 'Rensselaer Polytechnic Institute',
            directory_university: 'Rensselaer Polytechnic Institute',
          },
          { id: OTHER_SCHOOL, name: 'RPI', directory_university: 'RPI' },
        ],
      },
      untenantedTables: ['chapter_directory', 'schools'],
    });
  }

  it("finds the school seeded from a directory row's university, and none for a retired row or one with no school", async () => {
    const repo = new SupabaseSchoolRepository(harnessWithDirectory().client);

    await expect(repo.findSchoolIdForDirectoryRow('dir-rpi')).resolves.toBe(
      SCHOOL,
    );
    await expect(
      repo.findSchoolIdForDirectoryRow('dir-old'),
    ).resolves.toBeNull();
    await expect(
      repo.findSchoolIdForDirectoryRow('dir-none'),
    ).resolves.toBeNull();
    await expect(
      repo.findSchoolIdForDirectoryRow('dir-missing'),
    ).resolves.toBeNull();
  });
});

describe("SupabaseSchoolRepository — your school's chapters (#7767)", () => {
  const SCHOOL = '00000000-0000-4000-8000-0000000000d1';
  const OTHER_SCHOOL = '00000000-0000-4000-8000-0000000000d2';
  // `members(count)` rides the chapters read; the harness returns an embed
  // as seeded, so each chapter carries the count PostgREST would give it.
  const chapter = (
    id: string,
    name: string,
    members: number,
    extra: object = {},
  ) => ({
    id,
    name,
    kind: 'chapter',
    synthetic: false,
    directory_id: null,
    members: [{ count: members }],
    ...extra,
  });
  const link = (
    chapterId: string,
    schoolId: string,
    status: string,
    n = 0,
  ) => ({
    id: `link-${chapterId}-${n}`,
    school_id: schoolId,
    chapter_id: chapterId,
    status,
  });

  function harness() {
    return createTenantHarness({
      tables: {
        school_chapters: [
          link('ch-linked', SCHOOL, 'active'),
          link('ch-proposed', SCHOOL, 'proposed'),
          link('ch-ended', SCHOOL, 'ended'),
          link('ch-walk', SCHOOL, 'active'),
          link('ch-elsewhere', OTHER_SCHOOL, 'active'),
          // Matched by the directory, but an officer said "not our school".
          link('ch-declined', SCHOOL, 'declined'),
          // Ended, then proposed again: the live proposal stands.
          link('ch-reproposed', SCHOOL, 'ended', 0),
          link('ch-reproposed', SCHOOL, 'proposed', 1),
          // Matched by the directory, but confirmed at another school.
          link('ch-moved', OTHER_SCHOOL, 'active'),
        ],
        chapter_directory: [
          {
            id: 'dir-1',
            university: 'Westbrook University',
            org_letters: 'ΣΧ',
          },
          {
            id: 'dir-3',
            university: 'Westbrook University',
            org_letters: 'ΔΦ',
          },
          {
            id: 'dir-4',
            university: 'Westbrook University',
            org_letters: 'ΑΩ',
          },
          {
            id: 'dir-5',
            university: 'Westbrook University',
            org_letters: 'ΘΞ',
          },
          { id: 'dir-2', university: 'Elsewhere College', org_letters: 'ΚΣ' },
        ],
        chapters: [
          chapter('ch-linked', 'Westbrook', 2),
          chapter('ch-dir', 'Westbrook Sigma', 1, { directory_id: 'dir-1' }),
          chapter('ch-proposed', 'Proposed', 5),
          chapter('ch-ended', 'Ended', 5),
          chapter('ch-walk', 'Deploy walk', 9, { synthetic: true }),
          chapter('ch-council', 'Westbrook IFC', 9, {
            kind: 'council',
            directory_id: 'dir-1',
          }),
          chapter('ch-elsewhere', 'Elsewhere', 1, { directory_id: 'dir-2' }),
          chapter('ch-declined', 'Declined', 7, { directory_id: 'dir-3' }),
          chapter('ch-reproposed', 'Reproposed', 0, { directory_id: 'dir-4' }),
          chapter('ch-moved', 'Moved', 7, { directory_id: 'dir-5' }),
        ],
      },
      untenantedTables: ['school_chapters', 'chapter_directory', 'chapters'],
      rpc: {
        school_ids_for_email: { data: [SCHOOL, SCHOOL, OTHER_SCHOOL] },
        schools_for_email_domain: { data: [SCHOOL, SCHOOL, OTHER_SCHOOL] },
        hold_school_address: { data: { ok: true, member_id: 'm-1' } },
      },
    });
  }

  it('asks the database which schools cover the address, once each', async () => {
    const h = harness();
    const repo = new SupabaseSchoolRepository(h.client);

    await expect(
      repo.findSchoolIdsForEmail('student@cs.westbrook.edu'),
    ).resolves.toEqual([SCHOOL, OTHER_SCHOOL]);
    expect(h.rpcCalls).toEqual([
      {
        fn: 'school_ids_for_email',
        args: { p_email: 'student@cs.westbrook.edu' },
      },
    ]);
  });

  it('asks which schools a bare domain is, once each', async () => {
    const h = harness();
    const repo = new SupabaseSchoolRepository(h.client);

    await expect(
      repo.findSchoolIdsForDomain('cs.westbrook.edu'),
    ).resolves.toEqual([SCHOOL, OTHER_SCHOOL]);
    expect(h.rpcCalls).toEqual([
      {
        fn: 'schools_for_email_domain',
        args: { p_domain: 'cs.westbrook.edu' },
      },
    ]);
  });

  it('holds a sign-in address as one the sign-in proved, for this user alone', async () => {
    const h = harness();
    const repo = new SupabaseSchoolRepository(h.client);

    await expect(
      repo.holdSignInAddress('u-1', SCHOOL, 'student@westbrook.edu'),
    ).resolves.toEqual({ ok: true, member_id: 'm-1' });
    expect(h.rpcCalls).toEqual([
      {
        fn: 'hold_school_address',
        args: {
          p_user_id: 'u-1',
          p_school_id: SCHOOL,
          p_email: 'student@westbrook.edu',
          p_via: 'sso',
        },
      },
    ]);
  });

  it('lists active links and directory matches, never a synthetic chapter, a council, or another school’s', async () => {
    const repo = new SupabaseSchoolRepository(harness().client);

    const rows = await repo.findChaptersAtSchools(
      [{ id: SCHOOL, directory_university: 'Westbrook University' }],
      10,
    );

    expect(rows).toEqual([
      {
        id: 'ch-linked',
        name: 'Westbrook',
        org_letters: null,
        member_count: 2,
      },
      {
        id: 'ch-dir',
        name: 'Westbrook Sigma',
        org_letters: 'ΣΧ',
        member_count: 1,
      },
      {
        id: 'ch-reproposed',
        name: 'Reproposed',
        org_letters: 'ΑΩ',
        member_count: 0,
      },
    ]);
  });

  it('leaves out a directory match an officer declined or ended, or that is active at another school', async () => {
    const repo = new SupabaseSchoolRepository(harness().client);

    const ids = (
      await repo.findChaptersAtSchools(
        [{ id: SCHOOL, directory_university: 'Westbrook University' }],
        10,
      )
    ).map((row) => row.id);

    expect(ids).not.toContain('ch-declined');
    expect(ids).not.toContain('ch-moved');
    expect(ids).toContain('ch-reproposed');
  });

  it('carries no member name: only id, name, letters and a count', async () => {
    const h = harness();
    const repo = new SupabaseSchoolRepository(h.client);

    const rows = await repo.findChaptersAtSchools(
      [{ id: SCHOOL, directory_university: 'Westbrook University' }],
      10,
    );

    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual([
        'id',
        'member_count',
        'name',
        'org_letters',
      ]);
    }
  });

  it('counts members in the chapters read, never a query per chapter', async () => {
    const h = harness();
    const repo = new SupabaseSchoolRepository(h.client);

    await repo.findChaptersAtSchools(
      [{ id: SCHOOL, directory_university: 'Westbrook University' }],
      10,
    );

    expect(h.ops.filter((op) => op.table === 'members')).toEqual([]);
    expect(h.ops.filter((op) => op.table === 'chapters')).toHaveLength(2);
  });

  it('keeps the most members first, up to the limit, and asks nothing for no school', async () => {
    const h = harness();
    const repo = new SupabaseSchoolRepository(h.client);

    const rows = await repo.findChaptersAtSchools(
      [{ id: SCHOOL, directory_university: 'Westbrook University' }],
      1,
    );
    expect(rows.map((r) => r.id)).toEqual(['ch-linked']);

    const before = h.ops.length;
    await expect(repo.findChaptersAtSchools([], 10)).resolves.toEqual([]);
    expect(h.ops).toHaveLength(before);
  });
});
