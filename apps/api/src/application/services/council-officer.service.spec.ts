import { COUNCIL_JOBS, COUNCIL_OFFICER_ROLE_CODE } from '@repo/validation';
import type { CouncilOfficerRow } from '#domain/entities/council-officer.entity';
import type { UserContact } from '#domain/entities/user.entity';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { ICouncilOfficerRepository } from '#domain/repositories/council-officer.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { AnalyticsService } from './analytics.service';
import { CouncilOfficerService } from './council-officer.service';

const listing = (id: string, name: string, over: object = {}) => ({
  id,
  name,
  kind: 'chapter',
  branding: null,
  council_verified_at: null,
  ...over,
});

function setup({
  rows = [],
  contacts = [],
  links = [],
  listings = [],
  self = { officer: true, email_shared: true },
  schoolLinks = [],
}: {
  rows?: CouncilOfficerRow[];
  contacts?: UserContact[];
  links?: object[];
  listings?: object[];
  self?: { officer: boolean; email_shared: boolean };
  schoolLinks?: { school_id: string; status: string }[];
} = {}) {
  const officers = {
    officers: jest.fn().mockResolvedValue(rows),
    jobRoles: jest.fn().mockResolvedValue([]),
    matches: jest.fn().mockResolvedValue({
      jobs: [],
      roles: [{ id: 'rush', name: 'Rush chair', people: ['Sam Okafor'] }],
    }),
    match: jest.fn().mockResolvedValue(undefined),
    self: jest.fn().mockResolvedValue(self),
    setEmailShared: jest.fn().mockResolvedValue(undefined),
  };
  const track = jest.fn().mockResolvedValue(undefined);
  const service = new CouncilOfficerService(
    officers,
    {
      findListings: jest.fn().mockResolvedValue(listings),
      findLiveLinksForChapter: jest.fn().mockResolvedValue(links),
      findLiveSchoolLinks: jest.fn().mockResolvedValue(schoolLinks),
    } as unknown as IAffiliationRepository,
    {
      findContactsByIds: jest.fn().mockResolvedValue(contacts),
    } as unknown as IUserRepository,
    {
      findById: jest.fn((id: string) =>
        Promise.resolve({ id, name: `School ${id}` }),
      ),
    } as unknown as ISchoolRepository,
    { trackForChapter: track } as unknown as AnalyticsService,
  );
  return { service, officers, track };
}

const joined = {
  links: [{ id: 'link', council_id: 'ifc', status: 'accepted' }],
  listings: [
    listing('ifc', 'Interfraternity Council', {
      kind: 'council',
      council_verified_at: '2026-12-01T00:00:00Z',
    }),
  ],
};

describe('what a council reads', () => {
  const person = (user_id: string, email_off = false) => ({
    user_id,
    title: 'Archon',
    email_off,
  });
  const contact = (id: string, over: Partial<UserContact> = {}) => ({
    id,
    display_name: `Name ${id}`,
    email: `${id}@school.edu`,
    ...over,
  });

  it('gives the preferred email, and none that is off, hidden or missing', async () => {
    const { service } = setup({
      rows: [
        {
          chapter_id: 'a',
          job: 'President',
          state: 'own',
          people: [
            person('off', true),
            person('ok'),
            person('hidden'),
            person('missing'),
            person('gone'),
          ],
        },
      ],
      contacts: [
        contact('ok', {
          contact_email: 'ok@home.com',
          contact_emails: ['ok@home.com'],
        }),
        contact('off'),
        contact('hidden', { email: 'x1@privaterelay.appleid.com' }),
        contact('missing', { email: 'x2@users.invalid' }),
      ],
      listings: [
        listing('a', 'Alpha', { branding: { colors: { accent: '#3E7BD6' } } }),
      ],
    });

    const answer = await service.listForCouncil('ifc');

    expect(answer).toEqual([
      {
        chapter: {
          id: 'a',
          name: 'Alpha',
          mark_text: null,
          color: '#3E7BD6',
        },
        jobs: [
          {
            job: 'President',
            state: 'own',
            people: [
              ['hidden', null, 'hidden'],
              ['missing', null, 'missing'],
              ['off', null, 'off'],
              ['ok', 'ok@home.com', 'shared'],
            ].map(([id, email, email_state]) => ({
              user_id: id,
              name: `Name ${id}`,
              title: 'Archon',
              email,
              email_state,
            })),
          },
        ],
      },
    ]);
    const sent = JSON.stringify(answer);
    expect(sent).not.toContain('off@school.edu');
    expect(sent).not.toContain('privaterelay');
    expect(sent).not.toContain('users.invalid');
  });

  it('lists chapters by name and jobs in their order, whatever came back', async () => {
    const open = (chapter_id: string, job: string) => ({
      chapter_id,
      job,
      state: 'open' as const,
      people: [],
    });
    const { service } = setup({
      rows: [
        open('b', 'President'),
        open('b', 'Exec board'),
        open('a', 'President'),
      ],
      listings: [listing('b', 'Beta'), listing('a', 'Alpha')],
    });

    const answer = await service.listForCouncil('ifc');

    expect(answer.map((row) => row.chapter.name)).toEqual(['Alpha', 'Beta']);
    expect(answer[1].jobs.map((row) => row.job)).toEqual([
      'Exec board',
      'President',
    ]);
  });

  it('is empty for a council with no chapters, or not approved', async () => {
    await expect(setup().service.listForCouncil('ifc')).resolves.toEqual([]);
  });
});

