/**
 * How one in-app notification row is drawn (#4346), shared by the web drawer
 * and mobile s14 so the two can't disagree about what a row is.
 *
 * Every row gets a picture: the person it is about (a chat sender, or the
 * member who joined) with a small badge naming the kind of notice, or, where
 * no person is behind it (a task, an event, a bill), a tile in the kind's own
 * hue. A row that mentions the viewer wears the @ badge in the mention chip's
 * fixed gold; it is not tinted (Shawn's pick, 2026-11-11: the list stays
 * flat).
 *
 * Pure: no query. The caller passes the roster it already holds
 * (`useChapterRoster`, cached app-wide), so the notifications path adds no
 * read of its own (#3728).
 */
import { AI_SUGGESTIONS_NOTIFICATION_SCREEN } from "./use-ai-suggestions";
import type { ProfileDoor } from "./profile-records";
import { dayDelta, parseInstantOrBareLocalNoon } from "@repo/formatting";
import type { PressedNotification } from "@repo/observability/identified-posthog";
import {
  COUNCIL_NOTICE_SCREENS,
  isJoinRequestNotice,
  raised,
  RUSH_BOUNTIES_VIEW,
  RUSH_SETTINGS_NOTIFICATION_SCREEN,
  SYSTEM_SENDER_ID,
  withoutObjectReplacement,
  type PointWords,
  type SentNotificationCategory,
  type ShellPlace,
} from "@repo/validation";

/**
 * What a row's badge or tile draws. A chat row is `mention` when it mentions
 * the viewer, whatever conversation it came from; otherwise the conversation's
 * kind, or `chat` for a row written before #4346, which doesn't say.
 */
export type NotificationKind =
  | "mention"
  | "dm"
  | "group"
  | "announcement"
  | "channel"
  | "chat"
  | "join"
  | "tasks"
  | "events"
  | "billing"
  | "points"
  | "service"
  | "reports"
  | "import"
  | "recap"
  | "bid-vote"
  | "recruitment"
  | "suggestions"
  | "council"
  | "role"
  | "other";

/** A kind drawn as a tile: no person is behind the notice. */
export type NotificationTileKind = Exclude<
  NotificationKind,
  "mention" | "dm" | "group" | "announcement" | "channel" | "chat" | "join"
>;

/**
 * The name of each tile's glyph. A name, not a drawing: each UI tree indexes
 * its own glyph set with it (legacy: `NAV_GLYPHS` in `@repo/theme/nav-glyphs`),
 * and its type checker holds the name to a real key there (#6515).
 */
export const NOTIFICATION_TILE_GLYPH = {
  tasks: "tasks",
  events: "events",
  billing: "billing",
  points: "points",
  service: "service",
  reports: "reports",
  import: "folder",
  // The weekly recap push (#4985) opens Activity.
  recap: "activity",
  "bid-vote": "vote",
  recruitment: "recruitment",
  // Frapp answered or built a suggestion (#8869): Frapp's own mark, in gold,
  // not a symbol.
  suggestions: "frapp",
  council: "council",
  // Word to whoever just got a role that keeps an email (#6598).
  role: "roles",
  other: "activity",
} as const satisfies Record<NotificationTileKind, string>;

/** A kind drawn as a person with a badge on their face's corner. */
export type NotificationPersonKind = Exclude<
  NotificationKind,
  NotificationTileKind
>;

/**
 * What a person row's corner badge holds (#4476), read by both clients so a
 * kind wears one badge everywhere: a typed mark, the name of a glyph each
 * UI tree draws from its own set, or the announcement megaphone, which each
 * platform draws itself (the legacy nav set has none). A DM wears Direct
 * messages' own glyph, the place it lives, as a tile wears its screen's.
 */
export type NotificationBadge =
  { mark: string } | { glyph: "direct" | "chat" } | { announcement: true };

export const NOTIFICATION_BADGE: Record<
  NotificationPersonKind,
  NotificationBadge
> = {
  mention: { mark: "@" },
  channel: { mark: "#" },
  join: { mark: "+" },
  announcement: { announcement: true },
  dm: { glyph: "direct" },
  group: { glyph: "chat" },
  chat: { glyph: "chat" },
};

/** What each glyph is drawn with, on both apps. */
const NOTICE_SYMBOLS = {
  tasks: "task",
  events: "event",
  billing: "billing",
  points: "points",
  service: "hours",
  reports: "reports",
  folder: "folder",
  activity: "activity",
  recruitment: "recruitment",
  council: "council",
  roles: "roles",
  vote: "vote",
} as const satisfies Record<
  Exclude<(typeof NOTIFICATION_TILE_GLYPH)[NotificationTileKind], "frapp">,
  string
