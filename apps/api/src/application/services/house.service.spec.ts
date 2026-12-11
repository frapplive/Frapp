import { HouseService } from './house.service';
import type { MemberProfile, MemberService } from './member.service';
import type { IPledgeClassRepository } from '#domain/repositories/pledge-class.repository.interface';
import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import type { Invite } from '#domain/entities/invite.entity';
import type { PledgeClass } from '#domain/entities/pledge-class.entity';

const CHAPTER = 'ch-1';
const NOW = new Date('2026-12-11T12:00:00.000Z');
const LATER = '2026-12-18T12:00:00.000Z';
const EARLIER = '2026-12-01T12:00:00.000Z';

function profile(
  id: string,
  extra: Partial<MemberProfile> = {},
): MemberProfile {
  return {
    id,
    user_id: `user-${id}`,
    chapter_id: CHAPTER,
    display_name: `Member ${id}`,
    first_name: null,
    last_name: null,
    avatar_url: `https://signed.example/${id}`,
    pledge_class_id: 'class-a',
    order_number: null,
    fraternal_position: null,
    is_alumni: false,
    email: `${id}@state.edu`,
    created_at: '2026-09-01T00:00:00.000Z',
    ...extra,
  } as MemberProfile;
}

function invite(id: string, extra: Partial<Invite> = {}): Invite {
  return {
    id,
    token: `token-${id}`,
    chapter_id: CHAPTER,
    role: 'member',
    role_id: null,
    expires_at: LATER,
    created_by: 'user-a',
    used_at: null,
    created_at: EARLIER,
    email: `${id}@state.edu`,
    revoked_at: null,
    email_failed_at: null,
    reusable: false,
    ...extra,
  };
}

function pledgeClass(id: string, position: number): PledgeClass {
  return {
    id,
    chapter_id: CHAPTER,
    name: `Name ${id}`,
    position,
    created_at: EARLIER,
    updated_at: EARLIER,
  };
}

describe('HouseService', () => {
  let members: jest.Mocked<Pick<MemberService, 'findByChapter'>>;
  let classes: jest.Mocked<Pick<IPledgeClassRepository, 'findByChapter'>>;
  let invites: jest.Mocked<Pick<IInviteRepository, 'findByChapter'>>;
  let service: HouseService;

  beforeEach(() => {
    members = { findByChapter: jest.fn().mockResolvedValue([]) };
    classes = { findByChapter: jest.fn().mockResolvedValue([]) };
    invites = { findByChapter: jest.fn().mockResolvedValue([]) };
    service = new HouseService(
      members as unknown as MemberService,
      classes as unknown as IPledgeClassRepository,
      invites as unknown as IInviteRepository,
    );
  });

  it('reads each table once, for the guard-resolved chapter', async () => {
    await service.read(CHAPTER, 'user-a', NOW);
    expect(members.findByChapter).toHaveBeenCalledTimes(1);
    expect(members.findByChapter).toHaveBeenCalledWith(CHAPTER);
    expect(classes.findByChapter).toHaveBeenCalledWith(CHAPTER);
    expect(invites.findByChapter).toHaveBeenCalledWith(CHAPTER);
  });

  it('serves the classes in the order the repository keeps them, oldest first', async () => {
    classes.findByChapter.mockResolvedValue([
      pledgeClass('old', 0),
      pledgeClass('new', 1),
    ]);
    const house = await service.read(CHAPTER, 'user-a', NOW);
    expect(house.classes).toEqual([
      { id: 'old', name: 'Name old' },
      { id: 'new', name: 'Name new' },
    ]);
  });

  it('leaves alumni out, and serves only what a room shows', async () => {
    members.findByChapter.mockResolvedValue([
      profile('a'),
      profile('b', { is_alumni: true }),
    ]);
    const house = await service.read(CHAPTER, 'user-a', NOW);
    expect(house.members).toEqual([
      {
        id: 'a',
        user_id: 'user-a',
        display_name: 'Member a',
        avatar_url: 'https://signed.example/a',
        pledge_class_id: 'class-a',
        joined_at: '2026-09-01T00:00:00.000Z',
      },
    ]);
    expect(JSON.stringify(house)).not.toContain('@state.edu');
  });

  it("orders a class's members as the Directory does: placed first, then by last name", async () => {
    members.findByChapter.mockResolvedValue([
      profile('z', { last_name: 'Zane' }),
      profile('p2', { fraternal_position: 2, last_name: 'Adams' }),
      profile('a', { last_name: 'Abbot' }),
      profile('p1', { fraternal_position: 1, last_name: 'Young' }),
    ]);
    const house = await service.read(CHAPTER, 'user-z', NOW);
    expect(house.members.map((member) => member.id)).toEqual([
      'p1',
      'p2',
      'a',
      'z',
    ]);
  });

  it("names the caller's own membership, and none for an alumnus", async () => {
    members.findByChapter.mockResolvedValue([
      profile('a'),
      profile('b', { is_alumni: true }),
    ]);
    expect((await service.read(CHAPTER, 'user-a', NOW)).viewer_member_id).toBe(
      'a',
    );
    expect(
      (await service.read(CHAPTER, 'user-b', NOW)).viewer_member_id,
    ).toBeNull();
  });

  it('counts only personal invites still waiting: not used, revoked, expired or a chapter link', async () => {
    invites.findByChapter.mockResolvedValue([
      invite('waiting'),
      invite('also-waiting', { email: null }),
      invite('used', { used_at: EARLIER }),
      invite('revoked', { revoked_at: EARLIER, used_at: EARLIER }),
      invite('expired', { expires_at: EARLIER }),
      invite('link', { reusable: true }),
      invite('elsewhere', { chapter_id: 'ch-2' }),
    ]);
    const house = await service.read(CHAPTER, 'user-a', NOW);
    expect(house.invited_pending).toBe(2);
  });
});
