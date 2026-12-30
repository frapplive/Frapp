import {
  NEW_SHARED_GROUP_REFUSED,
  SHARED_ALREADY_ASKED_CODE,
  SHARED_ALREADY_ASKED_REFUSAL,
  SHARED_ASK_FIRST_CODE,
  SHARED_ASK_FIRST_REFUSAL,
  SHARED_CLOSED_CODE,
  SHARED_CLOSED_REFUSAL,
  SHARED_DAILY_LIMIT_CODE,
  SHARED_DAILY_LIMIT_REFUSAL,
  SHARED_GROUP_DAILY_LIMIT_CODE,
  SHARED_GROUP_DAILY_LIMIT_REFUSAL,
  SHARED_NOT_FOUND_REFUSAL,
  SHARED_REQUEST_CHAPTER_LIMIT_CODE,
  SHARED_REQUEST_CHAPTER_LIMIT_REFUSAL,
  SHARED_REQUEST_DAILY_LIMIT_CODE,
  SHARED_REQUEST_DAILY_LIMIT_REFUSAL,
  SHARED_REQUEST_WEEKLY_LIMIT_CODE,
  SHARED_REQUEST_WEEKLY_LIMIT_REFUSAL,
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
import type { SharedRequestRefusal } from '../entities/shared-conversation.entity';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
  RateLimitedError,
  type DomainError,
} from './domain-error';

/** Why someone can't write, or can't start writing, to another chapter. */
export type SharedChatRefusal =
  | SharedRequestRefusal
  | 'ask_first'
  | 'closed'
  | 'group_daily_limit'
  | 'group_not_found'
  | 'text_only'
  | 'wait';

/**
 * The refusal each reason answers with
 * (`spec/behavior/chat/between-chapters.md` § Limits). The rest are about the
 * sender. `not_found` and `group_not_found` are about other people, so each is
 * one answer with no code: anything that told its causes apart would say who
 * exists.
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
    case 'group_daily_limit':
      return new RateLimitedError({
        code: SHARED_GROUP_DAILY_LIMIT_CODE,
        message: SHARED_GROUP_DAILY_LIMIT_REFUSAL,
      });
    case 'ask_first':
      return new NotAllowedError({
        code: SHARED_ASK_FIRST_CODE,
        message: SHARED_ASK_FIRST_REFUSAL,
      });
    case 'already_asked':
      return new ConflictError({
        code: SHARED_ALREADY_ASKED_CODE,
        message: SHARED_ALREADY_ASKED_REFUSAL,
      });
    case 'request_daily_limit':
      return new RateLimitedError({
        code: SHARED_REQUEST_DAILY_LIMIT_CODE,
        message: SHARED_REQUEST_DAILY_LIMIT_REFUSAL,
      });
    case 'request_weekly_limit':
      return new RateLimitedError({
        code: SHARED_REQUEST_WEEKLY_LIMIT_CODE,
        message: SHARED_REQUEST_WEEKLY_LIMIT_REFUSAL,
      });
    case 'request_chapter_limit':
      return new RateLimitedError({
        code: SHARED_REQUEST_CHAPTER_LIMIT_CODE,
        message: SHARED_REQUEST_CHAPTER_LIMIT_REFUSAL,
      });
    case 'not_found':
      return new NotFoundError(SHARED_NOT_FOUND_REFUSAL);
    case 'group_not_found':
      return new NotFoundError(NEW_SHARED_GROUP_REFUSED);
  }
}