>;

/**
 * What a kind wears on a person's face (#6672): a typed mark, a symbol, or
 * nothing for a tile kind.
 */
export function notificationBadge(kind: NotificationKind) {
  if (isTileKind(kind)) return null;
  const badge = NOTIFICATION_BADGE[kind];
  if ("mark" in badge) return badge;
  if ("announcement" in badge) return { symbol: "announcement" } as const;
  return {
    symbol: badge.glyph === "direct" ? "messages" : "chat",
  } as const;
}

/**
 * The symbol a notice no person is behind draws (#6672): its tile's, the
 * megaphone for an announcement no member sent, or the bell for any other
 * message no member sent. `null` for one from Frapp, which wears its mark.
 */
export function notificationSymbol(kind: NotificationKind) {
  if (!isTileKind(kind))
    return kind === "announcement" ? "announcement" : "notifications";
  const glyph = NOTIFICATION_TILE_GLYPH[kind];
  return glyph === "frapp" ? null : NOTICE_SYMBOLS[glyph];
}

/**
 * What the badge or tile says to a screen reader, which can't see it: read
 * before the title, so "Mentioned you: Ryan Castellano in #general".
 */
export const NOTIFICATION_KIND_LABEL: Record<NotificationKind, string> = {
  mention: "Mentioned you",
  dm: "Direct message",
  group: "Group message",
  announcement: "Announcement",
  channel: "Channel message",
  chat: "Message",
  join: "Members",
  tasks: "Task",
  events: "Event",
  billing: "Billing",
  points: "Points",
  service: "Service hours",
  reports: "Report",
  import: "Discord import",
  recap: "Weekly recap",
  "bid-vote": "Bid vote",
  recruitment: "Recruitment",
  suggestions: "Suggestion",
  council: "Council",
  role: "Role",
  other: "Notice",
};

/**
 * {@link NOTIFICATION_KIND_LABEL}, with a points notice named in the
 * chapter's own word ("Merits", #7551).
 */
export function notificationKindLabel(
  kind: NotificationKind,
  words: PointWords,
): string {
  return kind === "points"
    ? raised(words.points)
    : NOTIFICATION_KIND_LABEL[kind];
}

/** The fields of a `GET /v1/notifications` row this module reads. */
export interface NotificationRowInput {
  title: string;
  body?: string | null;
  data?: unknown;
}

