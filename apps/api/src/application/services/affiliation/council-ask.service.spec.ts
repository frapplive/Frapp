import { SystemPermissions } from '#domain/constants/permissions';
import type { CouncilChapter } from '#domain/entities/council-chapter.entity';
import type {
  IAffiliationRepository,
  TenantListing,
} from '#domain/repositories/affiliation.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { RbacService } from '../rbac.service';
import { CouncilAskService } from './council-ask.service';

const ME = 'me';
const link = (over: Partial<CouncilChapter> = {}): CouncilChapter => ({
  id: 'link',
  council_id: 'ifc',
  chapter_id: 'chapter',
  status: 'proposed',
  proposed_by_side: 'council',
  proposed_by: 'jordan',
  decided_by: null,
  decided_at: null,
  created_at: '2026-12-20T18:00:00Z',
  sent_at: '2026-12-23T18:00:00Z',
  ...over,
});
const listing = (over: Partial<TenantListing>): TenantListing => ({
  id: 'chapter',
  name: 'Beta Theta Omega',
  kind: 'chapter',
  org_archetype: 'ifc',
  university: 'Northfield',
  council_type: null,
  council_school_id: null,
  council_verified_at: null,
  recruitment_model: null,
  branding: null,
  ...over,
});
const council = (over: Partial<TenantListing> = {}) =>
  listing({
    id: 'ifc',
    name: 'Interfraternity Council',
    kind: 'council',
    council_type: 'ifc',
    council_school_id: 'school',
    council_verified_at: '2026-12-01T00:00:00Z',
    recruitment_model: 'open_bidding',
    ...over,
  });

function setup(
  links: CouncilChapter[],
  permissions: string[],
  listings: TenantListing[] = [council(), listing({})],
) {
  const findListings = jest.fn().mockResolvedValue(listings);
  const getEffectivePermissions = jest.fn().mockResolvedValue(permissions);
  const getChapterMemberAccess = jest.fn((tenantId: string) =>
    Promise.resolve(
      tenantId === 'ifc'
        ? [{ user_id: 'jordan', top_role: null }]
        : [
            {
              user_id: 'morgan',
              top_role: { id: 'r', name: 'Pres', title: 'President' },
            },
          ],
    ),
  );
  const findLiveEmailsAtSchool = jest
    .fn()
    .mockResolvedValue(new Map([['morgan', 'morgan@northfield.edu']]));
  const service = new CouncilAskService(
    {
      findAsksOf: jest.fn().mockResolvedValue(links),
      findListings,
    } as unknown as IAffiliationRepository,
    {
      findDisplayIdentitiesByIds: jest.fn((ids: string[]) =>
        Promise.resolve(
          [
            { id: 'jordan', display_name: 'Jordan Reyes', avatar_url: null },
            { id: 'morgan', display_name: 'Morgan Ellis', avatar_url: null },
          ].filter((person) => ids.includes(person.id)),
        ),
      ),
    } as unknown as IUserRepository,
    { findLiveEmailsAtSchool } as unknown as ISchoolRepository,
    {
      getEffectivePermissions,
      getChapterMemberAccess,
    } as unknown as RbacService,
  );
  return {
    service,
    findListings,
    getEffectivePermissions,
    getChapterMemberAccess,
    findLiveEmailsAtSchool,
  };
}

const CHAPTER_KEY = [SystemPermissions.CHAPTER_CONFIG_MANAGE];
const COUNCIL_KEY = [SystemPermissions.COUNCIL_CHAPTERS_MANAGE];

describe('CouncilAskService', () => {
  it("gives a chapter's officer the invite, with who sent it by name", async () => {
    const { service } = setup([link()], CHAPTER_KEY);
    expect(await service.waitingOn('chapter', ME)).toEqual({
      invites: [
        {
          link_id: 'link',
          council_name: 'Interfraternity Council',
          recruits: true,
          asked_by: { name: 'Jordan Reyes', title: null, school_email: null },
          created_at: '2026-12-23T18:00:00Z',
        },
      ],
      requests: [],
    });
  });

  it("gives a council's officer the request, with the asker's title and school email", async () => {
    const { service } = setup(
      [link({ proposed_by_side: 'chapter', proposed_by: 'morgan' })],
      COUNCIL_KEY,
    );
    expect(await service.waitingOn('ifc', ME)).toEqual({
      invites: [],
      requests: [
        {
          link_id: 'link',
          chapter_name: 'Beta Theta Omega',
          mark_text: null,
          color: expect.stringMatching(/^#[0-9A-F]{6}$/i),
          asked_by: {
            name: 'Morgan Ellis',
            title: 'President',
            school_email: 'morgan@northfield.edu',
          },
          created_at: '2026-12-23T18:00:00Z',
        },
      ],
    });
  });

  it.each([
    ['an invite', link(), COUNCIL_KEY],
    ['a request', link({ proposed_by_side: 'chapter' }), CHAPTER_KEY],
    ['either', link(), []],
  ])(
    "shows %s to nobody without its own side's key",
    async (_, row, permissions) => {
      const { service, findListings } = setup([row], permissions);
      expect(await service.waitingOn('chapter', ME)).toEqual({
        invites: [],
        requests: [],
      });
      expect(findListings).not.toHaveBeenCalled();
    },
  );

  it('reads nothing more when nothing waits', async () => {
    const { service, getEffectivePermissions } = setup([], CHAPTER_KEY);
    await service.waitingOn('chapter', ME);
    expect(getEffectivePermissions).not.toHaveBeenCalled();
  });

  it('holds the invite of a council pending approval', async () => {
    const { service } = setup([link()], CHAPTER_KEY, [
      council({ council_verified_at: null }),
      listing({}),
    ]);
    expect((await service.waitingOn('chapter', ME)).invites).toEqual([]);
  });

  it.each([
    [
      'the council runs no recruitment',
      council({ recruitment_model: 'none' }),
      listing({}),
    ],
    [
      'the chapter has no interest form',
      council(),
      listing({ org_archetype: 'nphc' }),
    ],
  ])('says the council sees no sign-ups when %s', async (_, ifc, chapter) => {
    const { service } = setup([link()], CHAPTER_KEY, [ifc, chapter]);
    expect((await service.waitingOn('chapter', ME)).invites[0].recruits).toBe(
      false,
    );
  });

  it('reads each school and each asking chapter once, however many ask', async () => {
    const ask = (id: string, chapter_id: string) =>
      link({
        id,
        chapter_id,
        proposed_by_side: 'chapter',
        proposed_by: 'morgan',
      });
    const { service, getChapterMemberAccess, findLiveEmailsAtSchool } = setup(
      [ask('1', 'chapter'), ask('2', 'chapter'), ask('3', 'other')],
      COUNCIL_KEY,
      [council(), listing({}), listing({ id: 'other', name: 'Other' })],
    );
    const { requests } = await service.waitingOn('ifc', ME);
    expect(requests).toHaveLength(3);
    expect(getChapterMemberAccess).toHaveBeenCalledTimes(2);
    expect(findLiveEmailsAtSchool).toHaveBeenCalledTimes(1);
    expect(findLiveEmailsAtSchool).toHaveBeenCalledWith('school', ['morgan']);
  });

  it.each([
    ['deleted their account', null],
    ['left the council', 'morgan'],
  ])('still shows an ask whose asker %s, unnamed', async (_, proposed_by) => {
    const { service } = setup([link({ proposed_by })], CHAPTER_KEY);
    expect((await service.waitingOn('chapter', ME)).invites[0].asked_by).toBe(
      null,
    );
  });
});