describe('matching a job', () => {
  it('saves the roles once each and records no name', async () => {
    const { service, officers, track } = setup(joined);

    const view = await service.match('chapter', 'me', {
      job: 'Recruitment chair',
      role_ids: ['rush', 'rush'],
      none: false,
    });

    expect(officers.match).toHaveBeenCalledWith(
      'chapter',
      'Recruitment chair',
      { role_ids: ['rush'], none: false },
      'me',
    );
    expect(track).toHaveBeenCalledWith('council_job_matched', 'chapter', {
      job: 'Recruitment chair',
      answer: 'roles',
      roles: 1,
    });
    expect(view.councils).toEqual([
      { id: 'ifc', name: 'Interfraternity Council' },
    ]);
    expect(officers.matches).toHaveBeenLastCalledWith('chapter', COUNCIL_JOBS);
  });

  it('names the school whose other chapters read them, the active link only', async () => {
    const at = async (schoolLinks: { school_id: string; status: string }[]) =>
      (await setup({ schoolLinks }).service.matches('chapter')).school;

    await expect(
      at([
        { school_id: 'proposed', status: 'proposed' },
        { school_id: 'primary', status: 'active' },
        { school_id: 'other', status: 'active' },
      ]),
    ).resolves.toEqual({ name: 'School primary' });
    await expect(
      at([{ school_id: 'proposed', status: 'proposed' }]),
    ).resolves.toBeNull();
  });

  it('drops the roles when there is nobody for it', async () => {
    const { service, officers } = setup();
    await service.match('chapter', 'me', {
      job: 'Risk manager',
      role_ids: ['rush'],
      none: true,
    });
    expect(officers.match.mock.calls[0][2]).toEqual({
      role_ids: [],
      none: true,
    });
  });

  it("refuses a role the chapter can't pick", async () => {
    const { service, officers } = setup();
    await expect(
      service.match('chapter', 'me', {
        job: 'Risk manager',
        role_ids: ['everyone'],
        none: false,
      }),
    ).rejects.toMatchObject({
      body: { code: COUNCIL_OFFICER_ROLE_CODE },
    });
    expect(officers.match).not.toHaveBeenCalled();
  });
});

describe("an officer's own email", () => {
  it('names the councils that see it', async () => {
    const { service } = setup(joined);
    await expect(service.myEmail('chapter', 'me')).resolves.toEqual({
      councils: [{ id: 'ifc', name: 'Interfraternity Council' }],
      shared: true,
    });
  });

  it('names none for someone who does no job', async () => {
    const { service } = setup({
      ...joined,
      self: { officer: false, email_shared: true },
    });
    const view = await service.myEmail('chapter', 'me');
    expect(view.councils).toEqual([]);
  });

  it('reads nothing more for a chapter with no council', async () => {
    const { service, officers } = setup();
    await expect(service.myEmail('chapter', 'me')).resolves.toEqual({
      councils: [],
      shared: true,
    });
    expect(officers.self).not.toHaveBeenCalled();
  });

  it('saves the switch and records it', async () => {
    const { service, officers, track } = setup(joined);
    await service.shareMyEmail('chapter', 'me', false);
    expect(officers.setEmailShared).toHaveBeenCalledWith(
      'chapter',
      'me',
      false,
    );
    expect(track).toHaveBeenCalledWith(
      'council_email_shared_changed',
      'chapter',
      { shared: false },
    );
  });
});
