import { isModuleEnabled } from "./module-enablement";
import { can, canAll, canAny, canCreateChannel } from "./permissions";
import type { TenantKind } from "./tenant-slug";

/**
 * The places the new shell leads to, and who sees each (#6447).
 *
 * Web's sidebar and the phone's chapter page lead to the same places under
 * different doors (Paul, 2026-11-30: on web Messages, Calendar and Resources
 * are rows and More holds the Directory and Recruitment; on the phone the
 * Directory, Resources and Recruitment are on the chapter's page with
 * Chapter settings and Switch chapter). Which of them a member has is one
 * rule, here, so neither app shows a door the other hides (P6) and neither
 * shows one that opens on a refusal (P1.4): a place a member can never use
 * is not drawn.
 *
 * Each gate is the one the current app's navigation applies to the same
 * page (`apps/web/components/layout/nav-config.ts`), which follows what the
 * API checks on the page's own reads.
 */
export const SHELL_PLACES = [
  "messages",
  "calendar",
  "resources",
  "directory",
  "recruitment",
  "chapterSettings",
] as const;

export type ShellPlace = (typeof SHELL_PLACES)[number];

/** Each place's name, the same word on both apps. */
export const SHELL_PLACE_NAMES: Record<ShellPlace, string> = {
  messages: "Messages",
  calendar: "Calendar",
  resources: "Resources",
  directory: "Directory",
  recruitment: "Recruitment",
  chapterSettings: "Chapter settings",
};

/** The shell's own words, the same on both apps. */
export const SHELL_WORDS = {
  /** The web sidebar's fold over the Directory and Recruitment. */
  more: "More",
  switchChapter: "Switch chapter",
  new: "New",
  search: "Search",
  notifications: "Notifications",
  profile: "Profile",
  settings: "Settings",
  whatsNew: "What's new",
  signOut: "Sign out",
  /** The phone's tab for channels; web has the channel list in its place. */
  chat: "Chat",
} as const;

export type ShellAccess = {
  /** The member's permissions in the open chapter. */
  permissions: readonly string[] | null | undefined;
  /** The chapter's `enabled_modules`, once read. Unread counts as on. */
  enabledModules: Record<string, boolean> | null | undefined;
  /** A chapter's space, or a council's (#5933). Unknown reads as a chapter. */
  kind?: TenantKind;
};

/**
 * Whether a member may open Chapter settings: they hold something one of
 * its pages needs. The phone's rule today (`chapterSettingsAccess`): the
 * chapter's own configuration, its roles, or making a channel. Settings'
 * own stage (3F, #6456) rebuilds those pages as seven and owns making this
 * exact for them.
 */
export function mayOpenChapterSettings(
  permissions: readonly string[] | null | undefined,
): boolean {
  return (
    canAny(["chapter-config:view", "roles:manage"], permissions) ||
    canCreateChannel(permissions)
  );
}

/** Whether this member has this place, in this space. */
export function hasShellPlace(place: ShellPlace, access: ShellAccess): boolean {
  const { permissions, enabledModules } = access;
  const on = (key: string) => isModuleEnabled(enabledModules, key);
  const council = access.kind === "council";
  switch (place) {
    case "messages":
      return true;
    case "calendar":
      // A council has no events: every calendar read is a chapter route.
      return !council && on("events");
    case "resources":
      // Documents, with minutes filed inside, or Backwork for those who
      // may add to it (#5949).
      return (
        !council &&
        (on("documents") ||
          on("meetings") ||
          (on("backwork") &&
            canAny(["backwork:upload", "backwork:admin"], permissions)))
      );
    case "directory":
      return can("members:view", permissions);
    case "recruitment":
      return (
        !council &&
        on("rush") &&
        canAll(["members:view", "rush:view"], permissions)
      );
    case "chapterSettings":
      return mayOpenChapterSettings(permissions);
  }
}

/** The places this member has, in the shell's order. */
export function shellPlaces(access: ShellAccess): ShellPlace[] {
  return SHELL_PLACES.filter((place) => hasShellPlace(place, access));
}

/**
 * The notifications panel's own words (R10Bell, R15Shell), the same on web's
 * bell and the phone's page. What a row says comes from the notification
 * itself.
 */
export const NOTIFICATIONS_WORDS = {
  title: "Notifications",
  all: "All",
  unread: "Unread",
  markAllRead: "Mark all read",
  today: "Today",
  earlier: "Earlier",
  /** Unread, with nothing unread: the way back to everything. */
  nothingUnread: "Nothing unread",
  showAll: "Show all",
  /** Someone new, with nothing at all yet: what will land here. */
  nothingYet: "Nothing yet",
  nothingYetLine: "Mentions, approvals and reminders show up here",
  failed: "Your notifications didn't load",
  loading: "Loading your notifications",
} as const;

/** "Notifications, 3 unread", for the bell's own name. */
export function notificationsLabel(unread: number): string {
  return unread > 0
    ? `${NOTIFICATIONS_WORDS.title}, ${unread} unread`
    : NOTIFICATIONS_WORDS.title;
}

/**
 * Search's own words (R10Find, R10FindTyped, R15Shell). A miss repeats the
 * word and says what was looked through, and gives no advice.
 */
export const SEARCH_WORDS = {
  all: "All",
  channels: "Channels",
  messages: "Messages",
  people: "People",
  events: "Events",
  recent: "Recent",
  unread: "Unread",
  failed: "Search didn't finish",
  searching: "Searching",
} as const;

/** "Search Northfield": the field names what it searches. */
export function searchPlaceholder(
  chapterName: string | null | undefined,
): string {
  const name = chapterName?.trim();
  return name ? `Search ${name}` : "Search";
}

/** 'Nothing for "banquet"'. */
export function nothingForLine(query: string): string {
  return `Nothing for "${query.trim()}"`;
}

/** What a miss says it looked through: "Looked in messages, people and events". */
export function lookedInLine(kinds: readonly string[]): string {
  const names = kinds.map((kind) => kind.toLowerCase());
  if (names.length === 0) return "";
  const last = names[names.length - 1];
  return names.length === 1
    ? `Looked in ${last}`
    : `Looked in ${names.slice(0, -1).join(", ")} and ${last}`;
}

/** "3 new", on an unread channel in search. */
export function newCountLabel(count: number): string {
  return `${count > 99 ? "99+" : count} new`;
}
