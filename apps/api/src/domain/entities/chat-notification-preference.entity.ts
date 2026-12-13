import type { ChatNotificationLevel } from '@repo/validation';

/**
 * A member's per-scope chat notification setting, persisted to
 * `chat_notification_preferences` (`20260527120000_…preferences.sql`).
 *
 * A preference targets exactly one of three scopes, enforced by a table CHECK:
 *
 * * `scope: 'channel'` → `scope_id` is a `chat_channels.id`, `scope_kind` null
 * * `scope: 'kind'`    → `scope_kind` is a `chat_messages.kind`, `scope_id` null
 * * `scope: 'chapter'` → both null; the member's chapter-wide chat level
 *   (#3840), at most one row per (user, chapter)
 *
 * The table has no `created_at` — only `updated_at`, since a preference is
 * upserted rather than versioned.
 */
export type ChatNotificationScope = 'channel' | 'kind' | 'chapter';

/** The one definition lives beside `builtInChannelDefault` in `@repo/validation`. */
export type { ChatNotificationLevel } from '@repo/validation';

/** What the `level` column can hold: a push level, or `default` on a chapter row. */
export type ChatStoredLevel = ChatNotificationLevel | 'default';

export interface ChatNotificationPreference {
  id: string;
  user_id: string;
  chapter_id: string;
  scope: ChatNotificationScope;
  /** Set when `scope` is `'channel'`; null otherwise. */
  scope_id: string | null;
  /** Set when `scope` is `'kind'`; null otherwise. */
  scope_kind: string | null;
  /**
   * `default` ("Each channel's default") is stored on a `chapter` row
   * (2026-12-02), and on a channel row only beside a `muted_until` (#7833);
   * a kind row is always a {@link ChatNotificationLevel}.
   */
  level: ChatStoredLevel;
  /**
   * A channel row only: the channel is `off` for this member until then
   * (#7833), whatever `level` says; after it, `level` speaks again. A row
   * that exists only for a mute holds `level = 'default'`, read as no row.
   */
  muted_until: string | null;
  updated_at: string;
}