export interface NotificationLook {
  kind: NotificationKind;
  /**
   * The `users.id` the row is about, whose picture and name colour it wears:
   * `data.senderId` on a chat row, `data.memberUserId` on a join. `null` for
   * a tile. A chat row from the system sender (`SYSTEM_SENDER_ID`: the
   * audit bridge, poll-expiry notices, invite-accept DMs) is a tile too, as no
   * member sent it.
   */
  personId: string | null;
  /**
   * Their name, on a row about a conversation between chapters: names are
   * otherwise looked up in the reader's own roster, which doesn't hold them.
   */
  personName?: string;
  /** Whether the row's message mentioned the viewer. */
  mentioned: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringAt(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

const SCREEN_TILES: Record<string, NotificationTileKind> = {
  tasks: "tasks",
  events: "events",
  billing: "billing",
  points: "points",
  service: "service",
  // Suggested tasks to review (#4313) are task business.
  ai_suggestions: "tasks",
  chat_reports: "reports",
  // Sent until the import went (#8715); the rows stay in the list.
  discord_import: "import",
  // The weekly recap push (#4985).
  activity: "recap",
  bid_vote: "bid-vote",
  // A prospect's reminder or answer, which carries its `candidateId`.
  rush: "recruitment",
  // The sign-ups card's channel to pick again (#8526).
  [RUSH_SETTINGS_NOTIFICATION_SCREEN]: "recruitment",
  // Frapp answered or built a suggestion (#8869).
  suggestions: "suggestions",
  // A chapter joining a council, on either side (#8916).
  [COUNCIL_NOTICE_SCREENS.chapter]: "council",
  [COUNCIL_NOTICE_SCREENS.council]: "council",
  // Word to whoever just got a role that keeps an email (#6598).
  roles: "role",
};

const CHAT_KINDS = new Set(["dm", "group", "announcement", "channel"]);

export function notificationLook(row: NotificationRowInput): NotificationLook {
  const data = isRecord(row.data) ? row.data : {};
  const target = isRecord(data.target) ? data.target : {};
  const screen = stringAt(target, "screen");

  if (screen === "chat") {
    const senderId = stringAt(data, "senderId");
    if (senderId === SYSTEM_SENDER_ID) {
      return { kind: "other", personId: null, mentioned: false };
    }
    // The server's answer only (`data.mentioned`, from the message's resolved
    // `mentions`), never the body re-read: a row written before #4346 doesn't
    // say, so it draws as a plain message.
    const mentioned = data.mentioned === true;
    const chatKind = stringAt(data, "chatKind");
    const kind: NotificationKind = mentioned
      ? "mention"
      : chatKind && CHAT_KINDS.has(chatKind)
        ? (chatKind as NotificationKind)
        : "chat";
    const personName = stringAt(data, "senderName") ?? undefined;
    return { kind, personId: senderId, personName, mentioned };
  }
  if (screen === "members") {
    return {
      kind: "join",
      personId: stringAt(data, "memberUserId"),
      mentioned: false,
    };
  }
  // "<Name> logged 2 service hours" opens Activity, where hours are reviewed,
  // but it is service hours business, not the weekly recap that screen's
  // other rows are.
  if (screen === "activity" && target.view === "hours") {
    return { kind: "service", personId: null, mentioned: false };
  }
  return {
    kind: (screen && SCREEN_TILES[screen]) || "other",
    personId: null,
    mentioned: false,
  };
}

/** Whether a kind is drawn as a tile rather than a person's picture. */
export function isTileKind(
  kind: NotificationKind,
): kind is NotificationTileKind {
  return kind in NOTIFICATION_TILE_GLYPH;
}

/** A row's title as drawn: without U+FFFC, the "OBJ" box (#4346). */
export function notificationTitle(title: string): string {
  return withoutObjectReplacement(title).trim();
}

/**
 * A row's title split around the person's name, so the name can wear their
 * colour and the rest ("in #general", "joined") stays quiet. The server writes
 * the name first ("Ryan in #general", "Owen joined", a DM's bare name) or last
 * ("Announcement from Ryan"), so only those two places are tried: a name found
 * anywhere would colour "Ann" inside "Announcement". `null` when the name is
 * in neither place (no name yet, or one changed since).
 */
export function titleAroundName(
  title: string,
  name: string | null,
): { before: string; name: string; after: string } | null {
  if (!name) return null;
  // A whole word only: "Ann" must not take the start of "Announcement".
  const wordChar = /[\p{L}\p{N}\p{M}_]/u;
  // Nor half an emoji: "Sam 👍" must not take the start of "Sam 👍🏽" (a
  // renamed member, an older title), which would draw a bare skin tone.
  const joins = (text: string) => {
    const code = text.codePointAt(0) ?? 0;
    return (
      code === 0x200d || // zero-width joiner
      code === 0xfe0e ||
      code === 0xfe0f || // text or emoji presentation
      code === 0x20e3 || // keycap
      (code >= 0x1f3fb && code <= 0x1f3ff) || // skin tone
      (code >= 0xe0020 && code <= 0xe007f) // flag tags
    );
  };
  const after = title.slice(name.length);
  if (
    title.startsWith(name) &&
    !wordChar.test(after.charAt(0)) &&
    !joins(after)
  ) {
    return { before: "", name, after };
  }
  const start = title.length - name.length;
  if (
    title.endsWith(name) &&
    !wordChar.test(title.charAt(start - 1)) &&
    title.charAt(start - 1) !== "\u200D" &&
    !joins(name)
  ) {
    return {
      before: title.slice(0, title.length - name.length),
      name,
      after: "",
    };
  }
  return null;
}

/**
 * Where a row falls and what time it shows, on the viewer's own calendar day
 * (#1058): today's rows show a clock time ("4:00 PM"), a row from the last
 * week its weekday ("Monday"), and anything older its date ("August 12"). `null`
 * for a timestamp that doesn't parse, which drops the row on both surfaces.
 */
export function notificationWhen(
  createdAt: string,
  now: Date,
): { isToday: boolean; time: string } | null {
  // Full ISO timestamps pass through; a bare `YYYY-MM-DD` (not what the API
  // writes today) still keeps its calendar day east and west of Greenwich.
  const at = parseInstantOrBareLocalNoon(createdAt);
  if (!at) return null;
  const days = dayDelta(at, now);
  if (days === 0) {
    return {
      isToday: true,
      time: at.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }),
    };
  }
  return {
    isToday: false,
    time:
      days < 7
        ? at.toLocaleDateString(undefined, { weekday: "long" })
        : at.toLocaleDateString(undefined, { month: "long", day: "numeric" }),
  };
}

/** The inbox's Unread / All switch (#3948). */
export type NotificationFilter = "all" | "unread";

