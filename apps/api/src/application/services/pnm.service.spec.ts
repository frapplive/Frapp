import type { InterestFormService } from './interest-form.service';
import { PnmService } from './pnm.service';
import type { IPnmRepository } from '#domain/repositories/pnm.repository.interface';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type {
  CouncilRecruitmentSeason,
  MasterList,
  Pnm,
} from '#domain/entities/pnm.entity';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

const COUNCIL = 'council-1';
const SCHOOL = 'school-1';
const ACTOR = 'officer-1';
const TERM = 'Spring 2027';
const CH_A = 'chapter-a';
const CH_B = 'chapter-b';

function pnm(over: Partial<Pnm> = {}): Pnm {
  return {
    id: 'pnm-1',
    school_id: SCHOOL,
    user_id: null,
    school_email: 'pat@rpi.edu',
    email_verified_at: '2026-11-24T00:00:00Z',
    first_name: 'Pat',
    last_name: 'Tier',
    preferred_name: null,
    class_year: 2030,
    phone: '5550001111',
    phone_shared: false,
    merged_into_id: null,
    created_via: 'interest_form',
    created_at: '2026-11-24T00:00:00Z',
    updated_at: '2026-11-24T00:00:00Z',
    ...over,
  };
}

function season(
  status: CouncilRecruitmentSeason['status'],
): CouncilRecruitmentSeason {
  return {
    council_id: COUNCIL,
    term: TERM,
    opens_at: '2027-01-10T00:00:00Z',
    closes_at: '2027-02-10T00:00:00Z',
    bid_window_opens_at: null,
    bid_window_closes_at: null,
    status,
    pnm_retention_days: 180,
    created_at: '2026-11-24T00:00:00Z',
    updated_at: '2026-11-24T00:00:00Z',
  };
}

/** What `council_master_list` answers for two candidates and two chapters. */
function list(over: Partial<MasterList> = {}): MasterList {
  const person = {
    preferred_name: null,
    class_year: 2030,
    email_verified: true,
    form_at: null,
    form_label: null,
  };
  return {
    season: season('open'),
    seasons: [season('open')],
    chapters: [
      {
        id: CH_B,
        name: 'Beta',
        branding: null,
        invited: true,
        interested: 1,
        bids: 1,
        bids_out: 0,
        joined: 1,
      },
      {
        id: CH_A,
        name: 'Alpha',
        branding: { short_name: 'ALF', colors: { accent: '#3E7BD6' } },
        invited: false,
        interested: 2,
        bids: 1,
        bids_out: 1,
        joined: 0,
      },
    ],
    people: [
      {
        ...person,
        id: 'pnm-1',
        first_name: 'Pat',
        last_name: 'Tier',
        school_email: 'pat@rpi.edu',
        has_phone: true,
        registered_at: '2027-01-12T00:00:00Z',
        form_at: '2027-01-12T00:00:00Z',
        form_label: 'quad-table',
        picks: [
          { chapter_id: CH_A, form_at: null, label: null, joined: false },
          {
            chapter_id: CH_B,
            form_at: '2027-01-11T00:00:00Z',
            label: 'instagram',
            joined: true,
          },
        ],
      },
      {
        ...person,
        id: 'pnm-2',
        first_name: 'Sam',
        last_name: 'Tier',
        school_email: 'sam@rpi.edu',
        has_phone: false,
        registered_at: '2027-01-11T00:00:00Z',
        picks: [
          {
            chapter_id: CH_A,
            form_at: '2027-01-11T00:00:00Z',
            label: null,
            joined: false,
          },
        ],
      },
    ],
    ...over,
  };
}

const council = (over: Record<string, unknown> = {}) => ({
  id: COUNCIL,
  kind: 'council',
  council_type: 'ifc',
  council_school_id: SCHOOL,
  council_verified_at: '2026-11-24T00:00:00Z',
  recruitment_model: 'open_bidding',
  ...over,
});

