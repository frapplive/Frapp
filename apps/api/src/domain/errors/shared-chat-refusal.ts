import {
  SHARED_CLOSED_CODE,
  SHARED_CLOSED_REFUSAL,
  SHARED_DAILY_LIMIT_CODE,
  SHARED_DAILY_LIMIT_REFUSAL,
  SHARED_NOT_FOUND_REFUSAL,
  SHARED_STOPPED_CODE,
  SHARED_STOPPED_REFUSAL,
  SHARED_TEXT_ONLY_CODE,
  SHARED_TEXT_ONLY_REFUSAL,
  SHARED_TOO_NEW_CODE,
  SHARED_TOO_NEW_REFUSAL,
  SHARED_UNCHECKED_CODE,
  SHARED_UNCHECKED_REFUSAL,
  SHARED_WAIT_CODE,
  SHARED_WAIT_REFUSAL,
} from '@repo/validation';
import {
  NotAllowedError,
  NotFoundError,
  RateLimitedError,
  type DomainError,
} from './domain-error';

/** Why someone can't write, or can't start writing, to another chapter. */
export type SharedChatRefusal =
  | 'stopped'
  | 'closed'
  | 'text_only'
  | 'wait'
  | 'unchecked'
  | 'too_new'
  | 'daily_limit'
  | 'not_found';

/**
 * The refusal each reason answers with
 * (`spec/behavior/chat/between-chapters.md` § Limits). The rest are about the
 * sender. `not_found` is about the other person, so it is one answer with no
 * code: anything that told its causes apart would say who exists.
 */
export function sharedChatRefusal(reason: SharedChatRefusal): DomainError {
  switch (reason) {
    case 'stopped':
      return new NotAllowedError({
        code: SHARED_STOPPED_CODE,
        message: SHARED_STOPPED_REFUSAL,
      });
    case 'closed':
      return new NotAllowedError({
        code: SHARED_CLOSED_CODE,
        message: SHARED_CLOSED_REFUSAL,
      });
    case 'text_only':
      return new NotAllowedError({
        code: SHARED_TEXT_ONLY_CODE,
        message: SHARED_TEXT_ONLY_REFUSAL,
      });
    case 'wait':
      return new NotAllowedError({
        code: SHARED_WAIT_CODE,
        message: SHARED_WAIT_REFUSAL,
      });
    case 'unchecked':
      return new NotAllowedError({
        code: SHARED_UNCHECKED_CODE,
        message: SHARED_UNCHECKED_REFUSAL,
      });
    case 'too_new':
      return new NotAllowedError({
        code: SHARED_TOO_NEW_CODE,
        message: SHARED_TOO_NEW_REFUSAL,
      });
    case 'daily_limit':
      return new RateLimitedError({
        code: SHARED_DAILY_LIMIT_CODE,
        message: SHARED_DAILY_LIMIT_REFUSAL,
      });
    case 'not_found':
      return new NotFoundError(SHARED_NOT_FOUND_REFUSAL);
  }
}
