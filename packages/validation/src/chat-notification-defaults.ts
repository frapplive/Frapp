/**
 * The built-in default push level of a chat channel, shared by the API's push
 * worker and the web officer control that shows it (#2771).
 *
 * Shared because the web control has to say what "no officer default set"
 * currently means for a channel, and a second copy of this rule in the web app
 * would drift from the one that actually decides who gets pushed.
 *
 * The full chain, with kinds and a member's own preferences, lives in the
 * API's `push-rules.ts`. This file is only the channel part of it.
 */
import { isGroupConversation, isOneToOne } from "./between-chapters";

/** A chat push level: every message, only `@`-mentions, or none. */
export const CHAT_NOTIFICATION_LEVELS = ["all", "mentions", "off"] as const;
export type ChatNotificationLevel = (typeof CHAT_NOTIFICATION_LEVELS)[number];

/**
 * A member's chapter-wide chat level (#3840), set in the phone's Settings →
 * Notifications and web's Settings → Notifications (#4124, #6032).
 *
 * - `every`: "Every message" (#6372), where every member starts (Paul's
 *   pick, 2026-11-30). Every channel the member can read notifies on every
 *   message, above an officer's `mentions` default; a channel muted for
 *   everyone (an officer's `off`, `#chapter-audit`) stays quiet. No row, or
 *   the `scope='chapter'` row with `level='all'`.
 * - `all`: "Each channel's default", each channel at its own default. The
 *   chapter row with `level='default'` (2026-12-02; before then, no row). Its
 *   wire name predates `every`; it keeps it so a phone build that sends `all`
 *   for this choice still means the same thing.
 * - `mentions`: "Mentions and DMs only". Every ordinary channel acts as
 *   `mentions` (a reply counts as a mention, #3844); DMs, group DMs and
 *   the announcements channel keep notifying.
 *
 * In all three, a level the member set on one channel still wins, and the
 * kinds that are off by design (`system_audit`, `imported`, `ask_answer`,
 * `rush_signups`) stay off.
 *
 * No `off`: the owner dropped the switch that silenced all of chat on
 * 2026-11-06 (`notification-categories.ts` says why), and quiet hours are how
 * a member goes silent.
 */
export const CHAT_CHAPTER_LEVELS = ["every", "all", "mentions"] as const;
export type ChatChapterLevel = (typeof CHAT_CHAPTER_LEVELS)[number];

/** The words both settings screens draw for each {@link ChatChapterLevel}. */
export const CHAT_CHAPTER_LEVEL_OPTIONS: readonly {
  level: ChatChapterLevel;
  label: string;
  description: string;
}[] = [
  {
    level: "every",
    label: "Every message",
    description:
      "Every channel notifies for every message, except channels muted for everyone.",
  },
  {
    level: "all",
    label: "Each channel's default",
    description:
      "Each channel notifies as it's set, #general for every message.",
  },
  {
    level: "mentions",
    label: "Mentions and DMs only",
    description:
      "Channels notify only when someone @mentions you or replies to you. DMs and announcements still notify.",
  },
];

/** The short name for a level, as a settings row's value. */
export function chatChapterLevelLabel(level: ChatChapterLevel): string {
  return (
    CHAT_CHAPTER_LEVEL_OPTIONS.find((option) => option.level === level)
      ?.label ?? level
  );
}

/**
 * Where a channel's effective level came from, as
 * `GET /v1/channels/notification-preferences` reports it: the member set this
 * channel (`channel`), Settings → Chat messages decided it (`chapter`), or the
 * channel's own default did (`default`).
 */
export type ChannelLevelSource = "channel" | "chapter" | "default";

/**
 * A row of a channel's Notifications menu: one of the three levels, or
 * "Follow my setting" (`follow`), which clears the channel's own level so it
 * follows Settings again (2026-12-02).
 */
export type ChannelNotificationPick = ChatNotificationLevel | "follow";

export const FOLLOW_MY_SETTING_LABEL = "Follow my setting";

/**
 * The source of one row of that read. `undefined` from a server older than
 * `set_on_channel` (2026-12-02), where a menu offers no "Follow my setting".
 */
export function channelLevelSource(row: {
  from_chapter_level?: boolean;
  set_on_channel?: boolean;
}): ChannelLevelSource | undefined {
  if (row.set_on_channel === undefined) return undefined;
  if (row.set_on_channel) return "channel";
  return row.from_chapter_level ? "chapter" : "default";
}

/** The menu row that is selected: "Follow my setting" unless the member set this channel. */
export function selectedChannelPick(
  level: ChatNotificationLevel,
  source: ChannelLevelSource | undefined,
): ChannelNotificationPick {
  return source === undefined || source === "channel" ? level : "follow";
}

const LEVEL_WORDS: Record<ChatNotificationLevel, string> = {
  all: "Every message",
  mentions: "Only @mentions",
  off: "Muted",
};

