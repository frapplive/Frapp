import { InviteCardService, inFraternalOrder } from './invite-card.service';
import type { House, HouseService } from './house.service';
import type { InviteDetails, InviteService } from './invite.service';
import type { ProfilePhotoUrlService } from './profile-photo-url.service';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import {
  memberFixture,
  roleFixture,
  userFixture,
} from '#test/helpers/entity-fixtures';
import { NotFoundError } from '#domain/errors/domain-error';

const CHAPTER = 'ch-1';
const NOW = new Date('2026-12-11T12:00:00.000Z');
const SIGNED = 'https://storage.example/signed/avatars/user-7.jpg?token=short';

/** The card's facts as `InviteService.cardFacts` answers them. */
function details(overrides: Partial<InviteDetails> = {}): InviteDetails {
  return {
    chapter_name: 'Northfield',
    university: 'State University',
    mark_text: 'N',
    accent_color: '#3355ff',
    invited_by: null,
    role: null,
    extra_roles: [],
    expires_at: '2026-12-18T12:00:00.000Z',
    state: 'live',
    chapter_id: CHAPTER,
    member_count: 3,
    sent_at: '2026-12-10T12:00:00.000Z',
    ...overrides,
  };
}

function resident(
  id: string,
  extra: Partial<House['members'][number]> = {},
): House['members'][number] {
  return {
    id,
    user_id: `user-${id}`,
    display_name: `Member ${id}`,
    first_name: null,
    last_name: null,
    avatar_url: null,
    pledge_class_id: null,
    fraternal_position: null,
    joined_at: '2026-09-01T00:00:00.000Z',
    ...extra,
  };
}

/**
 * Invite card before sign-in (#6560): faces only for a live link, and no
 * full names in the sharer or the house. `invited_by` (the officer who made
 * the invite) is still sent whole, because shipped builds read it.
 */
