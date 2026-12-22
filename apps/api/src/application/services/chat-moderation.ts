import { Logger } from '@nestjs/common';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { Member } from '#domain/entities/member.entity';
import type { NotificationService } from './notification.service';
import type { RbacService } from './rbac.service';
import { chatTimeoutBlock, memberHoldsWildcard } from './member-rank';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { NotFoundError } from '#domain/errors/domain-error';

/**
 * What chat timeouts (#6006) and mutes (#6334) share, so the two moderation
 * features can't drift apart: the rank rule's refusals, the member lookup,
 * the officer's name in a push, and the push itself. Each service keeps only
 * its own words and what it writes.
 */

/**
 * The category a moderation push goes under. Not one of the member's
 * notification switches (`isNotificationCategoryKey`), so no switch silences
 * it: a member is always told they can't post, and when they can again.
 * Quiet hours still hold it to a silent push.
 */
export const CHAT_MODERATION_NOTIFICATION_CATEGORY = 'moderation';

/** A feature's refusals, one per answer of the rank rule. */
export interface ModerationRefusals {
  self: string;
  wildcard: string;
  outOfReach: string;
}

/**
 * Why `actorUserId` may not moderate `member`, as `refusals` words it, or
 * `null` when they may: never themselves, never a `*` holder (the
 * President), and only a member ranked below them (`chatTimeoutBlock`,
 * `spec/behavior/rbac.md` § Rank). `liftingFromPresident` lets a lift reach a
 * `*` holder, so a mute left from before they held it can still be lifted.
 */
export async function moderationRefusal(
  rbac: Pick<RbacService, 'getRankContext'>,
  member: Member,
  chapterId: string,
  actorUserId: string,
  refusals: ModerationRefusals,
  options: { liftingFromPresident?: boolean } = {},
): Promise<string | null> {
  if (member.user_id === actorUserId) return refusals.self;
  // The rank context holds every role in the chapter, so it answers whether
  // the member holds `*` too, with no read of their permissions.
  const context = await rbac.getRankContext(chapterId, actorUserId);
  const wildcard = memberHoldsWildcard(context, member);
  if (wildcard && options.liftingFromPresident) return null;
  switch (chatTimeoutBlock(member, actorUserId, wildcard, context)) {
    case 'self':
      return refusals.self;
    case 'wildcard':
      return refusals.wildcard;
    case 'out-of-reach':
      return refusals.outOfReach;
  }
  return null;
}

/** The membership, or a 404 when it isn't in this chapter. */
export async function moderatedMember(
  memberRepo: Pick<IMemberRepository, 'findById'>,
  memberId: string,
  chapterId: string,
): Promise<Member> {
  const member = await memberRepo.findById(memberId);
  if (!member || member.chapter_id !== chapterId) {
    throw new NotFoundError('Member not found');
  }
  return member;
}

/** The officer's name for a push, or "An officer" when it can't be read. */
export async function moderatorName(
  userRepo: Pick<IUserRepository, 'findDisplayIdentitiesByIds'>,
  logger: Logger,
  userId: string,
  site: string,
): Promise<string> {
  try {
    const [identity] = await userRepo.findDisplayIdentitiesByIds([userId]);
    const name = identity?.display_name?.trim();
    return name || 'An officer';
  } catch (error) {
    reportCaughtFailure(logger, {
      level: 'warning',
      site,
      message: `Could not read the name of ${userId}; the push names no one`,
      error,
    });
    return 'An officer';
  }
}

/**
 * One push to the member about their own moderation. A failure is reported
 * and swallowed: the timeout or mute is set (or lifted) either way, and the
 * composer says so on its own.
 */
export async function pushModeration(
  notifications: Pick<NotificationService, 'notifyUser'>,
  logger: Logger,
  member: Member,
  chapterId: string,
  copy: { title: string; body: string },
  site: string,
): Promise<void> {
  try {
    await notifications.notifyUser(member.user_id, chapterId, {
      ...copy,
      priority: 'NORMAL',
      category: CHAT_MODERATION_NOTIFICATION_CATEGORY,
      // No target: the push is about the member, not one message, so a tap
      // opens their notifications (`resolveNotificationTarget`'s fallback).
      data: {},
    });
  } catch (error) {
    reportCaughtFailure(logger, {
      level: 'warning',
      site,
      message: `Could not tell member ${member.id} about their chat moderation`,
      error,
    });
  }
}