/** One entry in the inbox: a row on its own, or a conversation's rows. */
export interface NotificationEntry<Row> {
  /** Stable across refetches: the conversation's key, or the row's id. */
  key: string;
  /** The newest row, which the entry draws and opens. */
  lead: Row;
  /** Every row in the entry, newest first. */
  rows: Row[];
  /** Ids of the entry's unread rows. */
  unreadIds: string[];
}

/**
 * The conversation a row collapses into, or `null` for a row that stands on
 * its own (#3948). Chat rows from one channel are one entry, as Slack's
 * Activity, Discord's Inbox and GroupMe's chat list show one line per
 * conversation; a thread's replies are their own entry, since they open the
 * thread. A row that mentions the viewer stands alone: it addresses them, the
 * way Slack lists each mention and Discord keeps a Mentions tab.
 */
export function notificationSourceKey(data: unknown): string | null {
  if (!isRecord(data)) return null;
  const target = isRecord(data.target) ? data.target : null;
  if (!target || stringAt(target, "screen") !== "chat") return null;
  if (data.mentioned === true) return null;
  // A reaction to the viewer's message (#7559) addresses them, as a mention
  // does, and is not a message: it stands alone, never counted in the
  // conversation's "2 messages".
  if (data.reaction === true) return null;
  if (noticeRequestId({ data })) return null;
  const channelId = stringAt(target, "channelId");
  if (!channelId) return null;
  const threadRootId = stringAt(target, "threadRootId");
  return threadRootId
    ? `chat:${channelId}:thread:${threadRootId}`
    : `chat:${channelId}`;
}

/**
 * Count of unread rows whose target is not chat: the notification half of the
 * number on an app icon (the phone's, and the desktop app's dock or taskbar
 * icon), `spec/behavior/notifications.md` § Badge Count.
 *
 * The chat push worker writes a row (`target.screen: "chat"`) for every chat
 * push it sends, on top of the read-receipt count `useChannelUnreadCounts`
 * returns for the same channel, so adding every unread row to the channel
 * counts would count those messages twice. "Mark all read" still clears chat
 * rows; only the icon's sum leaves them out. A reaction row (#7559) is the
 * exception: it marks no unread message, so it counts. A request between
 * chapters marks none either and is left out all the same: it rings no badge
 * until it is accepted.
 */
export function unreadNonChatNotificationCount(data: unknown): number {
  if (!Array.isArray(data)) return 0;
  return data.filter((row) => {
    if (!isRecord(row) || stringAt(row, "read_at") !== null) return false;
    const data = isRecord(row.data) ? row.data : null;
    const target = data && isRecord(data.target) ? data.target : null;
    // A reaction row (#7559) is no unread message, so no read-receipt count
    // holds it: it counts here.
    if (data?.reaction === true) return true;
    return !target || stringAt(target, "screen") !== "chat";
  }).length;
}

/**
 * The message a chat row is tied to (its `data.messageId`, as a reminder
 * carries it, or the row's own column) and, for a thread reply, its thread's
 * first message. Both `null` for a row tied to none (a bundle, a row written
 * before rows carried the id), which opens the channel at its newest
 * messages, a thread bundle included (`spec/behavior/notifications.md`
 * § Deep Linking).
 */
function notificationMessagePlace(row: {
  data?: unknown;
  chat_message_id?: string | null;
}): { messageId: string | null; threadRootId: string | null } {
  const data = isRecord(row.data) ? row.data : null;
  const tied =
    (data ? stringAt(data, "messageId") : null) ?? row.chat_message_id ?? null;
  if (!tied) return { messageId: null, threadRootId: null };
  const target = data && isRecord(data.target) ? data.target : null;
  return {
    messageId: tied,
    threadRootId: target ? stringAt(target, "threadRootId") : null,
  };
}

/**
 * Where a chat row opens: its conversation, the message in it, and for a
 * thread reply its thread's first message, so the link opens the thread at
 * the reply (`notificationMessagePlace`, #7194). `null` for a row that isn't
 * about a conversation, or names none.
 */
export function notificationChatTarget(row: {
  data?: unknown;
  chat_message_id?: string | null;
}): {
  channelId: string;
  messageId: string | null;
  threadRootId: string | null;
} | null {
  const data = isRecord(row.data) ? row.data : null;
  const target = data && isRecord(data.target) ? data.target : null;
  if (!target || stringAt(target, "screen") !== "chat") return null;
  if (noticeRequestId(row)) return null;
  const channelId = stringAt(target, "channelId");
  return channelId ? { channelId, ...notificationMessagePlace(row) } : null;
}

