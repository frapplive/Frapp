import { formatDueTimeLabel } from "@repo/formatting";
import {
  channelLevelSource,
  raised,
  shownNotificationCategories,
  type ChatNotificationLevel,
  type NotificationCategoryKey,
  type PointWords,
} from "@repo/validation";

/**
 * Settings › Notifications and Settings › Chat in the new Frapp (cutover
 * 3F2, #7444; R12You, R12Phones): the words and the rows both apps draw, so
 * web's window and the phone's page read one source and say the same thing
 * in the same order.
 *
 * A row shows what it is set to and saves at once: quiet
 * hours read "11:00 PM to 8:00 AM" or "Off", Chat messages its level, and
 * Conversations you changed a count of what was changed.
 */

/** The two pages' own words, the same on web and the phone. */
export const NOTIFICATION_PAGE_WORDS = {
  /** The phone's name for the page: it opens from Notifications itself. */
  phoneTitle: "Notification settings",
  quietHours: "Quiet hours",
  quietHoursOff: "Off",
  from: "From",
  to: "To",
  timeZone: "Time zone",
  /** The phone's own, at the top of its page (R12Phones). */
  push: "Push notifications",
  pushOn: "On",
  pushOff: "Off",
  chat: "Chat",
  chatMessages: "Messages",
  conversations: "Conversations you changed",
  /** Nothing changed: a row still says what it holds. */
  conversationsNone: "None",
  conversationsEmpty: "You haven't changed any.",
  conversationsLoadFailed: "Your conversations didn't load",
  chatLevelLoadFailed: "Your chat setting didn't load",
  conversationFailed: "Couldn't change that conversation.",
  pickChapter: "Pick a chapter to set its notifications.",
  offline: "You're offline. Reconnect to change this.",
  quietHoursFailed: "Couldn't save quiet hours.",
  chatLevelFailed: "Couldn't change chat messages.",
  categoryFailed: (label: string, on: boolean) =>
    `Couldn't turn ${on ? "on" : "off"} ${label.toLowerCase()} notifications.`,
  loadFailed: "Your notification settings didn't load",
  quietHoursLoadFailed: "Quiet hours didn't load",
  back: "Notifications",
} as const;

export const CHAT_PAGE_WORDS = {
  density: "Chat density",
  densityLine: {
    web: "Applies on this browser.",
    phone: "Applies on this phone.",
  },
  gifs: "Play GIFs automatically",
  readReceipts: "Read receipts",
  blockedNone: "None",
  unblock: "Unblock",
  settingsLoadFailed: "Your chat settings didn't load",
  back: "Chat",
} as const;

/** Each category's row, by what it is about: its page says the rest. */
const CATEGORY_ROW_LABELS: Readonly<Record<NotificationCategoryKey, string>> = {
  events: "Events",
  tasks: "Tasks",
  points: "Points",
  service: "Service hours",
  billing: "Dues and payments",
  members: "New members",
  reactions: "Reactions",
  recap: "Weekly recap",
};

/** The board's order: events, tasks, points, service hours, then the rest. */
const CATEGORY_ROW_ORDER: readonly NotificationCategoryKey[] = [
  "events",
  "tasks",
  "points",
  "service",
  "billing",
  "members",
  "reactions",
  "recap",
];

export type NotificationCategoryRow = {
  key: NotificationCategoryKey;
  label: string;
  /** When it comes, where the name doesn't say. */
  note?: string;
};

/**
 * The category switches this member gets, in the board's order and words:
 * the same rule as today (`shownNotificationCategories`), and `only` for a
 * tenant that has fewer (a council's phone, #5933).
 */
export function notificationCategoryRows(
  permissions: readonly string[] | null | undefined,
  options: {
    only?: ReadonlySet<NotificationCategoryKey>;
    /** The chapter's word for points (#7551): "Merits". */
    words?: PointWords;
  } = {},
): NotificationCategoryRow[] {
  const shown = new Set(
    shownNotificationCategories(permissions).map((category) => category.key),
  );
  return CATEGORY_ROW_ORDER.filter(
    (key) => shown.has(key) && (!options.only || options.only.has(key)),
  ).map((key) => ({
    key,
    label:
      key === "points" && options.words
        ? raised(options.words.points)
        : CATEGORY_ROW_LABELS[key],
    ...(key === "recap" ? { note: "Sunday morning" } : null),
  }));
}

