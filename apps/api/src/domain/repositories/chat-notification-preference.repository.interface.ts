import type {
  ChatNotificationLevel,
  ChatNotificationPreference,
  ChatStoredLevel,
} from '../entities/chat-notification-preference.entity';

export const CHAT_NOTIFICATION_PREFERENCE_REPOSITORY =
  'CHAT_NOTIFICATION_PREFERENCE_REPOSITORY';

/** The columns every read of `chat_notification_preferences` selects. */
export type ChatNotificationPreferenceRow = Pick<
  ChatNotificationPreference,
  'user_id' | 'chapter_id' | 'scope' | 'scope_id' | 'scope_kind' | 'level'
> &
  // Every read selects it; optional so a row built in code (a stand-in, a
  // test) needn't spell out the absence of a mute.
  Partial<Pick<ChatNotificationPreference, 'muted_until'>>;

/** A channel or kind row, whose level is always a push level (never `default`). */
export type PushLevelPreferenceRow = ChatNotificationPreferenceRow & {
  level: ChatNotificationLevel;
};

/**
 * Per-channel and per-kind chat notification levels (ADR-06). The push worker
 * reads them in batches; `ChatNotificationPreferenceService` reads and writes
 * the caller's own.
 */
export interface IChatNotificationPreferenceRepository {
  /**
   * Every row for a batch of users in one chapter, grouped by user. A user
   * absent from the map has no stored preferences. **Never throws on a query
   * error**: a failing chunk degrades to absent, because the worker must keep
   * deciding pushes for the rest of the batch.
   */
  findForUsers(
    userIds: string[],
    chapterId: string,
  ): Promise<Map<string, ChatNotificationPreferenceRow[]>>;
  /**
   * Every row the caller holds in the chapter, all three scopes (channel,
   * kind, chapter-wide), for the mute UI's `resolveLevel` (#5755: one read,
   * not one per scope). Throws on a query error.
   */
  findPreferencesForUser(
    userId: string,
    chapterId: string,
  ): Promise<ChatNotificationPreferenceRow[]>;
  /** Kind-scoped rows for the caller's settings UI. Throws on a query error. */
  findKindPreferencesForUser(
    userId: string,
    chapterId: string,
  ): Promise<ChatNotificationPreferenceRow[]>;
  /**
   * The caller's chapter-wide chat level row (#3840), as a zero- or one-row
   * list, for the chapter level setting. Throws on a query error.
   */
  findChapterPreferencesForUser(
    userId: string,
    chapterId: string,
  ): Promise<ChatNotificationPreferenceRow[]>;
  upsertChapterLevel(
    userId: string,
    chapterId: string,
    level: ChatStoredLevel,
  ): Promise<ChatNotificationPreferenceRow>;
  /**
   * Drop the caller's row for one channel, so the channel follows their
   * chapter-wide level again ("Follow my setting"). Deleting a missing row
   * succeeds.
   */
  deleteChannelLevel(
    userId: string,
    chapterId: string,
    channelId: string,
  ): Promise<void>;
  /** Return one kind to its default. Deleting a missing row succeeds. */
  deleteKindLevel(
    userId: string,
    chapterId: string,
    kind: string,
  ): Promise<void>;
  upsertKindLevel(
    userId: string,
    chapterId: string,
    kind: string,
    level: ChatNotificationLevel,
  ): Promise<PushLevelPreferenceRow>;
  upsertChannelLevel(
    userId: string,
    chapterId: string,
    channelId: string,
    level: ChatNotificationLevel,
  ): Promise<PushLevelPreferenceRow>;
  /**
   * Mute one channel until a time (#7833); `level` is what it does after.
   * Clears nothing else: choosing a level ({@link upsertChannelLevel}) or
   * following again ({@link deleteChannelLevel}) ends a mute.
   */
  setChannelMute(
    userId: string,
    chapterId: string,
    channelId: string,
    until: string,
    level: ChatStoredLevel,
  ): Promise<ChatNotificationPreferenceRow>;
}
