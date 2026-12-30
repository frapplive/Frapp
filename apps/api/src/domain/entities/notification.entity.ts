export interface Notification {
  id: string;
  chapter_id: string;
  user_id: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  /**
   * The chat message a single-message chat row quotes (#4418). Deleting the
   * message deletes the row (a trigger), and an edit rewrites its body. Null
   * on every other row, a burst bundle included.
   */
  chat_message_id?: string | null;
  read_at: string | null;
  created_at: string;
}

/**
 * One push Expo accepted, kept until its receipt is read
 * (`20261216064157_push_receipt_tickets.sql`, #1517). API-only (service role).
 * Deleted with its `push_tokens` row.
 */
export interface PushReceiptTicket {
  /** Expo's ticket id, which the receipt is fetched by. */
  ticket_id: string;
  /** The `push_tokens` row the push went to. */
  push_token_id: string;
  category: string;
  sent_at: string;
}

export interface PushToken {
  id: string;
  user_id: string;
  token: string;
  device_name: string | null;
  created_at: string;
  /**
   * Set on insert and stamped again each time the same member re-registers
   * the token (a phone does on every launch). The per-member cap drops the
   * tokens with the oldest value.
   */
  last_registered_at: string;
  /**
   * Whether the phone lets Frapp's notifications show, as its own push switch
   * reads it, sent with every register. `null` when the phone has not said (a
   * build from before the field). A token alone doesn't mean a push is seen:
   * iOS and Android 13+ issue one with notifications off.
   */
  notifications_enabled: boolean | null;
  /**
   * Whether the phone's build draws chat pushes itself, as a message from
   * the sender with their photo (#6035). The API sends a chat push to such a
   * token as a data-only message, which a build without the app's own
   * receiver would not show in the background. False for anything that
   * hasn't said: iOS, an older build, a phone where Android routes
   * notifications elsewhere.
   */
  draws_chat_pushes: boolean;
  /**
   * Whether the phone's build can open a conversation between chapters. One
   * that can't would open Chat on nothing, so it gets no push about one. False
   * for anything that hasn't said.
   */
  opens_shared_chats: boolean;
  /**
   * The same for a conversation with one person at another chapter, which came
   * a build later. Someone whose phones all lack it can't be found.
   */
  opens_shared_direct: boolean;
  /**
   * What else the phone's build has a screen for, by the names in its own
   * `PHONE_OPENS`. A name this API doesn't know is a newer build's.
   */
  opens: string[];
}

export interface NotificationPreference {
  id: string;
  user_id: string;
  chapter_id: string;
  category: string;
  is_enabled: boolean;
  updated_at: string;
}

/**
 * Every value `user_settings.theme` holds, as its check constraint lists them.
 * The settings DTOs take both their published enum and their validation from
 * this one list, so the contract and the API cannot disagree about which themes
 * exist. The check constraint is the other copy, and moves in a migration.
 */
export const THEMES = ['light', 'dark', 'system'] as const;

export type Theme = (typeof THEMES)[number];

/**
 * Every density a member can pick (#7947; corners and spacing until then,
 * #6720; the names stayed, so a pick carries over), as
 * `user_settings.shape`'s check constraint lists them. `soft` is the default
 * and the new look as it is drawn. The settings DTOs take their published
 * enum and their validation from this one list. The constraint is a second
 * copy, and moves in a migration; the sets' values are the clients' own
 * (`shapeSets` in `packages/theme/src/tokens.ts`), which stop compiling
 * against the contract when the names differ.
 */
export const SHAPES = ['soft', 'balanced', 'crisp'] as const;

export type Shape = (typeof SHAPES)[number];

/**
 * Every status a member can pick (#3845), as `user_settings.status`'s check
 * constraint lists them. `online` is the default and what an expired status
 * reads as. The constraint is the other copy, and moves in a migration.
 */
export const MEMBER_STATUSES = ['online', 'idle', 'dnd', 'invisible'] as const;

export type MemberStatus = (typeof MEMBER_STATUSES)[number];

/** Longest custom status line, as the column's check constraint caps it. */
export const CUSTOM_STATUS_MAX_LENGTH = 80;

export interface UserSettings {
  id: string;
  user_id: string;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  quiet_hours_tz: string | null;
  /**
   * The zone the member's device last reported (`x-time-zone`), which pushes
   * name times in. Not a setting the member edits, so it is not in
   * {@link UserSettingsValues}. Optional so fixtures that predate it still
   * type-check.
   */
  time_zone?: string | null;
  theme: Theme;
  /**
   * The member's chosen status (#3845). Optional here, like `time_zone`, so
   * fixtures that predate it still type-check; the column defaults to `online`.
   */
  status?: MemberStatus;
  /** When the status reverts to `online`. Null: until the member changes it. */
  status_expires_at?: string | null;
  /** One short line ("At practice till 6"), or null for none. */
  custom_status?: string | null;
  /** When the custom line clears. Null: until the member clears it. */
  custom_status_expires_at?: string | null;
  /**
   * Read receipts (#5519): whether the member's reads of a direct message are
   * reported to the people in it, and theirs to them. Two-way, off by choice.
   * Optional so fixtures that predate it still type-check; the column defaults
   * to true.
   */
  read_receipts?: boolean;
  /**
   * Play GIFs automatically: on, GIFs loop whatever the device's
   * reduced-motion setting; off, they hold still until played. Optional so
   * fixtures that predate it still type-check; the column defaults to true.
   */
  autoplay_gifs?: boolean;
  /**
   * The member's density in the new look (#7947; #6720). Optional so
   * fixtures that predate it still type-check; the column defaults to `soft`.
   */
  shape?: Shape;
  /**
   * The member has run the Windows (or Mac) desktop app signed in. The app
   * sets its own flag; the web "Get the desktop app" bar reads both, to offer
   * Open where a web page can't tell an app is installed. Optional so
   * fixtures that predate them still type-check; the columns default to false.
   */
  desktop_app_windows?: boolean;
  desktop_app_mac?: boolean;
  /**
   * The desktop app copy the member last ran signed in (#6614): its version,
   * its kind of computer, and when it last said so. Bookkeeping for counting
   * installs, never answered by `GET /v1/settings`.
   */
  desktop_app_version?: string | null;
  desktop_app_platform?: 'windows' | 'mac' | 'linux' | null;
  desktop_app_seen_at?: string | null;
  updated_at: string;
}

/**
 * A member's settings as `GET` and `PATCH /v1/settings` answer them: the fields
 * they can change, without the row's bookkeeping. A member who has never saved
 * has no row, so they have no `id` or `updated_at` to report either (#2885).
 */
export type UserSettingsValues = Pick<
  UserSettings,
  'quiet_hours_start' | 'quiet_hours_end' | 'quiet_hours_tz' | 'theme'
> &
  Required<
    Pick<
      UserSettings,
      | 'status'
      | 'status_expires_at'
      | 'custom_status'
      | 'custom_status_expires_at'
      | 'read_receipts'
      | 'autoplay_gifs'
      | 'shape'
      | 'desktop_app_windows'
      | 'desktop_app_mac'
    >
  >;
