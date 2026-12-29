import type { DomainError } from '#domain/errors/domain-error';
import { sharedChatRefusal } from '#domain/errors/shared-chat-refusal';
import type { ChatFirstTextError } from '#domain/repositories/chat.repository.interface';
import type { AnalyticsService } from './analytics.service';

/**
 * The refusal for something sent to someone at another chapter who hasn't
 * written yet, counted under the chapter it was sent from: the feature events
 * see only what went through.
 */
export function firstTextRefusal(
  analytics: Pick<AnalyticsService, 'trackForChapter'>,
  chapterId: string,
  reason: ChatFirstTextError['reason'],
): DomainError {
  if (reason !== 'closed') {
    void analytics.trackForChapter('message-refused-before-reply', chapterId, {
      reason,
    });
  }
  return sharedChatRefusal(reason);
}