/**
 * What "Follow my setting" gives this channel right now, for the row's second
 * line: "Every message, from Settings", or the channel's own default where
 * Settings doesn't reach (a DM, the announcements channel, a channel muted for
 * everyone). While the member's own level is selected instead, `level` is
 * theirs, not what following would give, so the line names Settings only.
 */
export function followMySettingDescription(
  level: ChatNotificationLevel,
  source: ChannelLevelSource | undefined,
  /**
   * What following would give, where the server says (`follow_level`,
   * #7833): lets the line name the level even while the member's own one is
   * selected, where Paul read "Your choice in Settings" as saying nothing.
   */
  follow?: { level: ChatNotificationLevel; fromChapterLevel: boolean },
): string {
  if (source === "chapter") return `${LEVEL_WORDS[level]}, from Settings`;
  if (source === "default")
    return `${LEVEL_WORDS[level]}, this channel's default`;
  if (follow)
    return follow.fromChapterLevel
      ? `${LEVEL_WORDS[follow.level]}, from Settings`
      : `${LEVEL_WORDS[follow.level]}, this channel's default`;
  return "Your choice in Settings";
}

/**
 * How long a channel can be muted for from its menu (#7833; Paul, 12-10:
 * "mute for a time"). Longer than a day is the Muted level, which stays
 * until it's changed. The server takes up to a week.
 */
export const CHANNEL_MUTE_LENGTHS = [
  { key: "hour", label: "For 1 hour", ms: 60 * 60 * 1000 },
  { key: "eight-hours", label: "For 8 hours", ms: 8 * 60 * 60 * 1000 },
  { key: "day", label: "For 24 hours", ms: 24 * 60 * 60 * 1000 },
] as const;

export const MUTE_FOR_A_WHILE_LABEL = "Mute for a while";
export const END_MUTE_LABEL = "Unmute now";

/**
 * A running mute, in words: "Muted until 3:40 PM" today, "Muted until
 * tomorrow at 9:00 AM", else the weekday ("Muted until Sunday at 9:00 AM").
 * Never "tmrw" (Paul, 11-07: dates written out, Today, Tomorrow, then the
 * weekday); a weekday is enough inside the week a mute can reach.
 */
export function mutedUntilLabel(until: string, now: Date = new Date()): string {
  const end = new Date(until);
  const time = end.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  const sameDay = end.toDateString() === now.toDateString();
  if (sameDay) return `Muted until ${time}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (end.toDateString() === tomorrow.toDateString())
    return `Muted until tomorrow at ${time}`;
  const day = end.toLocaleDateString("en-US", { weekday: "long" });
  return `Muted until ${day} at ${time}`;
}

/** The channel fields the default reads. Structural, so any channel row fits. */
export interface NotificationDefaultChannel {
  name: string;
  /** `PUBLIC` / `PRIVATE` / `ROLE_GATED` / `DM` / `GROUP_DM`, or a `BetweenChaptersType`. */
  type: string;
  is_read_only: boolean | null;
}

/**
 * A 1:1 or a group, in one chapter or between several. Every message there is
 * addressed to its members.
 */
export function isDirectChannel(
  channel: Pick<NotificationDefaultChannel, "type">,
): boolean {
  return isOneToOne(channel) || isGroupConversation(channel);
}

/**
 * Whether a channel is the chapter's announcements channel, for its default
 * level and for the push's title, URGENT priority and category.
 *
 * A PUBLIC, read-only channel whose name contains `announcements`, the seeded
 * `#announcements` included. Everyone reads it and only the holders on its
 * who-can-post list write it, so a chapter-wide URGENT push, which skips quiet hours and
 * every category preference, is sound there and nowhere else.
 *
 * The shape is required of the exact name too. The push worker used to accept
 * any channel *named* `announcements`, so a group DM given that name, or the
 * seeded channel with read-only switched off, let any member send URGENT
 * pushes (#2771 review). A channel that fails the test gets ordinary channel
 * pushes at its ordinary default.
 *
 * Still name-keyed, and so one rename from changing; narrowing it is part of
 * #1323.
 */
export function isAnnouncementChannel(
  channel: NotificationDefaultChannel,
): boolean {
  return (
    channel.type === "PUBLIC" &&
    channel.is_read_only === true &&
    channel.name.toLowerCase().includes("announcements")
  );
}

/**
 * The default a channel has when no officer has set one. This is what the
 * owner's decision on #2771 calls "seeded": `all` for DMs, the announcements
 * channel (see `isAnnouncementChannel`) and `#general`, `off` for `#chapter-audit`, `mentions` for the rest.
 *
 * Seeded by rule rather than by writing a value onto each row, so there is no
 * backfill and a chapter created tomorrow gets the same answer as one created
 * a year ago. The cost is that it follows the name: renaming `#general` drops
 * it to `mentions` unless an officer has set a default explicitly.
 */
export function builtInChannelDefault(
  channel: NotificationDefaultChannel,
): ChatNotificationLevel {
  if (isDirectChannel(channel)) return "all";
  if (isAnnouncementChannel(channel)) return "all";
  if (channel.name === "general") return "all";
  if (channel.name === "chapter-audit") return "off";
  return "mentions";
}