function setup() {
  const pnms = {
    findLatestSeason: jest.fn(),
    findSeason: jest.fn().mockResolvedValue(season('open')),
    createSeason: jest.fn(),
    updateSeason: jest.fn(),
    readMasterList: jest.fn().mockResolvedValue(list()),
    readRecruitmentCounts: jest.fn().mockResolvedValue(list()),
    advanceSeasons: jest.fn().mockResolvedValue([]),
    findRegistrantIds: jest.fn().mockResolvedValue(['pnm-1']),
    findAllRegistrantIds: jest.fn().mockResolvedValue(['pnm-1', 'pnm-2']),
    findLivePnmsAtSchool: jest.fn().mockResolvedValue([
      pnm(),
      pnm({
        id: 'pnm-2',
        first_name: 'Sam',
        school_email: 'sam@rpi.edu',
        phone: null,
      }),
    ]),
    logCouncilAccess: jest.fn().mockResolvedValue(undefined),
    findDismissals: jest.fn().mockResolvedValue([]),
    dismissDuplicate: jest.fn().mockResolvedValue(undefined),
    merge: jest.fn(),
    findLivePnm: jest.fn().mockResolvedValue(pnm()),
    isLinkedToChapter: jest.fn().mockResolvedValue(true),
    purgeExpired: jest.fn(),
  };
  const affiliations = {
    findLiveLinksForCouncil: jest.fn().mockResolvedValue([
      { id: 'l1', council_id: COUNCIL, chapter_id: CH_A, status: 'accepted' },
      { id: 'l2', council_id: COUNCIL, chapter_id: CH_B, status: 'accepted' },
      {
        id: 'l3',
        council_id: COUNCIL,
        chapter_id: 'chapter-c',
        status: 'proposed',
      },
    ]),
  };
  const chapters = { findById: jest.fn().mockResolvedValue(council()) };
  const interestForms = { pushUpChapter: jest.fn().mockResolvedValue(0) };
  const service = new PnmService(
    pnms,
    affiliations as unknown as IAffiliationRepository,
    chapters as unknown as IChapterRepository,
    interestForms as unknown as InterestFormService,
  );
  return { service, pnms, affiliations, chapters, interestForms };
}

afterEach(() => jest.restoreAllMocks());

describe('PnmService — the master list', () => {
  it('shows every form a candidate filled out, first one first, and every chapter they picked (#8788)', async () => {
    const { service, pnms } = setup();

    const view = await service.masterList(COUNCIL, ACTOR, null);

    expect(pnms.readMasterList).toHaveBeenCalledWith(COUNCIL, null, ACTOR);
    expect(view.candidates[0]).toMatchObject({
      id: 'pnm-1',
      forms: [
        {
          chapter_id: CH_B,
          label: 'instagram',
          filled_at: '2027-01-11T00:00:00Z',
        },
        {
          chapter_id: null,
          label: 'quad-table',
          filled_at: '2027-01-12T00:00:00Z',
        },
      ],
      chapter_ids: [CH_A, CH_B],
      joined_chapter_ids: [CH_B],
    });
    expect(view.candidates[1]).toMatchObject({
      forms: [{ chapter_id: CH_A, label: null }],
      chapter_ids: [CH_A],
      joined_chapter_ids: [],
    });
  });

  it("gives each chapter's counts by name with its mark, never its branding", async () => {
    const { service } = setup();

    const { chapters } = await service.masterList(COUNCIL, ACTOR, null);

    expect(chapters.map((c) => [c.name, c.interested, c.bids_out])).toEqual([
      ['Alpha', 2, 1],
      ['Beta', 1, 0],
    ]);
    expect(chapters[0]).not.toHaveProperty('branding');
    expect(chapters[0]).toHaveProperty('mark_text');
    expect(chapters.map((c) => c.color)).toEqual(['#3E7BD6', '#DDB844']);
  });

  it('gives the counts alone from a read that logs nobody', async () => {
    const { service, pnms } = setup();

    const counts = await service.recruitmentCounts(COUNCIL, ACTOR);
    const { season, chapters } = await service.masterList(COUNCIL, ACTOR, null);

    expect(counts).toEqual({ season, chapters, signed_up: 2 });
    expect(pnms.readRecruitmentCounts).toHaveBeenCalledWith(COUNCIL, ACTOR);
    expect(pnms.readMasterList).toHaveBeenCalledTimes(1);
  });

  it('gives no counts to a council that runs no recruitment', async () => {
    const { service, chapters } = setup();
    chapters.findById.mockResolvedValue(council({ recruitment_model: 'none' }));

    await expect(
      service.recruitmentCounts(COUNCIL, ACTOR),
    ).rejects.toBeInstanceOf(NotAllowedError);
  });

  it('never carries a phone number or a pick by itself: only whether there is one, and who joined', async () => {
    const { service } = setup();

    const view = await service.masterList(COUNCIL, ACTOR, null);

    expect(view.candidates.map((c) => c.has_phone)).toEqual([true, false]);
    for (const candidate of view.candidates) {
      expect(candidate).not.toHaveProperty('phone');
      expect(candidate).not.toHaveProperty('picks');
      expect(candidate).not.toHaveProperty('bid_state');
    }
  });

  it('a council with no season yet gets an empty page', async () => {
    const { service, pnms } = setup();
    pnms.readMasterList.mockResolvedValue(
      list({ season: null, seasons: [], chapters: [], people: [] }),
    );

    await expect(service.masterList(COUNCIL, ACTOR, null)).resolves.toEqual({
      season: null,
      seasons: [],
      chapters: [],
      candidates: [],
    });
  });

  it('refuses a council whose recruitment model is none', async () => {
    const { service, chapters } = setup();
    chapters.findById.mockResolvedValue(council({ recruitment_model: 'none' }));

    const error = await service
      .masterList(COUNCIL, ACTOR, TERM)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NotAllowedError);
    expect((error as NotAllowedError).getResponse()).toMatchObject({
      code: 'council.recruitment_off',
    });
  });

  it('a season the council lacks is 404', async () => {
    const { service, pnms } = setup();
    pnms.readMasterList.mockResolvedValue(null);

    await expect(service.masterList(COUNCIL, ACTOR, TERM)).rejects.toThrow(
      NotFoundError,
    );
  });
});