describe('InviteCardService', () => {
  let cardFacts: jest.Mock;
  let houseRead: jest.Mock;
  let users: jest.Mocked<Pick<IUserRepository, 'findById'>>;
  let members: jest.Mocked<Pick<IMemberRepository, 'findByUserAndChapter'>>;
  let roles: jest.Mocked<Pick<IRoleRepository, 'findByChapter'>>;
  let tiers: jest.Mocked<Pick<IRoleTierRepository, 'findByChapter'>>;
  let signRow: jest.Mock;
  let service: InviteCardService;

  const treasurer = roleFixture({
    id: 'role-treasurer',
    chapter_id: CHAPTER,
    name: 'Treasurer',
    tier_id: 'tier-exec',
  });
  const house: House = {
    classes: [
      { id: 'class-old', name: 'Spring 2026' },
      { id: 'class-new', name: 'Fall 2026' },
    ],
    members: [
      resident('b', {
        first_name: 'Elias',
        last_name: 'Brandt',
        display_name: 'Elias Brandt',
        pledge_class_id: 'class-new',
        avatar_url: 'https://storage.example/signed/b?token=short',
      }),
      resident('a', {
        first_name: 'Maya',
        last_name: 'Kim',
        display_name: 'Maya Kim',
        pledge_class_id: 'class-old',
      }),
    ],
    invited_pending: 2,
    viewer_member_id: null,
  };

  beforeEach(() => {
    cardFacts = jest.fn().mockResolvedValue({
      details: details(),
      live: true,
      sharerUserId: 'user-7',
    });
    houseRead = jest.fn().mockResolvedValue(house);
    users = {
      findById: jest.fn().mockResolvedValue(
        userFixture({
          id: 'user-7',
          display_name: 'Marcus Hale',
          first_name: 'Marcus',
          last_name: 'Hale',
          avatar_url: 'avatars/user-7.jpg',
        }),
      ),
    };
    members = {
      findByUserAndChapter: jest
        .fn()
        .mockResolvedValue(
          memberFixture({ user_id: 'user-7', role_ids: [treasurer.id] }),
        ),
    };
    roles = { findByChapter: jest.fn().mockResolvedValue([treasurer]) };
    tiers = {
      findByChapter: jest
        .fn()
        .mockResolvedValue([
          { id: 'tier-exec', chapter_id: CHAPTER, name: 'Exec', position: 1 },
        ]),
    };
    signRow = jest.fn(async (row: { avatar_url: string | null }) => ({
      ...row,
      avatar_url: row.avatar_url ? SIGNED : null,
    }));
    service = new InviteCardService(
      { cardFacts } as unknown as InviteService,
      { read: houseRead } as unknown as HouseService,
      users as unknown as IUserRepository,
      members as unknown as IMemberRepository,
      roles as unknown as IRoleRepository,
      tiers as unknown as IRoleTierRepository,
      { signRow } as unknown as ProfilePhotoUrlService,
    );
  });

  it('draws a live link with its house: faces and initials, no names', async () => {
    const card = await service.read('tok', NOW);

    expect(houseRead).toHaveBeenCalledWith(CHAPTER, null, NOW);
    expect(card.house).toEqual({
      classes: house.classes,
      // Oldest class first, as the Directory orders a floor.
      members: [
        {
          id: 'a',
          initials: 'MK',
          avatar_url: null,
          pledge_class_id: 'class-old',
          joined_at: '2026-09-01T00:00:00.000Z',
        },
        {
          id: 'b',
          initials: 'EB',
          avatar_url: 'https://storage.example/signed/b?token=short',
          pledge_class_id: 'class-new',
          joined_at: '2026-09-01T00:00:00.000Z',
        },
      ],
      invited_pending: 2,
    });
    const json = JSON.stringify(card);
    for (const name of ['Maya', 'Kim', 'Elias', 'Brandt', 'Hale']) {
      expect(json).not.toContain(name);
    }
    expect(json).not.toContain('user-a');
  });

  it("sends the facts' invited_by as it is, and only the sharer is shortened", async () => {
    cardFacts.mockResolvedValue({
      details: details({ invited_by: 'Dana Whitfield' }),
      live: true,
      sharerUserId: 'user-7',
    });

    const card = await service.read('tok', NOW);

    // The officer who made the invite, whole: shipped builds read it.
    expect(card.invited_by).toBe('Dana Whitfield');
    expect(card.sharer).toMatchObject({
      first_name: 'Marcus',
      last_initial: 'H',
    });
    expect(JSON.stringify(card)).not.toContain('Hale');
  });

  it('names the sharer by first name and last initial, with their office and signed face', async () => {
    const card = await service.read('tok', NOW);

    expect(card.sharer).toEqual({
      first_name: 'Marcus',
      last_initial: 'H',
      role_title: 'Treasurer',
      avatar_url: SIGNED,
    });
    expect(signRow).toHaveBeenCalledWith(
      expect.objectContaining({ avatar_url: 'avatars/user-7.jpg' }),
      'user-7',
    );
  });

  it('draws a dead link with no house, no counts and no faces', async () => {
    cardFacts.mockResolvedValue({
      details: details({ state: 'expired', member_count: 0 }),
      live: false,
      sharerUserId: 'user-7',
    });

    const card = await service.read('tok', NOW);

    expect(card.house).toBeNull();
    expect(card.member_count).toBe(0);
    expect(houseRead).not.toHaveBeenCalled();
    // Still named, so the visitor knows whom to text, but no face.
    expect(card.sharer).toMatchObject({
      first_name: 'Marcus',
      avatar_url: null,
    });
    expect(signRow).not.toHaveBeenCalled();
  });

  it('has no sharer for a link nobody shared', async () => {
    cardFacts.mockResolvedValue({
      details: details(),
      live: true,
      sharerUserId: null,
    });

    const card = await service.read('tok', NOW);

    expect(card.sharer).toBeNull();
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('has no sharer once they have left the chapter', async () => {
    members.findByUserAndChapter.mockResolvedValue(null);

    expect((await service.read('tok', NOW)).sharer).toBeNull();
  });

  it('draws the card without the house when the house read fails', async () => {
    houseRead.mockRejectedValue(new Error('down'));

    const card = await service.read('tok', NOW);

    expect(card.house).toBeNull();
    expect(card.state).toBe('live');
  });

  it("passes the facts' 404 through", async () => {
    cardFacts.mockRejectedValue(new NotFoundError('Invite not found'));

    await expect(service.read('nope', NOW)).rejects.toThrow(NotFoundError);
  });
});

describe('inFraternalOrder', () => {
  it('orders by class, then place, then last name; no class last', () => {
    const classes = [{ id: 'c1' }, { id: 'c2' }].map((c) => ({
      ...c,
      name: c.id,
    }));
    const ordered = inFraternalOrder(
      [
        resident('none', { last_name: 'Adams', first_name: 'Al' }),
        resident('c2-z', { pledge_class_id: 'c2', last_name: 'Zane' }),
        resident('c1-b', { pledge_class_id: 'c1', last_name: 'Baker' }),
        resident('c1-placed', {
          pledge_class_id: 'c1',
          last_name: 'Young',
          fraternal_position: 1,
        }),
        resident('c1-a', { pledge_class_id: 'c1', last_name: 'Abbot' }),
      ],
      classes,
    );
    expect(ordered.map((member) => member.id)).toEqual([
      'c1-placed',
      'c1-a',
      'c1-b',
      'c2-z',
      'none',
    ]);
  });

  it('orders two classless members by last name, not by a stored place', async () => {
    // Both rank past every class; their places count for nothing there.
    const ordered = inFraternalOrder(
      [
        resident('zed', { last_name: 'Zimmer', fraternal_position: 1 }),
        resident('al', { last_name: 'Adams', fraternal_position: 2 }),
      ],
      [{ id: 'c1', name: 'c1' }],
    );
    expect(ordered.map((member) => member.id)).toEqual(['al', 'zed']);
  });
});