/**
 * The switches in the page's two groups: what comes from chat sits with
 * chat's own settings, and the rest is the chapter's.
 */
export function notificationGroups(rows: readonly NotificationCategoryRow[]): {
  chat: NotificationCategoryRow[];
  chapter: NotificationCategoryRow[];
} {
  return {
    chat: rows.filter((row) => row.key === "reactions"),
    chapter: rows.filter((row) => row.key !== "reactions"),
  };
}

/** `HH:mm` or `HH:mm:ss` as the time field writes it: "11:00 PM". */
function clock(time: string): string {
  return formatDueTimeLabel(time.slice(0, 5), { minutes: "always" });
}

/** Quiet hours' value: "11:00 PM to 8:00 AM", or "Off" with no window. */
export function quietHoursValue(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!start || !end) return NOTIFICATION_PAGE_WORDS.quietHoursOff;
  return `${clock(start)} to ${clock(end)}`;
}

/** A conversation the member set a level on, and that level. */
export type ChangedConversation = {
  channelId: string;
  title: string;
  level: ChatNotificationLevel;
};

type LevelRow = {
  channel_id: string;
  level: ChatNotificationLevel;
  from_chapter_level?: boolean;
  set_on_channel?: boolean;
};

type ChannelLike = {
  id: string;
  name: string;
  type: string;
  member_ids?: string[] | null;
};

/**
 * Conversations you changed (R12You): every channel or direct conversation
 * whose level the member set on it, so it no longer follows Settings, from
 * `GET /v1/channels/notification-preferences` and the channel list. A level
 * from an older server that doesn't say where it came from counts as none:
 * it can't be told apart from following. Sorted by name; a conversation the
 * list no longer has is left out.
 */
export function conversationsYouChanged(
  preferences: readonly LevelRow[] | null | undefined,
  channels: readonly ChannelLike[] | null | undefined,
  titleOf: (channel: ChannelLike) => string,
): ChangedConversation[] {
  if (!preferences || !channels) return [];
  const byId = new Map(channels.map((channel) => [channel.id, channel]));
  return preferences
    .filter((row) => channelLevelSource(row) === "channel")
    .flatMap((row) => {
      const channel = byId.get(row.channel_id);
      return channel
        ? [
            {
              channelId: row.channel_id,
              title: titleOf(channel),
              level: row.level,
            },
          ]
        : [];
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** How a summary names each level, most quiet first. */
const SUMMARY_WORDS: readonly [ChatNotificationLevel, string][] = [
  ["off", "muted"],
  ["mentions", "only @mentions"],
  ["all", "every message"],
];

/** The row's value: "2 muted, 1 only @mentions", or "None". */
export function conversationsChangedSummary(
  changed: readonly ChangedConversation[],
): string {
  const parts = SUMMARY_WORDS.flatMap(([level, words]) => {
    const count = changed.filter((row) => row.level === level).length;
    return count > 0 ? [`${count} ${words}`] : [];
  });
  return parts.length > 0
    ? parts.join(", ")
    : NOTIFICATION_PAGE_WORDS.conversationsNone;
}

/** Quiet hours' window for a member who never set one: 10 PM to 8 AM. */
const QUIET_HOURS_DEFAULT = { start: "22:00", end: "08:00" } as const;

/**
 * The window quiet hours come back with when switched on (spec/behavior/
 * notifications.md § Quiet Hours): the last one this member had, else the
 * default in `zone`. A remembered zone is never re-judged, since the
 * device's tzdata can be older than the server's.
 */
export function restoredQuietWindow(
  last: { start: string; end: string; tz: string | null } | null,
  zone: string,
): { start: string; end: string; tz: string } {
  return {
    start: last?.start ?? QUIET_HOURS_DEFAULT.start,
    end: last?.end ?? QUIET_HOURS_DEFAULT.end,
    tz: last?.tz ?? zone,
  };
}

/** "3 members", "1 member", or "None": Blocked members' value. */
export function blockedMembersValue(count: number): string {
  if (count === 0) return CHAT_PAGE_WORDS.blockedNone;
  return `${count} ${count === 1 ? "member" : "members"}`;
}