describe('PnmService — phone numbers', () => {
  it('logs the phone read before reading it', async () => {
    const { service, pnms } = setup();
    const order: string[] = [];
    pnms.logCouncilAccess.mockImplementation(async () => {
      order.push('log');
    });
    pnms.findLivePnmsAtSchool.mockImplementation(async () => {
      order.push('read');
      return [pnm()];
    });

    const result = await service.revealPhone(COUNCIL, ACTOR, 'pnm-1');

    expect(result).toEqual({ phone: '5550001111' });
    expect(pnms.logCouncilAccess).toHaveBeenCalledWith(COUNCIL, ACTOR, [
      { pnmId: 'pnm-1', fields: ['phone'] },
    ]);
    // The record is read to find it, but the number goes out only after the log.
    expect(order).toEqual(['read', 'log']);
  });

  it('gives no number when the log write fails', async () => {
    const { service, pnms } = setup();
    pnms.logCouncilAccess.mockRejectedValue(new Error('log down'));

    await expect(service.revealPhone(COUNCIL, ACTOR, 'pnm-1')).rejects.toThrow(
      'log down',
    );
  });

  it("a PNM not on this council's list is 404, and nothing is logged", async () => {
    const { service, pnms } = setup();
    pnms.findRegistrantIds.mockResolvedValue([]);

    await expect(service.revealPhone(COUNCIL, ACTOR, 'pnm-9')).rejects.toThrow(
      NotFoundError,
    );
    expect(pnms.logCouncilAccess).not.toHaveBeenCalled();
  });
});

