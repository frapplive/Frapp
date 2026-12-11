import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  faceInitials,
  nameParts,
  officeTitle,
  tierPositionsOf,
} from '@repo/validation';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { HouseService, type House, type HouseClass } from './house.service';
import { InviteService, type InviteDetails } from './invite.service';
import { ProfilePhotoUrlService } from './profile-photo-url.service';

/**
 * Who saved the visitor a seat (#6560), as the card says it before anyone
 * signs in: a first name and a last initial, never the full name, and their
 * office. The face only on a live link.
 */
export interface InviteSharer {
  first_name: string | null;
  /** The last name's first letter, "H", or null for a one-word name. */
  last_initial: string | null;
  /** Their highest office ("Treasurer"), or null when they hold none. */
  role_title: string | null;
  /** A short-lived signed address for their photo, or null: initials, or a dead link. */
  avatar_url: string | null;
}

/**
 * One lit room on the invite card's house (#6560): who lives there as
 * initials and a face only. No names until the visitor signs in.
 */
export interface InviteHouseRoom {
  /** The membership's id, so a signed-in member finds their own room. */
  id: string;
  /** "EB": the letters the face shows without a photo (`faceInitials`). */
  initials: string;
  /** A short-lived signed address for their photo, or null for initials. */
  avatar_url: string | null;
  pledge_class_id: string | null;
  joined_at: string;
}

/**
 * The house on a live invite's card (#6560): `GET /v1/house`'s shape with
 * every name taken off. Members come in the Directory's fraternal order, since
 * the client has no last names to sort by.
 */
export interface InviteHouse {
  classes: HouseClass[];
  members: InviteHouseRoom[];
  invited_pending: number;
}

/** `POST /v1/invites/details`: the card's facts, its sharer and its house. */
export interface InviteCard extends InviteDetails {
  sharer: InviteSharer | null;
  house: InviteHouse | null;
}

const byText = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base' });

/**
 * The Directory's fraternal order (`fraternalOrderComparator` in
 * `@repo/hooks`, `spec/behavior/members.md` § Pledge class and order number):
 * oldest class first, members with no class last; inside a class the stored
 * place, then A to Z by last name. Server-side here because the card sends no
 * last names for the client to sort by.
 */
export function inFraternalOrder(
  members: House['members'],
  classes: readonly HouseClass[],
): House['members'] {
  const classRank = new Map(classes.map((klass, index) => [klass.id, index]));
  const rankOf = (member: House['members'][number]) =>
    (member.pledge_class_id
      ? classRank.get(member.pledge_class_id)
      : undefined) ?? Number.POSITIVE_INFINITY;
  const lastKey = (member: House['members'][number]) => {
    const parts = nameParts(member);
    return parts.last || parts.first || member.display_name;
  };
  return [...members].sort((a, b) => {
    const byClass = rankOf(a) - rankOf(b);
    if (byClass !== 0) return byClass;
    const placeA = a.fraternal_position ?? Number.POSITIVE_INFINITY;
    const placeB = b.fraternal_position ?? Number.POSITIVE_INFINITY;
    if (placeA !== placeB) return placeA < placeB ? -1 : 1;
    return (
      byText(lastKey(a), lastKey(b)) || byText(a.display_name, b.display_name)
    );
  });
}

/**
 * The invite card a link opens on (#6560, Cutover 4.2): `InviteService`'s
 * facts, plus who saved the visitor a seat and, for a live link only, the
 * house with its members' faces (Paul's pick: faces before sign-in). A dead
 * link gets no house at all: no counts and no faces. Full names never leave
 * here: the sharer is a first name and an initial, and a room is initials and
 * a face. Faces are the short-lived signed photo addresses the house read
 * already uses (`ProfilePhotoUrlService`).
 *
 * Both extras are cosmetic: a failed read draws the card without them rather
 * than failing it.
 */
@Injectable()
export class InviteCardService {
  private readonly logger = new Logger(InviteCardService.name);

  constructor(
    private readonly inviteService: InviteService,
    private readonly houseService: HouseService,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(ROLE_TIER_REPOSITORY)
    private readonly tierRepo: IRoleTierRepository,
    private readonly photoUrls: ProfilePhotoUrlService,
  ) {}

  async read(token: string, now = new Date()): Promise<InviteCard> {
    const { details, live, sharerUserId } = await this.inviteService.cardFacts(
      token,
      now,
    );
    const chapterId = details.chapter_id;
    const [house, sharer] = await Promise.all([
      live
        ? this.house(chapterId, now).catch((error: unknown) =>
            this.cosmetic('house', chapterId, error),
          )
        : null,
      sharerUserId
        ? this.sharer(chapterId, sharerUserId, live).catch((error: unknown) =>
            this.cosmetic('sharer', chapterId, error),
          )
        : null,
    ]);
    return { ...details, sharer, house };
  }

  private cosmetic(what: string, chapterId: string, error: unknown): null {
    logThrowable(
      this.logger,
      'warn',
      `Invite card drawn without its ${what} (chapter ${chapterId})`,
      error,
    );
    return null;
  }

  private async house(chapterId: string, now: Date): Promise<InviteHouse> {
    const house = await this.houseService.read(chapterId, null, now);
    return {
      classes: house.classes,
      members: inFraternalOrder(house.members, house.classes).map((member) => {
        const { first, last } = nameParts(member);
        return {
          id: member.id,
          initials: faceInitials(
            `${first} ${last}`.trim() || member.display_name,
          ),
          avatar_url: member.avatar_url,
          pledge_class_id: member.pledge_class_id,
          joined_at: member.joined_at,
        };
      }),
      invited_pending: house.invited_pending,
    };
  }

  private async sharer(
    chapterId: string,
    userId: string,
    live: boolean,
  ): Promise<InviteSharer | null> {
    const [user, member, roles, tiers] = await Promise.all([
      this.userRepo.findById(userId),
      this.memberRepo.findByUserAndChapter(userId, chapterId),
      this.roleRepo.findByChapter(chapterId),
      // Without the tiers only the President's role reads as an office.
      this.tierRepo.findByChapter(chapterId).catch(() => []),
    ]);
    if (!user || !member) return null;
    const { first, last } = nameParts(user);
    const face = live
      ? (await this.photoUrls.signRow(user, user.id)).avatar_url
      : null;
    return {
      first_name: first || null,
      last_initial: last ? (Array.from(last)[0] ?? '').toUpperCase() : null,
      role_title: officeTitle(
        roles,
        member.role_ids ?? [],
        tierPositionsOf(tiers),
      ),
      avatar_url: face,
    };
  }
}
