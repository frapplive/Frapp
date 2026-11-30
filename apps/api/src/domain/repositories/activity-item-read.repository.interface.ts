import type {
  ActivityItemKind,
  ActivityItemRead,
  ActivityItemSnooze,
} from '../entities/activity-item-read.entity';
import type { StoredChatMessageReminder } from './chat-message-reminder.repository.interface';

export const ACTIVITY_ITEM_READ_REPOSITORY = 'ACTIVITY_ITEM_READ_REPOSITORY';

/** One Activity item, by its module's kind and id. */
export interface ActivityItemRef {
  kind: ActivityItemKind;
  item_id: string;
}

/**
 * The member's own rows `GET /v1/activity` reads, in one round trip
 * (`activity_member_reads`, #6061 step 2). Each list is filtered, ordered and
 * capped in SQL as its own read was.
 */
export interface ActivityMemberReads {
  /**
   * The member's latest due reminders (`remind_at` at or before `now`),
   * latest first, then their soonest waiting ones, soonest first, at most
   * `reminderLimit` of each, so a pile of old due reminders the member never
   * cleared can't crowd a new one off the list. Each carries its message as
   * it is now; channel access and the block list are still the API's.
   */
  reminders: StoredChatMessageReminder[];
  /**
   * The member's snoozes that end after `snoozesEndedAfter`: the active ones
   * and those that ended since, whose end decides whether their row came back
   * unread (`spec/behavior/activity.md` § Snooze).
   */
  snoozes: ActivityItemSnooze[];
  /** When the member's dots began in the chapter; null when they haven't. */
  unread_since: string | null;
}

/**
 * Which Activity items each member opened, and when, when their unread dots
 * began (#4173, `spec/behavior/activity.md` § Unread), and what they snoozed
 * (#4982). Every method is scoped by chapter and member: this state is the
 * member's own and nobody else ever reads it. {@link readMember} also reads
 * the member's chat reminders, so Activity's page reads all of the member's
 * own rows in one request.
 */
export interface IActivityItemReadRepository {
  /** Everything {@link ActivityMemberReads} names, in one request. */
  readMember(
    chapterId: string,
    userId: string,
    query: { now: string; snoozesEndedAfter: string; reminderLimit: number },
  ): Promise<ActivityMemberReads>;
  /** Begins the member's dots at `startedAt`, unless they already began. */
  startUnread(
    chapterId: string,
    userId: string,
    startedAt: string,
  ): Promise<void>;
  /**
   * The member's reads in the chapter of any item whose id is in `itemIds`,
   * whatever its kind. An empty `itemIds` reads nothing.
   */
  findReads(
    chapterId: string,
    userId: string,
    itemIds: string[],
  ): Promise<ActivityItemRead[]>;
  /** Records that the member opened these items now. Idempotent. */
  markRead(
    chapterId: string,
    userId: string,
    items: ActivityItemRef[],
    readAt: string,
  ): Promise<void>;
  /** Snoozes the item until `until`, replacing any snooze it had. */
  snooze(
    chapterId: string,
    userId: string,
    item: ActivityItemRef,
    until: string,
  ): Promise<void>;
  /** Drops the member's snooze of the item, if any. Idempotent. */
  unsnooze(
    chapterId: string,
    userId: string,
    item: ActivityItemRef,
  ): Promise<void>;
}