describe('PnmService — the merge queue', () => {
  it('suggests the same name with the same phone or class year, without the number', async () => {
    const { service, pnms } = setup();
    pnms.findLivePnmsAtSchool.mockResolvedValue([
      pnm({ id: 'a', phone: '(518) 555-0142' }),
      pnm({ id: 'b', school_email: 'pat.t@rpi.edu', phone: '5185550142' }),
      pnm({ id: 'c', first_name: 'Someone', last_name: 'Else' }),
    ]);

    const pairs = await service.duplicates(COUNCIL, ACTOR);

    expect(pairs).toHaveLength(1);
    expect(pairs[0].reasons).toEqual([
      'same_name_and_phone',
      'same_name_and_class_year',
    ]);
    expect(JSON.stringify(pairs)).not.toContain('555');
  });

  it('logs every PNM a suggested pair shows', async () => {
    const { service, pnms } = setup();
    pnms.findLivePnmsAtSchool.mockResolvedValue([
      pnm({ id: 'a' }),
      pnm({ id: 'b', school_email: 'pat.t@rpi.edu' }),
    ]);

    await service.duplicates(COUNCIL, ACTOR);

    expect(pnms.logCouncilAccess).toHaveBeenCalledWith(COUNCIL, ACTOR, [
      { pnmId: 'a', fields: ['name', 'school_email', 'class_year'] },
      { pnmId: 'b', fields: ['name', 'school_email', 'class_year'] },
    ]);
  });

  it('matches one number written with and without its country code', async () => {
    const { service, pnms } = setup();
    pnms.findLivePnmsAtSchool.mockResolvedValue([
      pnm({ id: 'a', class_year: null, phone: '+1 518 555 0142' }),
      pnm({
        id: 'b',
        class_year: 2031,
        school_email: 'b@rpi.edu',
        phone: '(518) 555-0142',
      }),
    ]);

    const pairs = await service.duplicates(COUNCIL, ACTOR);

    expect(pairs.map((p) => p.reasons)).toEqual([['same_name_and_phone']]);
  });

  it('leaves out a pair an officer dismissed', async () => {
    const { service, pnms } = setup();
    pnms.findLivePnmsAtSchool.mockResolvedValue([
      pnm({ id: 'a' }),
      pnm({ id: 'b', school_email: 'pat.t@rpi.edu' }),
    ]);
    pnms.findDismissals.mockResolvedValue([
      { council_id: COUNCIL, pnm_a: 'a', pnm_b: 'b' },
    ]);

    await expect(service.duplicates(COUNCIL, ACTOR)).resolves.toEqual([]);
  });

  it('dismisses only two of its own registrants, in order', async () => {
    const { service, pnms } = setup();
    pnms.findRegistrantIds.mockResolvedValue(['pnm-2', 'pnm-1']);

    await service.dismissDuplicate(COUNCIL, ACTOR, 'pnm-2', 'pnm-1');

    expect(pnms.dismissDuplicate).toHaveBeenCalledWith(
      COUNCIL,
      'pnm-1',
      'pnm-2',
      ACTOR,
    );

    pnms.findRegistrantIds.mockResolvedValue(['pnm-1']);
    await expect(
      service.dismissDuplicate(COUNCIL, ACTOR, 'pnm-1', 'pnm-9'),
    ).rejects.toThrow(NotFoundError);
  });

  it('orders mixed-case ids the way Postgres compares uuids', async () => {
    const { service, pnms } = setup();
    const upper = 'B1000000-0000-4000-8000-000000000000';
    const lower = 'a2000000-0000-4000-8000-000000000000';
    pnms.findRegistrantIds.mockResolvedValue([upper.toLowerCase(), lower]);

    await service.dismissDuplicate(COUNCIL, ACTOR, upper, lower);

    expect(pnms.dismissDuplicate).toHaveBeenCalledWith(
      COUNCIL,
      lower,
      upper.toLowerCase(),
      ACTOR,
    );
  });

  it.each([
    ['already_merged', ConflictError, 'pnm.already_merged'],
    ['two_accounts', ConflictError, 'pnm.two_accounts'],
    ['not_found', NotFoundError, 'pnm.not_found'],
  ])('maps a %s merge refusal', async (reason, Exception, code) => {
    const { service, pnms } = setup();
    pnms.merge.mockResolvedValue({ ok: false, reason });

    const error = await service
      .merge(COUNCIL, ACTOR, 'pnm-1', 'pnm-2')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Exception);
    expect((error as ConflictError).getResponse()).toMatchObject({ code });
  });

  it('merges through the database function with the acting council', async () => {
    const { service, pnms } = setup();
    pnms.merge.mockResolvedValue({
      ok: true,
      survivor_id: 'pnm-1',
      candidate_conflicts: 0,
    });

    await expect(
      service.merge(COUNCIL, ACTOR, 'pnm-1', 'pnm-2'),
    ).resolves.toEqual({ survivor_id: 'pnm-1', candidate_conflicts: 0 });
    expect(pnms.merge).toHaveBeenCalledWith(COUNCIL, 'pnm-1', 'pnm-2', ACTOR);
  });

  it('an unverified council merges nothing', async () => {
    const { service, chapters, pnms } = setup();
    chapters.findById.mockResolvedValue(council({ council_verified_at: null }));

    await expect(
      service.merge(COUNCIL, ACTOR, 'pnm-1', 'pnm-2'),
    ).rejects.toThrow(NotFoundError);
    expect(pnms.merge).not.toHaveBeenCalled();
  });
});

