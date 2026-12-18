import type { Logger } from '@nestjs/common';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/**
 * The nicknames a chapter shows (#8231), keyed by user id, failing soft: a
 * failed read logs a warning and returns no nicknames, so whoever asked (a
 * roster, a card, a push) shows real names instead of failing.
 *
 * Every server read of a shown nickname goes through here, so "off hides
 * them all" and "a failure shows real names" hold in one place.
 */
export async function readShownNicknames(
  members: Pick<IMemberRepository, 'findShownNicknames'>,
  logger: Logger,
  chapterId: string,
  userIds?: readonly string[],
): Promise<Map<string, string>> {
  try {
    return await members.findShownNicknames(chapterId, userIds);
  } catch (error) {
    logThrowable(
      logger,
      'warn',
      `Nicknames unavailable for chapter ${chapterId}; showing real names`,
      error,
    );
    return new Map();
  }
}
