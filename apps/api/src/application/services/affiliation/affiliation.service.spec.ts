import type { InterestFormService } from '../interest-form.service';
import type { AnalyticsService } from '../analytics.service';
import { AffiliationService } from './affiliation.service';
import type { CouncilAskService } from './council-ask.service';
import type { CouncilLinkNoticeService } from './council-link-notice.service';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import type { CouncilChapter } from '#domain/entities/council-chapter.entity';
import type { SchoolChapter } from '#domain/entities/school.entity';
import { ConflictError, NotFoundError } from '#domain/errors/domain-error';

const CHAPTER = 'chapter-1';
const COUNCIL = 'council-1';
const SCHOOL = 'school-1';
const ACTOR = 'user-1';

const school = {
  id: SCHOOL,
  name: 'Rensselaer Polytechnic Institute',
  short_name: 'RPI',
  status: 'verified',
};

function schoolLink(over: Partial<SchoolChapter> = {}): SchoolChapter {
  return {
    id: 'sl-1',
    school_id: SCHOOL,
    chapter_id: CHAPTER,
    is_primary: true,
    status: 'active',
    proposed_by: ACTOR,
    confirmed_by: ACTOR,
    confirmed_at: '2026-11-24T00:00:00Z',
    ended_at: null,
    created_at: '2026-11-24T00:00:00Z',
    ...over,
  };
}

function councilLink(over: Partial<CouncilChapter> = {}): CouncilChapter {
  return {
    id: 'cl-1',
    council_id: COUNCIL,
    chapter_id: CHAPTER,
    status: 'proposed',
    proposed_by_side: 'council',
    proposed_by: ACTOR,
    decided_by: null,
    decided_at: null,
    created_at: '2026-11-24T00:00:00Z',
    sent_at: '2026-11-25T00:00:00Z',
    ...over,
  };
}

const listing = (over: Record<string, unknown>) => ({
  id: CHAPTER,
  name: 'Phi Gamma Delta',
  kind: 'chapter',
  org_archetype: 'ifc',
  university: 'RPI',
  council_type: null,
  council_school_id: null,
  council_verified_at: null,
  recruitment_model: null,
  branding: null,
  ...over,
});

const ifcListing = listing({
  id: COUNCIL,
  name: 'RPI IFC',
  kind: 'council',
  org_archetype: 'council',
  council_type: 'ifc',
  council_school_id: SCHOOL,
  recruitment_model: 'open_bidding',
});

function setup() {
  const repo = {
    findLiveSchoolLinks: jest.fn().mockResolvedValue([schoolLink()]),
    proposeSchoolLink: jest.fn().mockResolvedValue(true),
    setSchoolLinkStatus: jest.fn(),
    findLiveLinksForCouncil: jest.fn().mockResolvedValue([]),
    findLiveLinksForChapter: jest.fn().mockResolvedValue([]),
    findCouncilLink: jest.fn(),
    findChapterLink: jest.fn(),
    setCouncilLinkStatus: jest.fn(),
    findAsksOf: jest.fn(),
    claimNotices: jest.fn(),
    markNoticeInApp: jest.fn(),
    settleNotice: jest.fn(),
    findActiveChapterIdsAtSchool: jest.fn().mockResolvedValue([]),
    findCouncilsAtSchools: jest.fn().mockResolvedValue([ifcListing]),
    findListings: jest
      .fn()
      .mockImplementation((ids: string[]) =>
        Promise.resolve(ids.includes(COUNCIL) ? [ifcListing] : []),
      ),
  };
  const chapters = {
    findById: jest.fn().mockResolvedValue({
      id: CHAPTER,
      org_archetype: 'ifc',
      kind: 'chapter',
    }),
  };
  const schools = {
    findById: jest.fn().mockResolvedValue(school),
    findByIds: jest.fn().mockResolvedValue([school]),
    findLiveMembership: jest.fn().mockResolvedValue({ id: 'sm-1' }),
  };
  const asks = {
    askersOf: jest.fn().mockResolvedValue(new Map()),
    canAnswer: jest.fn().mockResolvedValue(true),
  };
  const notices = { tell: jest.fn().mockResolvedValue(undefined) };
  const analytics = {
    trackForChapter: jest.fn().mockResolvedValue(undefined),
  };
  const interestForms = { pushUpChapter: jest.fn().mockResolvedValue(0) };
  const service = new AffiliationService(
    repo,
    chapters as unknown as IChapterRepository,
    schools as unknown as ISchoolRepository,
    interestForms as unknown as InterestFormService,
    asks as unknown as CouncilAskService,
    notices as unknown as CouncilLinkNoticeService,
    analytics as unknown as AnalyticsService,
  );
  return {
    service,
    repo,
    chapters,
    schools,
    interestForms,
    asks,
    notices,
    analytics,
  };
}

