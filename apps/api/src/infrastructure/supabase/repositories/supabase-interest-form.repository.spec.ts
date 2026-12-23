import { SupabaseInterestFormRepository } from './supabase-interest-form.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for interest forms (#5977): the colliding twins are two
 * chapters, each with a live form and a submission from the same address
 * for a candidate of the same id. Every chapter-keyed read and write must
 * filter on the chapter it was handed, so a form never reveals another
 * chapter's data (#5977's acceptance criteria). The public page's reads are
 * keyed by the form its slug found, and the database functions own codes
 * and submissions (the PGlite tier `interest-forms.mjs`).
 */
const STAMP = '2026-11-24T00:00:00Z';
const CANDIDATE = '00000000-0000-4000-8000-0000000000c1';
// Each chapter's own hand-added namesake, offered by its own submission.
const namesakeOf = (chapterId: string) =>
  `00000000-0000-4000-8000-00000000${chapterId.slice(-4)}`;
const REFERRER = '00000000-0000-4000-8000-0000000000e1';

// The hand-added namesake, one per chapter under the same id.
const manual = (chapterId: string) => ({
  id: namesakeOf(chapterId),
  chapter_id: chapterId,
  display_name: 'Pat Tier',
  origin: 'manual',
  pnm_id: null,
  user_id: null as string | null,
});

const form = (chapterId: string) => ({
  id: `f-${chapterId.slice(-4)}`,
  chapter_id: chapterId,
  slug: 'k3mz8qpt2a',
  is_open: true,
  blurb: null,
  questions: [],
  ask_referrer: true,
  replaced_at: null,
  created_by: null,
  created_at: STAMP,
  updated_at: STAMP,
});

const submission = (chapterId: string) => ({
  id: `s-${chapterId.slice(-4)}`,
  form_id: 'f-shared',
  chapter_id: chapterId,
  pnm_id: null,
  candidate_id: CANDIDATE,
  email: 'pat@example.edu',
  first_name: 'Pat',
  last_name: 'Tier',
  preferred_name: null,
  class_year: 2030,
  phone: null,
  answers: {},
  referrer_text: null,
  referrer_user_id: REFERRER,
  referrer_confirmed_at: null,
  referrer_confirmed_by: null,
  link_candidate_id: namesakeOf(chapterId),
  source_label: null,
  consent_version: '2026-11-24',
  consent_boxes: ['agree_18'],
  consented_at: STAMP,
  created_at: STAMP,
});

const PNM = '00000000-0000-4000-8000-0000000000a1';

const owedInterest = (chapterId: string) => ({
  id: `i-${chapterId.slice(-4)}`,
  pnm_id: PNM,
  chapter_id: chapterId,
  registration_id: null,
  source: 'interest_form',
  source_label: null,
  created_at: STAMP,
  withdrawn_at: null,
  push_up_email_due_at: STAMP,
  push_up_email_attempts: 1,
});

function setup(
  over: {
    candidate?: Record<string, unknown>;
    submission?: Record<string, unknown>;
    /** A submission a link moved onto the namesake, in each chapter. */
    linked?: boolean;
  } = {},
) {
  const twins = <T>(make: (chapterId: string) => T, extra = {}) => [
    { ...make(CHAPTER_A), ...extra },
    { ...make(CHAPTER_B), ...extra },
  ];
  const harness = createTenantHarness({
    tables: {
      chapter_interest_forms: [form(CHAPTER_A), form(CHAPTER_B)],
      interest_form_submissions: [
        ...twins(submission, over.submission),
        ...(over.linked
          ? [CHAPTER_A, CHAPTER_B].map((chapterId) => ({
              ...submission(chapterId),
              id: `l-${chapterId.slice(-4)}`,
              candidate_id: namesakeOf(chapterId),
              link_candidate_id: null,
            }))
          : []),
      ],
      // One PNM owed the push-up email by both chapters (#5985).
      pnm_interests: [owedInterest(CHAPTER_A), owedInterest(CHAPTER_B)],
      rush_candidates: twins(manual, over.candidate),
    },
    // Each chapter's submission offers its own chapter's namesake.
    collisionExempt: {
      interest_form_submissions: ['link_candidate_id', 'candidate_id'],
    },
  });
  return { harness, repo: new SupabaseInterestFormRepository(harness.client) };
}

