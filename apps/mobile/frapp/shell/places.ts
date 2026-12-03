import type { NotificationPlace } from "@repo/hooks/notification-rows";
import {
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  type NewActionKey,
  type ShellPlace,
} from "@repo/validation";
import type { SymbolName } from "../ui/symbol";

/**
 * The phone shell's one table of where things open (#6447), as web's
 * `PLACE_PATHS` and `SHELL_PAGES` are for web: a tab, a row, a notification
 * and the gate all read a path from here, so none of them types one.
 *
 * Every route is under `/x`, the new tree's prefix
 * (`spec/ui/cutover.md` § Where the new tree lives).
 */
export const TAB_KEYS = ["chat", "calendar", "messages", "profile"] as const;

export type TabKey = (typeof TAB_KEYS)[number];

/** Each tab's route, its name and its symbol, in the boards' order (R10Phones). */
export const TABS: Record<
  TabKey,
  { path: string; label: string; symbol: SymbolName; place: ShellPlace | null }
> = {
  chat: {
    path: "/x/chat",
    label: SHELL_WORDS.chat,
    symbol: "chat",
    place: null,
  },
  calendar: {
    path: "/x/calendar",
    label: SHELL_PLACE_NAMES.calendar,
    symbol: "calendar",
    place: "calendar",
  },
  messages: {
    path: "/x/messages",
    label: SHELL_PLACE_NAMES.messages,
    symbol: "messages",
    place: "messages",
  },
  profile: {
    path: "/x/profile",
    label: SHELL_WORDS.profile,
    symbol: "profile",
    place: null,
  },
};

/** Where the new Frapp opens: Chat, as the boards draw ("What opens first"). */
export const HOME_PATH = TABS.chat.path;

/** Where each of the shell's places opens. Calendar and Messages are tabs. */
export const PLACE_PATHS: Record<ShellPlace, string> = {
  messages: TABS.messages.path,
  calendar: TABS.calendar.path,
  resources: "/x/resources",
  directory: "/x/directory",
  recruitment: "/x/recruitment",
  chapterSettings: "/x/chapter-settings",
};

/** Each place's symbol on the chapter's page. */
export const PLACE_SYMBOLS: Record<ShellPlace, SymbolName> = {
  messages: "messages",
  calendar: "calendar",
  resources: "folder",
  directory: "people",
  recruitment: "invite",
  chapterSettings: "settings",
};

/** The shell's own pushed screens. */
export const SHELL_PATHS = {
  chapter: "/x/chapter",
  search: "/x/search",
  notifications: "/x/notifications",
  ask: "/x/ask",
  settings: "/x/settings",
  whatsNew: "/x/whats-new",
  /** What a tile of the plus sheet opens until its family builds it. */
  newThing: "/x/new",
  gallery: "/x/gallery",
  glassTest: "/x/glass-test",
} as const;

/** Where a notification leads, by the place the shared rule names. */
export const NOTIFICATION_PATHS: Record<NotificationPlace, string> = {
  chat: TABS.chat.path,
  messages: TABS.messages.path,
  directory: PLACE_PATHS.directory,
  calendar: TABS.calendar.path,
  profile: TABS.profile.path,
};

/** A tab's path is opened by going down to the tabs, never pushed over them. */
export function isTabPath(path: string): boolean {
  return TAB_KEYS.some((key) => TABS[key].path === path);
}

/**
 * The routes a council's space does not serve: every page of them reads a
 * chapter route that refuses a council (`hasShellPlace`). The gate sends an
 * account that lands on one to the app's first page.
 */
export const CHAPTER_ONLY_PATHS: readonly string[] = [
  PLACE_PATHS.calendar,
  PLACE_PATHS.resources,
  PLACE_PATHS.recruitment,
];

/** Each quick action's symbol on the plus sheet. */
export const NEW_ACTION_SYMBOLS: Record<NewActionKey, SymbolName> = {
  newMinutes: "minutes",
  search: "search",
  newEvent: "event",
  newTask: "task",
  invite: "invite",
  message: "message",
  hostCheckIn: "checkIn",
  logHours: "hours",
  study: "study",
  upload: "upload",
};