describe('AffiliationService — the chapter side', () => {
  describe("the invite of a council that isn't approved yet (#8756)", () => {
    const held = () => {
      const made = setup();
      made.repo.findLiveLinksForChapter.mockResolvedValue([councilLink()]);
      made.repo.findListings.mockImplementation((ids: string[]) =>
        Promise.resolve(ids.includes(COUNCIL) ? [ifcListing] : []),
      );
      made.repo.findChapterLink.mockResolvedValue(councilLink());
      made.repo.setCouncilLinkStatus.mockResolvedValue({
        ok: true,
        link: councilLink({ status: 'accepted' }),
      });
      return made;
    };

    it('is held back: the chapter sees the council with no invite', async () => {
      const { service } = held();
      expect((await service.getForChapter(CHAPTER)).councils).toEqual([
        expect.objectContaining({
          council: expect.objectContaining({ id: COUNCIL, verified: false }),
          link: null,
        }),
      ]);
    });

    it('joins the chapter when it asks for itself', async () => {
      const { service, repo } = held();
      await service.requestCouncil(CHAPTER, 'actor', COUNCIL);
      expect(repo.setCouncilLinkStatus).toHaveBeenCalledWith(
        COUNCIL,
        CHAPTER,
        'chapter',
        'accepted',
        'actor',
        'cl-1',
      );
    });

    it("can't be answered from a screen that still shows it", async () => {
      const { service, repo } = held();
      await expect(
        service.decideForChapter(CHAPTER, 'actor', 'cl-1', 'accepted'),
      ).rejects.toThrow();
      expect(repo.setCouncilLinkStatus).not.toHaveBeenCalled();
    });
  });

  it('still shows an unapproved council the chapter asked to join', async () => {
    const { service, repo } = setup();
    repo.findLiveLinksForChapter.mockResolvedValue([
      councilLink({ proposed_by_side: 'chapter' }),
    ]);

    expect((await service.getForChapter(CHAPTER)).councils).toHaveLength(1);
  });

  it("lists the chapter's school and the councils at it, with the link and offer", async () => {
    const { service, repo } = setup();
    repo.findCouncilsAtSchools.mockResolvedValue([
      { ...ifcListing, council_verified_at: '2026-12-22T00:00:00Z' },
    ]);
    repo.findLiveLinksForChapter.mockResolvedValue([councilLink()]);

    const view = await service.getForChapter(CHAPTER);

    expect(repo.findCouncilsAtSchools).toHaveBeenCalledWith([SCHOOL]);
    expect(view.schools).toEqual([
      {
        link_id: 'sl-1',
        status: 'active',
        is_primary: true,
        school: { id: SCHOOL, name: school.name, short_name: 'RPI' },
      },
    ]);
    expect(view.councils).toEqual([
      expect.objectContaining({
        council: expect.objectContaining({
          id: COUNCIL,
          verified: true,
          recruits: true,
        }),
        link: expect.objectContaining({
          id: 'cl-1',
          proposed_by_side: 'council',
        }),
        offered: true,
      }),
    ]);
  });

  it('shows no councils until the school is confirmed', async () => {
    const { service, repo } = setup();
    repo.findLiveSchoolLinks.mockResolvedValue([
      schoolLink({
        status: 'proposed',
        confirmed_by: null,
        confirmed_at: null,
      }),
    ]);
    repo.findCouncilsAtSchools.mockResolvedValue([]);

    const view = await service.getForChapter(CHAPTER);

    expect(repo.findCouncilsAtSchools).toHaveBeenCalledWith([]);
    expect(view.councils).toEqual([]);
  });

  it("doesn't offer an IFC to a Panhellenic chapter, but still lists it", async () => {
    const { service, chapters } = setup();
    chapters.findById.mockResolvedValue({ id: CHAPTER, org_archetype: 'npc' });

    const view = await service.getForChapter(CHAPTER);

    expect(view.councils[0].offered).toBe(false);
  });

  it("proposes and confirms the officer's own school pick", async () => {
    const { service, repo } = setup();
    repo.findLiveSchoolLinks.mockResolvedValue([
      schoolLink({ status: 'proposed' }),
    ]);
    repo.setSchoolLinkStatus.mockResolvedValue({
      ok: true,
      link: schoolLink(),
    });

    const linked = await service.linkSchool(CHAPTER, ACTOR, SCHOOL);

    expect(repo.proposeSchoolLink).toHaveBeenCalledWith(CHAPTER, SCHOOL, ACTOR);
    expect(repo.setSchoolLinkStatus).toHaveBeenCalledWith(
      CHAPTER,
      'sl-1',
      'active',
      ACTOR,
    );
    expect(linked.status).toBe('active');
  });

  it('refuses a school already confirmed, and an unknown or suspended school', async () => {
    const { service, repo, schools } = setup();
    repo.proposeSchoolLink.mockResolvedValue(false);
    await expect(service.linkSchool(CHAPTER, ACTOR, SCHOOL)).rejects.toThrow(
      ConflictError,
    );

    schools.findById.mockResolvedValue({ ...school, status: 'suspended' });
    await expect(service.linkSchool(CHAPTER, ACTOR, SCHOOL)).rejects.toThrow(
      NotFoundError,
    );
  });

  it("asks to join from the chapter's side", async () => {
    const { service, repo } = setup();
    repo.setCouncilLinkStatus.mockResolvedValue({
      ok: true,
      link: councilLink({ proposed_by_side: 'chapter' }),
    });

    const link = await service.requestCouncil(CHAPTER, ACTOR, COUNCIL);

    expect(repo.setCouncilLinkStatus).toHaveBeenCalledWith(
      COUNCIL,
      CHAPTER,
      'chapter',
      'proposed',
      ACTOR,
      null,
    );
    expect(link.proposed_by_side).toBe('chapter');
  });

  it('asks only for an officer who confirmed their email at its school (#8916)', async () => {
    const { service, repo, schools } = setup();
    schools.findLiveMembership.mockResolvedValue(null);
    const error = await service
      .requestCouncil(CHAPTER, ACTOR, COUNCIL)
      .catch((e: unknown) => e);
    expect(schools.findLiveMembership).toHaveBeenCalledWith(SCHOOL, ACTOR);
    expect(error).toBeInstanceOf(ConflictError);
    expect(error).toMatchObject({
      body: { code: 'affiliation.school_unverified' },
    });
    expect(repo.setCouncilLinkStatus).not.toHaveBeenCalled();
  });

  it('says yes to an invite with no email check, and tells whoever asked', async () => {
    const { service, repo, schools, notices } = setup();
    schools.findLiveMembership.mockResolvedValue(null);
    repo.findListings.mockResolvedValue([
      { ...ifcListing, council_verified_at: '2026-11-25T00:00:00Z' },
    ]);
    repo.findChapterLink.mockResolvedValue(councilLink());
    repo.setCouncilLinkStatus.mockResolvedValue({
      ok: true,
      link: councilLink({ status: 'accepted' }),
    });
    await service.decideForChapter(CHAPTER, ACTOR, 'cl-1', 'accepted');
    expect(schools.findLiveMembership).not.toHaveBeenCalled();
    expect(notices.tell).toHaveBeenCalledWith('cl-1');
  });

  it('names who asked on an ask the reader answers, and on no other', async () => {
    const { service, repo, asks } = setup();
    const theirs = councilLink({ id: 'cl-1' });
    repo.findCouncilsAtSchools.mockResolvedValue([
      { ...ifcListing, council_verified_at: '2026-11-25T00:00:00Z' },
    ]);
    repo.findLiveLinksForChapter.mockResolvedValue([theirs]);
    const jordan = { name: 'Jordan', title: null, school_email: null };
    asks.askersOf.mockResolvedValue(new Map([['cl-1', jordan]]));
    const view = await service.getForChapter(CHAPTER);
    expect(view.councils[0].link?.asked_by).toEqual(jordan);

    repo.findLiveLinksForChapter.mockResolvedValue([
      councilLink({ proposed_by_side: 'chapter' }),
    ]);
    await service.getForChapter(CHAPTER);
    expect(asks.askersOf).toHaveBeenLastCalledWith([], expect.any(Map));
  });

  it("answers only its own chapter's link: another chapter's link id is 404", async () => {
    const { service, repo } = setup();
    repo.findChapterLink.mockResolvedValue(null);

    await expect(
      service.decideForChapter(CHAPTER, ACTOR, 'cl-other', 'accepted'),
    ).rejects.toThrow(NotFoundError);
    expect(repo.findChapterLink).toHaveBeenCalledWith(CHAPTER, 'cl-other');
    expect(repo.setCouncilLinkStatus).not.toHaveBeenCalled();
  });

  it.each([
    ['no_shared_school', 'affiliation.no_shared_school', ConflictError],
    ['invalid_transition', 'affiliation.invalid_transition', ConflictError],
    ['exists', 'affiliation.exists', ConflictError],
    ['wrong_kind', 'affiliation.not_found', NotFoundError],
    ['not_found', 'affiliation.not_found', NotFoundError],
  ])('maps the database refusal %s to %s', async (reason, code, Exception) => {
    const { service, repo } = setup();
    repo.setCouncilLinkStatus.mockResolvedValue({ ok: false, reason });

    const error = await service
      .requestCouncil(CHAPTER, ACTOR, COUNCIL)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Exception);
    expect((error as ConflictError).getResponse()).toMatchObject({
      code,
    });
  });
});