describe('SupabaseInterestFormRepository — two chapters', () => {
  it("findLiveForm reads only the chapter's own form", async () => {
    const { harness, repo } = setup();
    const row = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findLiveForm(CHAPTER_B),
    );
    expect(row?.chapter_id).toBe(CHAPTER_B);
  });

  it("updateForm can't reach another chapter's form by its id", async () => {
    const { harness, repo } = setup();
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.updateForm(`f-${CHAPTER_A.slice(-4)}`, CHAPTER_B, {
          is_open: false,
        }),
      ),
    ).rejects.toBeDefined();
  });

  it("findLatestSubmission reads only the chapter's own submission for a candidate", async () => {
    const { harness, repo } = setup();
    const row = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findLatestSubmission(CHAPTER_A, CANDIDATE),
    );
    expect(row?.chapter_id).toBe(CHAPTER_A);
  });

  it("findFirstSubmission reads only the chapter's own submission for a candidate", async () => {
    const { harness, repo } = setup();
    const row = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findFirstSubmission(CHAPTER_A, CANDIDATE),
    );
    expect(row?.id).toBe(submission(CHAPTER_A).id);
  });

  it("findPrefill reads the address's details at this chapter only", async () => {
    const { harness, repo } = setup();
    const row = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findPrefill(CHAPTER_B, [], 'Pat@Example.edu'),
    );
    expect(row?.first_name).toBe('Pat');
  });

  it("markPushUpEmailed clears only the chapter's own owed email", async () => {
    const { harness, repo } = setup();
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.markPushUpEmailed(CHAPTER_B, [PNM]),
    );
    const due = Object.fromEntries(
      harness
        .rows('pnm_interests')
        .map((row) => [row.chapter_id, row.push_up_email_due_at]),
    );
    expect(due).toEqual({ [CHAPTER_A]: STAMP, [CHAPTER_B]: null });
  });

  it("findNamesakeOffer reads the chapter's own offer and namesake", async () => {
    const { harness, repo } = setup();
    const row = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findNamesakeOffer(CHAPTER_A, CANDIDATE),
    );
    expect(row).toMatchObject({
      id: namesakeOf(CHAPTER_A),
      display_name: 'Pat Tier',
    });
  });

  it("findProspectPair reads the candidate and the chapter's own namesake", async () => {
    const { harness, repo } = setup({ candidate: { user_id: REFERRER } });
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () =>
        repo.findProspectPair(CHAPTER_A, CANDIDATE),
      ),
    ).resolves.toMatchObject([
      { id: namesakeOf(CHAPTER_A), user_id: REFERRER },
    ]);
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () =>
        repo.findProspectPair(CHAPTER_A, namesakeOf(CHAPTER_A)),
      ),
    ).resolves.toMatchObject([{ id: namesakeOf(CHAPTER_A) }]);
  });

  it("dismissNamesake clears only the chapter's own offer", async () => {
    const { harness, repo } = setup();
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.dismissNamesake(CHAPTER_B, CANDIDATE),
    );
    const offers = Object.fromEntries(
      harness
        .rows('interest_form_submissions')
        .map((row) => [row.chapter_id, row.link_candidate_id]),
    );
    expect(offers).toEqual({
      [CHAPTER_A]: namesakeOf(CHAPTER_A),
      [CHAPTER_B]: null,
    });
  });

  it("confirmReferrer and dismissReferrer reach only the chapter's own submission", async () => {
    const { harness, repo } = setup();
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.confirmReferrer(CHAPTER_B, `s-${CHAPTER_A.slice(-4)}`, REFERRER),
      ),
    ).resolves.toBe(false);
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () =>
        repo.dismissReferrer(CHAPTER_A, `s-${CHAPTER_A.slice(-4)}`),
      ),
    ).resolves.toBe(true);
    const referrers = Object.fromEntries(
      harness
        .rows('interest_form_submissions')
        .map((row) => [row.chapter_id, row.referrer_user_id]),
    );
    expect(referrers).toEqual({ [CHAPTER_A]: null, [CHAPTER_B]: REFERRER });
  });

  it('findNamesakeOffer offers only a namesake still hand-added and unlinked', async () => {
    for (const candidate of [
      { pnm_id: '00000000-0000-4000-8000-0000000000f1' },
      { origin: 'pnm' },
    ]) {
      const { harness, repo } = setup({ candidate });
      await expect(
        harness.expectTenantScoped(CHAPTER_A, () =>
          repo.findNamesakeOffer(CHAPTER_A, CANDIDATE),
        ),
      ).resolves.toBeNull();
    }
  });

  it('confirmReferrer and dismissReferrer change nothing when no member is named', async () => {
    const { harness, repo } = setup({ submission: { referrer_user_id: null } });
    const own = `s-${CHAPTER_A.slice(-4)}`;
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () =>
        repo.confirmReferrer(CHAPTER_A, own, REFERRER),
      ),
    ).resolves.toBe(false);
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () =>
        repo.dismissReferrer(CHAPTER_A, own),
      ),
    ).resolves.toBe(false);
    expect(
      harness
        .rows('interest_form_submissions')
        .every((row) => row.referrer_confirmed_at === null),
    ).toBe(true);
  });

  it('findNamesakeOffer offers no namesake a link already gave submissions (no school)', async () => {
    const { harness, repo } = setup({ linked: true });
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () =>
        repo.findNamesakeOffer(CHAPTER_A, CANDIDATE),
      ),
    ).resolves.toBeNull();
  });
});