describe('PnmService — seasons', () => {
  it('creates a season with the 180-day default, and refuses a duplicate term', async () => {
    const { service, pnms } = setup();
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-05T00:00:00Z'));
    pnms.createSeason.mockResolvedValueOnce(season('planned'));

    await service.createSeason(COUNCIL, {
      term: '  Spring   2027 ',
      opens_at: '2027-01-10T00:00:00Z',
      closes_at: '2027-02-10T00:00:00Z',
    });

    expect(pnms.createSeason).toHaveBeenCalledWith(
      expect.objectContaining({
        council_id: COUNCIL,
        term: TERM,
        pnm_retention_days: 180,
        status: 'planned',
      }),
    );

    pnms.createSeason.mockResolvedValueOnce(null);
    await expect(
      service.createSeason(COUNCIL, {
        term: TERM,
        opens_at: '2027-01-10T00:00:00Z',
        closes_at: '2027-02-10T00:00:00Z',
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('sets a season planned, open or closed by its dates (#8788)', async () => {
    const { service, pnms } = setup();
    pnms.createSeason.mockResolvedValue(season('open'));
    const input = {
      term: TERM,
      opens_at: '2027-01-10T00:00:00Z',
      closes_at: '2027-02-10T00:00:00Z',
    };
    for (const [now, status] of [
      ['2027-01-09T23:59:59Z', 'planned'],
      ['2027-01-10T00:00:00Z', 'open'],
      ['2027-02-10T00:00:00Z', 'closed'],
    ]) {
      jest.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
      await service.createSeason(COUNCIL, input);
      expect(pnms.createSeason).toHaveBeenLastCalledWith(
        expect.objectContaining({ status }),
      );
    }
  });

  it("a season whose dates open it pushes each accepted chapter's form PNMs up, once (#5977)", async () => {
    const { service, pnms, interestForms } = setup();
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-08T12:00:00Z'));
    pnms.findSeason.mockResolvedValueOnce(season('planned'));
    pnms.updateSeason.mockResolvedValueOnce(season('open'));
    await service.updateSeason(COUNCIL, TERM, {
      opens_at: '2027-01-08T00:00:00Z',
    });
    expect(pnms.updateSeason).toHaveBeenCalledWith(COUNCIL, TERM, {
      opens_at: '2027-01-08T00:00:00Z',
      status: 'open',
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(interestForms.pushUpChapter.mock.calls.map(([id]) => id)).toEqual([
      CH_A,
      CH_B,
    ]);

    // Saving an already-open season again pushes nothing.
    interestForms.pushUpChapter.mockClear();
    pnms.findSeason.mockResolvedValueOnce(season('open'));
    pnms.updateSeason.mockResolvedValueOnce(season('open'));
    await service.updateSeason(COUNCIL, TERM, { pnm_retention_days: 90 });
    await new Promise((resolve) => setImmediate(resolve));
    expect(interestForms.pushUpChapter).not.toHaveBeenCalled();
  });

  it('the hourly sweep sends up the chapters of each season it opened (#8788)', async () => {
    const { service, pnms, interestForms } = setup();
    const now = new Date('2027-01-10T01:00:00Z');

    await expect(service.advanceSeasons(now)).resolves.toBe(0);
    expect(interestForms.pushUpChapter).not.toHaveBeenCalled();

    pnms.advanceSeasons.mockResolvedValueOnce([COUNCIL]);
    await expect(service.advanceSeasons(now)).resolves.toBe(1);
    expect(pnms.advanceSeasons).toHaveBeenLastCalledWith(now);
    expect(interestForms.pushUpChapter).toHaveBeenCalledTimes(2);
  });

  it('refuses a season that closes before it opens', async () => {
    const { service } = setup();

    await expect(
      service.createSeason(COUNCIL, {
        term: TERM,
        opens_at: '2027-02-10T00:00:00Z',
        closes_at: '2027-01-10T00:00:00Z',
      }),
    ).rejects.toThrow('ends after it opens');
  });
});

describe('PnmService — a chapter reading a PNM', () => {
  it('serves a linked PNM, with the phone only when shared', async () => {
    const { service, pnms } = setup();

    const hidden = await service.getForChapter(CH_A, 'pnm-1');
    expect(hidden.phone).toBeNull();
    expect(pnms.isLinkedToChapter).toHaveBeenCalledWith(CH_A, 'pnm-1');

    pnms.findLivePnm.mockResolvedValue(pnm({ phone_shared: true }));
    const shared = await service.getForChapter(CH_A, 'pnm-1');
    expect(shared.phone).toBe('5550001111');
  });

  it('a PNM not linked to the chapter is 404, not 403 (§ 4.2 rule 4)', async () => {
    const { service, pnms } = setup();
    pnms.isLinkedToChapter.mockResolvedValue(false);

    await expect(service.getForChapter(CH_A, 'pnm-1')).rejects.toThrow(
      NotFoundError,
    );
  });
});