/** The request between chapters a chat row is about, which is no conversation. */
function noticeRequestId(row: { data?: unknown }): string | null {
  const data = isRecord(row.data) ? row.data : {};
  const target = isRecord(data.target) ? data.target : {};
  return stringAt(target, "screen") === "chat"
    ? stringAt(target, "requestId")
    : null;
}

/**
 * The event, task, open-task posting or suggestion a notification names in `data.target`,
 * or `null` when it names none (or is about chat or another screen). Both
 * web's bell and the phone's notifications screen read it to open the item
 * itself instead of the bare tab (#8376).
 */
export type NotificationItemTarget =
  | { kind: "event"; eventId: string }
  | { kind: "task"; taskId: string }
  | { kind: "posting"; postingId: string }
  | { kind: "suggestion"; suggestionId: string };

export function notificationItemTarget(row: {
  data?: unknown;
}): NotificationItemTarget | null {
  const data = isRecord(row.data) ? row.data : null;
  const target = data && isRecord(data.target) ? data.target : null;
  if (!target) return null;
  const screen = stringAt(target, "screen");
  if (screen === "events") {
    const eventId = stringAt(target, "eventId");
    return eventId ? { kind: "event", eventId } : null;
  }
  if (screen === "tasks") {
    const taskId = stringAt(target, "taskId");
    if (taskId) return { kind: "task", taskId };
    const postingId = stringAt(target, "openTaskId");
    if (postingId) return { kind: "posting", postingId };
  }
  if (screen === "suggestions") {
    const suggestionId = stringAt(target, "suggestionId");
    return suggestionId ? { kind: "suggestion", suggestionId } : null;
  }
  return null;
}

/**
 * The inbox's entries (#3948), shared by the web drawer and mobile s14:
 * `rows` (newest first) narrowed by `filter`, then one entry per conversation
 * (`notificationSourceKey`) and one per other row, in the order of each
 * entry's newest row. Under "unread" only unread rows count.
 */
export function groupNotificationsBySource<
  Row extends { id: string; data?: unknown },
>(
  rows: readonly Row[],
  {
    isUnread,
    filter = "all",
  }: { isUnread: (row: Row) => boolean; filter?: NotificationFilter },
): NotificationEntry<Row>[] {
  const entries: NotificationEntry<Row>[] = [];
  const byKey = new Map<string, NotificationEntry<Row>>();
  for (const row of rows) {
    const unread = isUnread(row);
    if (filter === "unread" && !unread) continue;
    const source = notificationSourceKey(row.data);
    const existing = source ? byKey.get(source) : undefined;
    if (existing) {
      existing.rows.push(row);
      if (unread) existing.unreadIds.push(row.id);
      continue;
    }
    const entry: NotificationEntry<Row> = {
      key: source ?? row.id,
      lead: row,
      rows: [row],
      unreadIds: unread ? [row.id] : [],
    };
    entries.push(entry);
    if (source) byKey.set(source, entry);
  }
  return entries;
}

/**
 * Where a notification leads, by its kind: one of the shell's places, or
 * `null` when it belongs to none of them (a billing notice opens Settings). It
 * is the one rule for both apps, each mapping a place to its own
 * route. The phone reads it (#6447), and web's bell (#6671).
 */
export type NotificationPlace =
  "chat" | "messages" | "directory" | "calendar" | "profile" | "recruitment";

export const NOTIFICATION_PLACE: Record<
  NotificationKind,
  NotificationPlace | null
> = {
  mention: "chat",
  channel: "chat",
  chat: "chat",
  announcement: "chat",
  recap: "chat",
  dm: "messages",
  group: "messages",
  join: "directory",
  tasks: "calendar",
  events: "calendar",
  service: "profile",
  points: "profile",
  "bid-vote": "recruitment",
  recruitment: "recruitment",
  billing: null,
  reports: null,
  import: null,
  suggestions: null,
  council: null,
  // Your roles are on it. Whoever may open the role's own page gets that.
  role: "profile",
  other: null,
};

/**
 * Where a notification leads, finer than its place (3D7, #7439): the place,
 * and the thing in it the notice is about, which each app turns into its
 * own address, from the row itself. A new member's notice opens that member's card
 * (`data.memberUserId`) when the roster holds them; the Directory when it
 * names no one, or someone who isn't a member (the API's "tried to join
 * with your invite" and "asked for a new invite" name the person asking),
 * or the roster isn't known (`isMember` left out). A points notice opens
 * your Profile's Points tab, and your own service hours' notice its Hours
 * tab, on Study when it says what study hours you owe (#8758); an approver's "<Name> logged hours" opens Waiting for review.
 * `null` when the kind has nowhere to go (`NOTIFICATION_PLACE`).
 */
