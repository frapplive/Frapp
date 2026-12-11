import { Inject, Injectable } from '@nestjs/common';
import { PLEDGE_CLASS_REPOSITORY } from '#domain/repositories/pledge-class.repository.interface';
import type { IPledgeClassRepository } from '#domain/repositories/pledge-class.repository.interface';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import { MemberService, type MemberProfile } from './member.service';
import { inviteStatus } from './invite.service';

export type HouseClass = { id: string; name: string };

export type HouseMember = {
  id: string;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  pledge_class_id: string | null;
  joined_at: string;
};

export type House = {
  classes: HouseClass[];
  members: HouseMember[];
  invited_pending: number;
  viewer_member_id: string | null;
};

/**
 * Members of one class in the Directory's order: placed members by their
 * place (#6529), then the rest, both by last name. A house's floors read the
 * way the chapter's roll does.
 */
function byFraternalOrder(a: MemberProfile, b: MemberProfile): number {
  const placeA = a.fraternal_position ?? null;
  const placeB = b.fraternal_position ?? null;
  if (placeA !== null && placeB !== null && placeA !== placeB)
    return placeA - placeB;
  if (placeA !== null && placeB === null) return -1;
  if (placeA === null && placeB !== null) return 1;
  const lastA = (a.last_name ?? a.display_name).toLocaleLowerCase();
  const lastB = (b.last_name ?? b.display_name).toLocaleLowerCase();
  return lastA.localeCompare(lastB) || a.id.localeCompare(b.id);
}

/**
 * The house of rooms' one read (Cutover 4.1, #6559): the chapter's classes in
 * order, its active members with their face and floor, and how many personal
 * invites are still waiting. One read per table: the members (with their
 * users and the Alumni role, through `MemberService`), the classes and the
 * invites, side by side.
 *
 * Alumni are left out here, not by the client: they move out of the house
 * (2026-11-30, 7:06 PM), and the Directory keeps them. The invites are a
 * count only, so a member without invite rights never learns who was asked.
 */
@Injectable()
export class HouseService {
  constructor(
    private readonly memberService: MemberService,
    @Inject(PLEDGE_CLASS_REPOSITORY)
    private readonly pledgeClassRepo: IPledgeClassRepository,
    @Inject(INVITE_REPOSITORY)
    private readonly inviteRepo: IInviteRepository,
  ) {}

  async read(
    chapterId: string,
    userId: string,
    now = new Date(),
  ): Promise<House> {
    const [profiles, classes, invites] = await Promise.all([
      this.memberService.findByChapter(chapterId),
      this.pledgeClassRepo.findByChapter(chapterId),
      this.inviteRepo.findByChapter(chapterId),
    ]);
    const active = profiles
      .filter((profile) => !profile.is_alumni)
      .sort(byFraternalOrder);
    const viewer = active.find((profile) => profile.user_id === userId) ?? null;
    return {
      classes: classes.map((klass) => ({ id: klass.id, name: klass.name })),
      members: active.map((profile) => ({
        id: profile.id,
        user_id: profile.user_id,
        display_name: profile.display_name,
        avatar_url: profile.avatar_url,
        pledge_class_id: profile.pledge_class_id,
        joined_at: profile.created_at,
      })),
      invited_pending: invites.filter(
        (invite) =>
          invite.chapter_id === chapterId &&
          !invite.reusable &&
          inviteStatus(invite, now) === 'pending',
      ).length,
      viewer_member_id: viewer?.id ?? null,
    };
  }
}
