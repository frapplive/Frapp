import type { ConfigService } from '@nestjs/config';
import {
  assertContentFreeProperties,
  COUNCIL_SCHOOL_REFUSAL,
  schoolPageFor,
  type SchoolPiece,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type {
  ClaimedCouncilSchoolMail,
  CouncilSchoolShare,
} from '#domain/entities/council-school-share.entity';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import type { AnalyticsService } from './analytics.service';
import { CouncilSchoolService } from './council-school.service';
import type { MemberService } from './member.service';

const COUNCIL = 'council-1';
const OFFICER = 'user-officer';
const DEAN = 'user-dean';

const share = (over: Partial<CouncilSchoolShare> = {}): CouncilSchoolShare => ({
  id: 'share-1',
  council_id: COUNCIL,
  email: 'dean@northfield.edu',
  pieces: ['numbers'],
  shared_by: 'Jordan Reyes',
  opened_by_name: null,
  opened_at: null,
  mail_due_at: null,
  created_at: '2026-12-22T18:40:00Z',
  ...over,
});

const claimed: ClaimedCouncilSchoolMail = {
  id: 'share-1',
  council_id: COUNCIL,
  email: 'dean@northfield.edu',
  pieces: ['numbers'],
  attempts: 1,
  council_name: 'Interfraternity Council',
  shared_by: 'Jordan Reyes',
};

const person = (id: string, over: object = {}) => ({
  id,
  first_name: 'Tyler',
  last_name: `Nguyen${id}`,
  preferred_name: null,
  school_email: `${id}@northfield.edu`,
  class_year: 2030,
  has_phone: true,
  email_verified: true,
  registered_at: '2027-01-12T15:00:00Z',
  form_at: null,
  form_label: null,
  picks: [],
  ...over,
});

function setup(
  options: {
    shares?: CouncilSchoolShare[];
    model?: string;
    phone?: string;
  } = {},
) {
  const repo = {
    findByCouncil: jest.fn().mockResolvedValue(options.shares ?? []),
    findByEmail: jest.fn().mockResolvedValue(options.shares ?? []),
    create: jest.fn().mockResolvedValue('share-1'),
    setPieces: jest.fn().mockResolvedValue(true),
    delete: jest.fn().mockResolvedValue(true),
    markOpened: jest.fn().mockResolvedValue(undefined),
    readList: jest.fn().mockResolvedValue({
      season: { term: 'Spring 2027' },
      seasons: [],
      chapters: [{ id: 'lambda', interested: 2, bids: 4, joined: 1 }],
      people: [
        person('a', {
          ...(options.phone ? { phone: options.phone } : {}),
          form_at: '2027-01-12T15:00:00Z',
          picks: [
            {
              chapter_id: 'lambda',
              form_at: '2027-01-13T15:00:00Z',
              label: null,
              joined: true,
            },
          ],
        }),
        person('b'),
      ],
    }),
    claimMail: jest.fn().mockResolvedValue([claimed]),
    markMailed: jest.fn().mockResolvedValue(undefined),
  };
  const chapters = {
    findById: jest.fn().mockResolvedValue({
      id: COUNCIL,
      name: 'Interfraternity Council',
      kind: 'council',
      council_school_id: 'school-1',
      recruitment_model: options.model ?? 'open_bidding',
      branding: null,
    }),
  };
  const schools = {
    findVerifiedDomains: jest
      .fn()
      .mockResolvedValue(new Map([['school-1', ['northfield.edu']]])),
    // The database's rule: `d.northfield.edu` is another campus's.
    findSchoolIdsForEmail: jest
      .fn()
      .mockImplementation((address: string) =>
        Promise.resolve(
          address.endsWith('@northfield.edu')
            ? ['school-1']
            : address.endsWith('@d.northfield.edu')
              ? ['school-2']
              : [],
        ),
      ),
  };
  const affiliations = {
    findLiveLinksForCouncil: jest.fn().mockResolvedValue([
      { chapter_id: 'lambda', status: 'accepted' },
      { chapter_id: 'invited', status: 'proposed' },
    ]),
    findListings: jest
      .fn()
      .mockImplementation((ids: string[]) =>
        Promise.resolve(
          ids.map((id) => ({ id, name: 'Lambda Mu', branding: null })),
        ),
      ),
  };
  const email = {
    sendCouncilSchoolShareEmail: jest.fn().mockResolvedValue(true),
  };
  const members = {
    findRosterByChapter: jest.fn().mockResolvedValue([
      { user_id: 'x', display_name: 'Jordan Reyes', title: 'President' },
      { user_id: 'y', display_name: 'No Title', title: null },
    ]),
  };
  const analytics = { trackForChapter: jest.fn().mockResolvedValue(undefined) };
  const service = new CouncilSchoolService(
    repo,
    chapters as unknown as IChapterRepository,
    schools as unknown as ISchoolRepository,
    affiliations as unknown as IAffiliationRepository,
    email as unknown as IEmailProvider,
    members as unknown as MemberService,
    analytics as unknown as AnalyticsService,
    { get: () => undefined } as unknown as ConfigService,
  );
  return { service, repo, affiliations, email, members, analytics };
}

const settled = () => new Promise((resolve) => setImmediate(resolve));
const refusedWith = (code: string) => ({ body: { code } });

describe('CouncilSchoolService', () => {
  describe('adding an address', () => {
    it('stores it lower case, emails it, and answers the list', async () => {
      const { service, repo, email } = setup();
      const settings = await service.add(COUNCIL, OFFICER, {
        email: ' Dean@Northfield.edu ',
        pieces: ['names', 'numbers', 'phones'],
      });
      await settled();
      expect(repo.create).toHaveBeenCalledWith({
        council_id: COUNCIL,
        email: 'dean@northfield.edu',
        pieces: ['numbers', 'names', 'phones'],
        created_by: OFFICER,
      });
      expect(repo.claimMail).toHaveBeenCalledWith(1, 'share-1');
      expect(email.sendCouncilSchoolShareEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'dean@northfield.edu',
          pageUrl: expect.stringMatching(/\/school$/) as string,
        }),
      );
      expect(repo.markMailed).toHaveBeenCalledWith('share-1');
      expect(settings.domains).toEqual(['northfield.edu']);
    });

    it.each([
      'dean@gmail.com',
      'dean@notnorthfield.edu',
      '"dean@x"@northfield.edu',
      'northfield.edu',
      'dean@d.northfield.edu',
    ])('refuses %s, which is not at the school', async (email) => {
      const { service, repo } = setup();
      await expect(
        service.add(COUNCIL, OFFICER, { email, pieces: ['numbers'] }),
      ).rejects.toMatchObject(refusedWith(COUNCIL_SCHOOL_REFUSAL.wrongAddress));
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('refuses a second page for one address', async () => {
      const { service, repo } = setup();
      repo.create.mockResolvedValue(null);
      await expect(
        service.add(COUNCIL, OFFICER, {
          email: 'dean@northfield.edu',
          pieces: ['numbers'],
        }),
      ).rejects.toMatchObject(refusedWith(COUNCIL_SCHOOL_REFUSAL.exists));
    });

    it('shares no candidates of a council that does not recruit', async () => {
      const { service, repo } = setup({ model: 'none' });
      const add = (pieces: SchoolPiece[]) =>
        service.add(COUNCIL, OFFICER, { email: 'dean@northfield.edu', pieces });
      await add(['names', 'officers']);
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ pieces: ['officers'] }),
      );
      await expect(add(['names'])).rejects.toMatchObject(
        refusedWith(COUNCIL_SCHOOL_REFUSAL.nothing),
      );
    });

    it('leaves an email that failed owed', async () => {
      const { service, repo, email } = setup();
      email.sendCouncilSchoolShareEmail.mockResolvedValue(false);
      await expect(service.sendDue()).resolves.toEqual({ sent: 0, failed: 1 });
      expect(repo.markMailed).not.toHaveBeenCalled();
    });
  });

  it('answers not found for a share the council does not have', async () => {
    const { service, repo } = setup();
    repo.setPieces.mockResolvedValue(false);
    repo.delete.mockResolvedValue(false);
    const refusal = refusedWith(COUNCIL_SCHOOL_REFUSAL.notFound);
    await expect(
      service.change(COUNCIL, 'other', ['numbers']),
    ).rejects.toMatchObject(refusal);
    await expect(service.stop(COUNCIL, 'other')).rejects.toMatchObject(refusal);
  });

  describe("the school's page", () => {
    it('is nothing without a verified address or a share', async () => {
      const { service, repo } = setup();
      await expect(service.pagesFor(DEAN, null)).resolves.toEqual([]);
      expect(repo.findByEmail).not.toHaveBeenCalled();
      await expect(
        service.pagesFor(DEAN, 'Dean@Northfield.edu'),
      ).resolves.toEqual([]);
      expect(repo.findByEmail).toHaveBeenCalledWith('dean@northfield.edu');
      expect(repo.markOpened).not.toHaveBeenCalled();
    });

    it('holds counts and nobody when only numbers are ticked', async () => {
      const { service, repo, members, affiliations } = setup({
        shares: [share()],
      });
      const [page] = await service.pagesFor(DEAN, 'dean@northfield.edu');
      expect(page).toMatchObject({
        term: 'Spring 2027',
        shared_by: 'Jordan Reyes',
        numbers: { signed_up: 2, joined: 1 },
        chapters: null,
        candidates: null,
        officers: null,
      });
      expect(repo.readList).toHaveBeenCalledWith(COUNCIL, DEAN, []);
      expect(affiliations.findListings).not.toHaveBeenCalled();
      expect(members.findRosterByChapter).not.toHaveBeenCalled();
      expect(repo.markOpened).toHaveBeenCalledWith(['share-1'], DEAN);
    });

    it('logs just what it shows, and reads phones only when ticked', async () => {
      const { service, repo } = setup({
        shares: [share({ pieces: ['names', 'phones', 'joined'] })],
        phone: '+15185550100',
      });
      const [page] = await service.pagesFor(DEAN, 'dean@northfield.edu');
      expect(repo.readList).toHaveBeenCalledWith(COUNCIL, DEAN, [
        'name',
        'class_year',
        'signed_up',
        'phone',
        'joined',
      ]);
      expect(page.numbers).toBeNull();
      expect(page.candidates?.[0]).toMatchObject({
        phone: '+15185550100',
        joined: [{ name: 'Lambda Mu' }],
        school_email: null,
        forms: null,
        picked: null,
      });
    });

    it('lists the officers who hold a title, and accepted chapters', async () => {
      const { service, repo } = setup({
        shares: [share({ pieces: ['chapters', 'officers'] })],
      });
      const [page] = await service.pagesFor(DEAN, 'dean@northfield.edu');
      expect(page.officers).toEqual([
        { name: 'Jordan Reyes', title: 'President' },
      ]);
      expect(page.chapters).toEqual([
        {
          id: 'lambda',
          name: 'Lambda Mu',
          mark_text: null,
          interested: null,
          joined: null,
        },
      ]);
      expect(repo.readList).not.toHaveBeenCalled();
    });
  });

  it('previews everything without reading a phone number', async () => {
    const { service, repo } = setup();
    const page = await service.preview(COUNCIL, OFFICER);
    const [, , fields] = repo.readList.mock.calls[0] as [
      string,
      string,
      string[],
    ];
    expect(fields).not.toContain('phone');
    expect(page.candidates?.[0]).toMatchObject({
      phone: null,
      has_phone: true,
      forms: [
        { chapter: null, filled_at: '2027-01-12T15:00:00Z' },
        { chapter: { name: 'Lambda Mu' }, filled_at: '2027-01-13T15:00:00Z' },
      ],
    });
    expect(repo.markOpened).not.toHaveBeenCalled();
    // What the officer sees with these ticks is what the school gets.
    expect(schoolPageFor(page, ['numbers']).candidates).toBeNull();
  });

  it('records each step with no address or name', async () => {
    const { service, analytics } = setup({ shares: [share()] });
    await service.add(COUNCIL, OFFICER, {
      email: 'dean@northfield.edu',
      pieces: ['names', 'emails'],
    });
    await service.change(COUNCIL, 'share-1', ['numbers']);
    await service.stop(COUNCIL, 'share-1');
    await service.pagesFor(DEAN, 'dean@northfield.edu');
    await settled();
    const calls = analytics.trackForChapter.mock.calls as [
      string,
      string,
      (
        | Parameters<typeof assertContentFreeProperties>[0]['properties']
        | undefined
      ),
    ][];
    expect(calls.map(([name]) => name)).toEqual(
      expect.arrayContaining([
        'council-school-shared',
        'council-school-share-changed',
        'council-school-share-stopped',
        'council-school-page-opened',
        'council-school-share-emailed',
      ]),
    );
    for (const [name, , properties] of calls) {
      if (properties) assertContentFreeProperties({ name, properties });
    }
  });
});