export interface NotificationTarget {
  place: NotificationPlace;
  /** The `users.id` of the member whose page opens. */
  memberUserId: string | null;
  /** The tab of your Profile that opens. */
  profileDoor: ProfileDoor | null;
  /**
   * An approver's "<Name> logged 2 service hours": Settings › Points and
   * hours › Waiting for review, where it is approved (#7897 row 12).
   */
  reviewQueue: boolean;
}

export function notificationTarget(
  row: NotificationRowInput,
  isMember?: (userId: string) => boolean,
): NotificationTarget | null {
  const look = notificationLook(row);
  const place = NOTIFICATION_PLACE[look.kind];
  if (!place) return null;
  const person = look.kind === "join" ? look.personId : null;
  const ownHours = look.kind === "service" && targetScreen(row) === "service";
  return {
    place,
    memberUserId: person && isMember?.(person) ? person : null,
    profileDoor:
      look.kind === "points" ? "points" : ownHours ? ownHoursDoor(row) : null,
    // "<Name> logged 2 service hours" is an approver's notice about someone
    // else's entry: their own Hours tab doesn't hold it, so it opens the
    // review queue.
    reviewQueue: look.kind === "service" && !ownHours,
  };
}

/**
 * A suggested-tasks notice (`ai_suggestions`, #7811): the minutes its tasks
 * came from, when it names them, else `null` for any other source (last
 * year's record among them), which both inboxes open on Calendar's Tasks.
 * `undefined` when the row is not one.
 */
function suggestionsNoticeSource(
  row: Pick<NotificationRowInput, "data">,
): { meetingId: string | null } | undefined {
  const data = isRecord(row.data) ? row.data : {};
  const target = isRecord(data.target) ? data.target : {};
  if (stringAt(target, "screen") !== AI_SUGGESTIONS_NOTIFICATION_SCREEN) {
    return undefined;
  }
  return {
    meetingId:
      stringAt(target, "sourceType") === "meeting"
        ? stringAt(target, "sourceId")
        : null,
  };
}

function ownHoursDoor(row: NotificationRowInput): ProfileDoor {
  const data = isRecord(row.data) ? row.data : {};
  const target = isRecord(data.target) ? data.target : {};
  return stringAt(target, "view") === "study" ? "study" : "service";
}

/**
 * What pressing a notice opens, named rather than addressed: each app turns
 * it into its own route (web's `destinationAddress`, the phone's
 * `notificationPath`).
 */
export type NotificationDestination =
  | {
      /** A conversation, at the message or in the thread it names. */
      to: "chat";
      channelId: string;
      messageId: string | null;
      threadRootId: string | null;
      /**
       * Whether the notice's kind has a place this member's shell draws. A
       * message Frapp itself sent has none.
       */
      inShell: boolean;
    }
  /** The first message of an officer who had to ask, or what it became. */
  | { to: "message-request"; requestId: string }
  /** Chapter › Chat's report queue in Settings (3F10, #7452). */
  | { to: "reports" }
  /** School and council in Settings, or the council's Chapters (#8916). */
  | { to: "school-and-council" }
  | { to: "council-chapters" }
  /** The suggestions board, on the one Frapp answered or built (#8869). */
  | { to: "suggestion"; suggestionId: string }
  /** An event, and the meeting whose minutes the notice is about. */
  | { to: "event"; eventId: string; meetingId?: string }
  | { to: "task"; taskId: string }
  | { to: "posting"; postingId: string }
  /** Minutes: a notice that names no event, or the tasks suggested from them. */
  | { to: "minutes"; meetingId: string; suggested: boolean }
  /** Calendar's Tasks, which lists last year's suggestions. */
  | { to: "tasks" }
  | { to: "member"; userId: string }
  /** The Directory's members, over which who asked to join is (#8757). */
  | { to: "join-requests" }
  | { to: "profile"; door: ProfileDoor }
  /** Waiting for review, in Settings (#7897). */
  | { to: "service-review" }
  /** Recruitment in Settings, at the card channel (#8526). */
  | { to: "card-channel" }
  /** Plan and billing, in Settings (#8877). */
  | { to: "billing" }
  /** A role's page in Settings, where its email is (#6598). */
  | { to: "role"; roleId: string }
  /** A bid vote's own page, which a voter opens with no Recruitment place. */
  | { to: "bid-vote"; voteId: string }
  /** A prospect's page in Recruitment. */
  | { to: "prospect"; candidateId: string }
  /** Recruitment's bounty board, on a claim confirmed or sent back (#9507). */
  | { to: "bounties" }
  | { to: "place"; place: NotificationPlace };