describe('AffiliationService — the council side', () => {
  it("lists its chapters' public listings and links, never a chapter it isn't linked to", async () => {
    const { service, repo } = setup();
    repo.findLiveLinksForCouncil.mockResolvedValue([
      councilLink({ status: 'accepted' }),
    ]);
    repo.findListings.mockResolvedValue([listing({})]);

    const rows = await service.listForCouncil(COUNCIL, ACTOR);

    expect(repo.findLiveLinksForCouncil).toHaveBeenCalledWith(COUNCIL);
    expect(repo.findListings).toHaveBeenCalledWith([CHAPTER]);
    expect(rows).toEqual([
      {
        link: expect.objectContaining({ status: 'accepted' }),
        chapter: {
          id: CHAPTER,
          name: 'Phi Gamma Delta',
          org_archetype: 'ifc',
          university: 'RPI',
          mark_text: null,
          color: '#4F2683',
        },
      },
    ]);
  });

  it('says who asked, and when, only to a caller who can answer (#8916)', async () => {
    const { service, repo, asks } = setup();
    repo.findLiveLinksForCouncil.mockResolvedValue([
      councilLink({ proposed_by_side: 'chapter' }),
    ]);
    repo.findListings.mockResolvedValue([listing({})]);
    const morgan = {
      name: 'Morgan',
      title: 'President',
      school_email: 'morgan@northfield.edu',
    };
    asks.askersOf.mockImplementation((links: CouncilChapter[]) =>
      Promise.resolve(new Map(links.map((link) => [link.id, morgan]))),
    );

    const [mine] = await service.listForCouncil(COUNCIL, ACTOR);
    expect(asks.canAnswer).toHaveBeenCalledWith('council', COUNCIL, ACTOR);
    expect(mine.link).toMatchObject({
      asked_by: morgan,
      created_at: '2026-11-25T00:00:00Z',
    });

    asks.canAnswer.mockResolvedValue(false);
    const [theirs] = await service.listForCouncil(COUNCIL, ACTOR);
    expect(theirs.link.asked_by).toBeNull();
  });

  it("sends each chapter's text mark, never its branding or its logo (#6071)", async () => {
    const { service, repo } = setup();
    repo.findLiveLinksForCouncil.mockResolvedValue([
      councilLink({ status: 'accepted' }),
      councilLink({ id: 'cl-2', chapter_id: 'b', status: 'accepted' }),
    ]);
    repo.findListings.mockResolvedValue([
      listing({ branding: { short_name: 'FIJI', accent_color: '#000000' } }),
      listing({
        id: 'b',
        name: 'Sigma Chi',
        branding: { greek_letters: 'ΣΧ', show_greek_letters: false },
      }),
    ]);

    const rows = await service.listForCouncil(COUNCIL, ACTOR);

    expect(rows.map((row) => row.chapter.mark_text)).toEqual(['FIJI', null]);
    expect(rows[0].chapter).not.toHaveProperty('branding');
    expect(rows[0].chapter).not.toHaveProperty('logo_url');
  });

  it('offers chapters at its school with no live link, offered archetypes first', async () => {
    const { service, repo, chapters } = setup();
    chapters.findById.mockResolvedValue({
      id: COUNCIL,
      kind: 'council',
      council_type: 'ifc',
      council_school_id: SCHOOL,
    });
    repo.findActiveChapterIdsAtSchool.mockResolvedValue(['a', 'b', 'linked']);
    repo.findLiveLinksForCouncil.mockResolvedValue([
      councilLink({ chapter_id: 'linked' }),
    ]);
    repo.findListings.mockResolvedValue([
      listing({ id: 'a', name: 'Alpha Phi', org_archetype: 'npc' }),
      listing({
        id: 'b',
        name: 'Zeta Psi',
        org_archetype: 'ifc',
        branding: { greek_letters: 'ΖΨ' },
      }),
    ]);

    const rows = await service.inviteCandidates(COUNCIL);

    expect(repo.findActiveChapterIdsAtSchool).toHaveBeenCalledWith(SCHOOL);
    expect(repo.findListings).toHaveBeenCalledWith(['a', 'b']);
    expect(rows.map((r) => [r.chapter.id, r.offered])).toEqual([
      ['b', true],
      ['a', false],
    ]);
    // Each candidate by its own text mark too (#6071).
    expect(rows.map((r) => r.chapter.mark_text)).toEqual(['ΖΨ', null]);
  });

  it("decides only its own council's link", async () => {
    const { service, repo } = setup();
    repo.findCouncilLink.mockResolvedValue(councilLink({ status: 'accepted' }));
    repo.setCouncilLinkStatus.mockResolvedValue({
      ok: true,
      link: councilLink({ status: 'suspended' }),
    });

    const link = await service.decideForCouncil(
      COUNCIL,
      ACTOR,
      'cl-1',
      'suspended',
    );

    expect(repo.findCouncilLink).toHaveBeenCalledWith(COUNCIL, 'cl-1');
    expect(repo.setCouncilLinkStatus).toHaveBeenCalledWith(
      COUNCIL,
      CHAPTER,
      'council',
      'suspended',
      ACTOR,
      'cl-1',
    );
    expect(link.status).toBe('suspended');
  });

  it("pushes the chapter's form PNMs up once a link is accepted, and not before (#5977)", async () => {
    const { service, repo, interestForms } = setup();
    repo.findCouncilLink.mockResolvedValue(councilLink({ status: 'proposed' }));
    repo.setCouncilLinkStatus.mockResolvedValue({
      ok: true,
      link: councilLink({ status: 'declined' }),
    });
    await service.decideForCouncil(COUNCIL, ACTOR, 'cl-1', 'declined');
    expect(interestForms.pushUpChapter).not.toHaveBeenCalled();

    repo.setCouncilLinkStatus.mockResolvedValue({
      ok: true,
      link: councilLink({ status: 'accepted' }),
    });
    await service.decideForCouncil(COUNCIL, ACTOR, 'cl-1', 'accepted');
    expect(interestForms.pushUpChapter).toHaveBeenCalledWith(CHAPTER);
  });
});
