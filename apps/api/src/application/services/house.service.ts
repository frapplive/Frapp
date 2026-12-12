import { Inject, Injectable } from '@nestjs/common';
import { PLEDGE_CLASS_REPOSITORY } from '#domain/repositories/pledge-class.repository.interface';
import type { IPledgeClassRepository } from '#domain/repositories/pledge-class.repository.interface';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import { MemberService } from './member.service';
import { inviteStatus } from './invite.service';

export type HouseClass = { id: string; name: string };

export type HouseMember = {
  id: string;
  user_id: string;
  display_name: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  pledge_class_id: string | null;
  fraternal_position: number | null;
  joined_at: string;
};

export type House = {
  classes: HouseClass[];
  members: HouseMember[];
  invited_pending: number;
  viewer_member_id: string | null;
};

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

  /**
   * `userId` is the caller, whose room is by the door; null for a visitor
   * who has none yet (the invite card, `InviteCardService`).
   */
  async read(
    chapterId: string,
    userId: string | null,
    now = new Date(),
  ): Promise<House> {
    const [profiles, classes, invites] = await Promise.all([
      this.memberService.findByChapter(chapterId),
      this.pledgeClassRepo.findByChapter(chapterId),
      this.inviteRepo.findByChapter(chapterId),
    ]);
    // Unsorted: `GET /v1/house`'s client (`useHouse`) orders each floor with
    // the Directory's comparator (`fraternalOrderComparator` in
    // `@repo/validation`), and the invite card, which sends no last names,
    // sorts here with the same one (`inFraternalOrder`), so none can disagree.
    const active = profiles.filter((profile) => !profile.is_alumni);
    const viewer =
      userId === null
        ? null
        : (active.find((profile) => profile.user_id === userId) ?? null);
    return {
      classes: classes.map((klass) => ({ id: klass.id, name: klass.name })),
      members: active.map((profile) => ({
        id: profile.id,
        user_id: profile.user_id,
        display_name: profile.display_name,
        first_name: profile.first_name,
        last_name: profile.last_name,
        avatar_url: profile.avatar_url,
        pledge_class_id: profile.pledge_class_id,
        fraternal_position: profile.fraternal_position ?? null,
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