/**
 * Where a notice opens, for web's bell and system notifications and the
 * phone's list (#8376, #7811, #7809): the thing it names, or else the place
 * its kind belongs to (`notificationTarget`), or `null` for nowhere: a kind
 * with no page, or a place this member's shell doesn't have (the chapter
 * turned Calendar off, say). Chat and Profile are every member's, and a bid
 * vote's page opens for whoever was told of it: a member may vote on bids
 * without seeing Recruitment. Without `hasPlace` no place is dropped.
 */
export function notificationDestination(
  row: NotificationRowInput & { chat_message_id?: string | null },
  {
    isMember,
    hasPlace,
  }: {
    isMember?: (userId: string) => boolean;
    hasPlace?: (place: ShellPlace) => boolean;
  } = {},
): NotificationDestination | null {
  const target = notificationTarget(row, isMember);
  const inShell =
    target !== null &&
    (target.place === "chat" ||
      target.place === "profile" ||
      !hasPlace ||
      hasPlace(target.place));
  const requestId = noticeRequestId(row);
  if (requestId) return { to: "message-request", requestId };
  const chat = notificationChatTarget(row);
  if (chat) return { to: "chat", ...chat, inShell };
  if (notificationLook(row).kind === "reports") return { to: "reports" };
  if (targetScreen(row) === "billing") return { to: "billing" };
  const voteId = noticeId(row, "bid_vote", "voteId");
  if (voteId) return { to: "bid-vote", voteId };
  const roleId = noticeId(row, "roles", "roleId");
  if (roleId) return { to: "role", roleId };
  const item = notificationItemTarget(row);
  if (item?.kind === "suggestion") {
    return { to: "suggestion", suggestionId: item.suggestionId };
  }
  const screen = targetScreen(row);
  if (screen === COUNCIL_NOTICE_SCREENS.chapter) {
    return { to: "school-and-council" };
  }
  if (screen === COUNCIL_NOTICE_SCREENS.council) {
    return { to: "council-chapters" };
  }
  if (screen === RUSH_SETTINGS_NOTIFICATION_SCREEN) {
    return { to: "card-channel" };
  }
  if (!target || !inShell) return null;

  // The minutes an `events` notice names (#7809).
  const minutes = noticeId(row, "events", "meetingId");
  if (item?.kind === "event") {
    return {
      to: "event",
      eventId: item.eventId,
      ...(minutes ? { meetingId: minutes } : {}),
    };
  }
  if (item?.kind === "task") return { to: "task", taskId: item.taskId };
  if (item) return { to: "posting", postingId: item.postingId };
  if (minutes) return { to: "minutes", meetingId: minutes, suggested: false };
  const candidateId = noticeId(row, "rush", "candidateId");
  if (candidateId) return { to: "prospect", candidateId };
  if (noticeId(row, "rush", "view") === RUSH_BOUNTIES_VIEW)
    return { to: "bounties" };
  const suggestions = suggestionsNoticeSource(row);
  if (suggestions) {
    return suggestions.meetingId
      ? { to: "minutes", meetingId: suggestions.meetingId, suggested: true }
      : { to: "tasks" };
  }

  if (target.memberUserId) return { to: "member", userId: target.memberUserId };
  if (isRecord(row.data) && isJoinRequestNotice(row.data.target)) {
    return { to: "join-requests" };
  }
  if (target.profileDoor) return { to: "profile", door: target.profileDoor };
  if (target.reviewQueue) return { to: "service-review" };
  return { to: "place", place: target.place };
}

/** The one thing a page shows, where a place shows all of a kind. */
export type NoticeSubject = {
  to:
    | "event"
    | "task"
    | "posting"
    | "minutes"
    | "suggestion"
    | "bid-vote"
    | "prospect";
  id: string;
  /** An event's minutes, which a notice may name without it. */
  meetingIds?: readonly string[];
};

/**
 * Whether a notice is about `subject`, by what pressing it opens: so the page
 * a notice leads to is the page that reads it. One about an event's minutes is
 * about the event too, whose page holds them.
 */
export function isNoticeAbout(
  row: { data?: unknown },
  { to, id, meetingIds = [] }: NoticeSubject,
): boolean {
  const opens = notificationDestination({ title: "", data: row.data });
  switch (opens?.to) {
    case "event":
      return to === "minutes"
        ? opens.meetingId === id
        : to === "event" && opens.eventId === id;
    case "minutes":
      return to === "minutes"
        ? opens.meetingId === id
        : to === "event" && meetingIds.includes(opens.meetingId);
    case "task":
      return to === "task" && opens.taskId === id;
    case "posting":
      return to === "posting" && opens.postingId === id;
    case "suggestion":
      return to === "suggestion" && opens.suggestionId === id;
    case "bid-vote":
      return to === "bid-vote" && opens.voteId === id;
    case "prospect":
      return to === "prospect" && opens.candidateId === id;
    default:
      return false;
  }
}