describe('findPlace (#8875)', () => {
  const CHECKED = '00000000-0000-4000-8000-00000000d001';
  const NO_DOMAIN = '00000000-0000-4000-8000-00000000d002';
  const COUNCIL = '00000000-0000-4000-8000-00000000d003';

  // Both chapters are at the school given, and in its approved council.
  const placeAt = (schoolId: string, domainStatus = 'verified') => {
    const harness = createTenantHarness({
      untenantedTables: ['schools', 'school_email_domains', 'chapters'],
      collisionExempt: { school_chapters: ['id'], council_chapters: ['id'] },
      tables: {
        school_chapters: [CHAPTER_A, CHAPTER_B].map((chapter_id) => ({
          school_id: schoolId,
          chapter_id,
          status: 'active',
          created_at: STAMP,
        })),
        council_chapters: [CHAPTER_A, CHAPTER_B].map((chapter_id) => ({
          council_id: COUNCIL,
          chapter_id,
          status: 'accepted',
        })),
        schools: [
          { id: CHECKED, name: 'Checked University', status: 'verified' },
          { id: NO_DOMAIN, name: 'Seeded University', status: 'unverified' },
        ],
        school_email_domains: [
          { school_id: CHECKED, domain: 'checked.edu', status: domainStatus },
        ],
        chapters: [
          {
            id: COUNCIL,
            name: 'Checked IFC',
            kind: 'council',
            council_school_id: schoolId,
            council_verified_at: STAMP,
            recruitment_model: 'open_bidding',
          },
        ],
      },
    });
    return new SupabaseInterestFormRepository(harness.client).findPlace(
      CHAPTER_A,
    );
  };

  it('names the school and council an address can be checked for', async () => {
    await expect(placeAt(CHECKED)).resolves.toEqual({
      schools: [
        { id: CHECKED, name: 'Checked University', domains: ['checked.edu'] },
      ],
      council: { id: COUNCIL, name: 'Checked IFC' },
    });
  });

  it.each([
    ['a school with no domain', NO_DOMAIN, 'verified'],
    ['a school whose domain is only proposed', CHECKED, 'proposed'],
  ])('counts %s as no school', async (_what, schoolId, domainStatus) => {
    await expect(placeAt(schoolId, domainStatus)).resolves.toEqual({
      schools: [],
      council: null,
    });
  });
});