/**
 * What a notification promises, by the category the API sent it under: the
 * destinations that are right for it. Null promises no screen. A category
 * with no line here doesn't compile, so a new one says what it opens.
 */
export const NOTIFICATION_PROMISES: Readonly<
  Record<
    SentNotificationCategory,
    readonly NotificationDestination["to"][] | null
  >
> = {
  // A report to look at, a recording of the member's own and its minutes, or a
  // role they have now, whose email needs a new password: its page, or for
  // whoever can't open that, their own Profile.
  admin: ["reports", "event", "minutes", "role", "place"],
  announcements: ["chat"],
  billing: ["billing"],
  chat: ["chat", "message-request"],
  // Also the yes to whoever asked to join a council, which opens on its people.
  council: ["school-and-council", "council-chapters", "place"],
  // Like tasks and points, also what Frapp Intelligence suggested of its kind.
  events: ["event", "minutes", "tasks"],
  members: ["member", "join-requests", "place", "prospect"],
  // The member was muted in chat, or no longer is: it names nothing to open.
  moderation: null,
  points: ["profile", "minutes", "tasks"],
  reactions: ["chat"],
  // No screen draws last week's figures.
  recap: null,
  reminder: ["chat", "event", "minutes"],
  rush: ["prospect", "bid-vote", "card-channel", "bounties"],
  service: ["profile", "service-review"],
  suggestions: ["suggestion"],
  // Also a mention of one in chat, and several at once.
  tasks: ["task", "posting", "tasks", "minutes", "chat", "place"],
};

/** Quiet features' (`quiet-features.ts`), whichever category sends the member there. */
const QUIET_DESTINATIONS: ReadonlySet<NotificationDestination["to"]> = new Set([
  "reports",
  "bid-vote",
  "prospect",
  "card-channel",
]);

/**
 * What the recorder is told a pressed notification promised
 * (`notificationPressed`). `screensOf` names the screens that are a
 * destination in the app that asks: the thing itself, not whatever the app
 * opens for it, or nothing could ever be the wrong one. One that says no
 * category promises the destination it names: it was sent before they said
 * it, or is for suggestions of several kinds at once. One about a place this
 * member's shell doesn't have (`placeOff`) promises no screen.
 */
export function notificationPromise(
  row: Pick<NotificationRowInput, "data"> & { placeOff?: boolean },
  destination: NotificationDestination | null,
  screensOf: (destination: NotificationDestination) => readonly string[],
): Pick<PressedNotification, "category" | "promises" | "quiet"> {
  const category = isRecord(row.data) ? stringAt(row.data, "category") : null;
  const right =
    category && Object.hasOwn(NOTIFICATION_PROMISES, category)
      ? NOTIFICATION_PROMISES[category as SentNotificationCategory]
      : destination && [destination.to];
  return {
    category: category ?? "unknown",
    promises: row.placeOff
      ? null
      : right &&
        (destination && right.includes(destination.to)
          ? screensOf(destination)
          : []),
    quiet: destination !== null && QUIET_DESTINATIONS.has(destination.to),
  };
}

/** What a notice about `screen` names in its target, or `null`. */
function noticeId(
  row: Pick<NotificationRowInput, "data">,
  screen: string,
  key: string,
): string | null {
  const data = isRecord(row.data) ? row.data : {};
  const target = isRecord(data.target) ? data.target : {};
  return stringAt(target, "screen") === screen ? stringAt(target, key) : null;
}

function targetScreen(row: NotificationRowInput): string | null {
  const data = isRecord(row.data) ? row.data : {};
  const target = isRecord(data.target) ? data.target : {};
  return stringAt(target, "screen");
}

/**
 * The inbox's two groups: what came today, then everything earlier, each
 * keeping the order it was given (newest first). Both apps' inboxes read it.
 */
export function splitNotificationsByDay<Row extends { created_at: string }>(
  entries: readonly NotificationEntry<Row>[],
  now: Date,
): { today: NotificationEntry<Row>[]; earlier: NotificationEntry<Row>[] } {
  const today: NotificationEntry<Row>[] = [];
  const earlier: NotificationEntry<Row>[] = [];
  for (const entry of entries) {
    const when = notificationWhen(entry.lead.created_at, now);
    (when?.isToday ? today : earlier).push(entry);
  }
  return { today, earlier };
}
