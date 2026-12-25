import { ASK_COPY } from "./ask";
import { isModuleEnabled } from "./module-enablement";
import { PHOTOS_COPY } from "./photo-albums";
import { can, canAll, canAny, canCreateChannel } from "./permissions";
import type { RecruitmentModel } from "./council";
import type { TenantKind } from "./tenant-slug";

/**
 * The places the new shell leads to, and who sees each (#6447).
 *
 * Web's sidebar and the phone's chapter page lead to the same places under
 * different doors (Paul, 2026-11-30: on web Messages, Calendar and Resources
 * are rows and More holds the Directory and Recruitment; on the phone the
 * Directory, Resources and Recruitment are on the chapter's page with
 * Chapter settings and Switch chapter). Photos joins More on web and the
 * chapter's page on the phone (Paul, 2026-12-11, the 3H sheet; #7694). Which of them a member has is one
 * rule, here, so neither app shows a door the other hides and neither
 * shows one that opens on a refusal: a place a member can never use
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
  "photos",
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
  photos: PHOTOS_COPY.title,
  chapterSettings: "Chapter settings",
};

/** The shell's own words, the same on both apps. */
export const SHELL_WORDS = {
  /** Web's first Tab: past the sidebar to the page. */
  skipToContent: "Skip to content",
  /** The web sidebar's fold over the Directory and Recruitment. */
  more: "More",
  switchChapter: "Switch chapter",
  new: "New",
  /** New, for a member who can start none of its things. */
  nothingToStart: "Nothing to start",
  search: "Search",
  notifications: "Notifications",
  profile: "Profile",
  settings: "Settings",
  /** Your own look: the page that holds corners and spacing (#6720). */
  appearance: "Appearance",
  whatsNew: "What's new",
  /** The officer setup checklist (#6563); its page says the chapter's name. */
  setup: "Setup",
  signOut: "Sign out",
  /** The phone's tab for channels; web has the channel list in its place. */
  chat: "Chat",
  /** The assistant's name, on its page and its doors. */
  ask: ASK_COPY.name,
  /** Backwork's bulk upload (3C13, #7305; board P3HBackworkUpload). */
  uploadBackwork: "Upload backwork",
} as const;

/**
 * What a screen reader says after a tab or sidebar row that wears a count
 * (#8300): "Chat, 3 pings". The number on screen is the count itself.
 */
export const TAB_COUNT_WORDS = {
  pings: (count: number) => `${count} ${count === 1 ? "ping" : "pings"}`,
  due: (count: number) => `${count} due`,
  new: (count: number) => `${count} new`,
} as const;

/**
 * What's new opening by itself in the new Frapp: its title and its one way
 * to the full list, the same words in web's dialog and the phone's sheet.
 */
export const WHATS_NEW_HOST_WORDS = {
  title: SHELL_WORDS.whatsNew,
  seeAll: "See all updates",
} as const;

/**
 * The What's new page (web) and screen (phone), 3H (#7693; boards
 * P3HWhatsNew, P3HPhoneWhatsNew): its search's placeholder, counting the
 * changes it covers.
 */
export const WHATS_NEW_PAGE_WORDS = {
  title: SHELL_WORDS.whatsNew,
  search: (count: number) => `Search ${count} changes`,
} as const;

/**
 * The new Frapp's error page and screen (#6447; 3H #7693, boards P3HError
 * and P3HPhoneError): the same words on web and the phone, so a failure
 * reads one way on both. `offline` and `reload` are web's stale-chunk case.
 */
export const FRAPP_ERROR_WORDS = {
  label: "Something went wrong",
  broke: "Something broke on our side",
  brokeLine: "The error has been reported. Trying again usually clears it.",
  offline: "This page couldn't load",
  offlineLine: "You're offline. Try again once you're back.",
  reload: "Reload",
} as const;

/**
 * A page or screen of the new Frapp on its way (3H, #7693): what a screen
 * reader hears over its still shape, naming the page when it is known.
 */
export const LOADING_WORDS = {
  label: "Loading",
  page: (title: string) => `Loading ${title}`,
} as const;

/**
 * The new Frapp's page for an address it has no page at (3H, #7693; boards
 * P3HNotFound, P3HPhoneNotFound): one line and the one way on, to where the
 * app opens. Web says page and the phone says screen, as each app speaks.
 */
export const NOT_FOUND_WORDS = {
  title: "Page not found",
  phoneTitle: "Not found",
  line: "This page doesn't exist, or it moved.",
  phoneLine: "This screen doesn't exist, or it moved.",
  goHome: "Go to Messages",
  phoneGoHome: "Go to Chat",
} as const;

export type ShellAccess = {
  /** The member's permissions in the open chapter. */
  permissions: readonly string[] | null | undefined;
  /** The chapter's `enabled_modules`, once read. Unread counts as on. */
  enabledModules: Record<string, boolean> | null | undefined;
  /** A chapter's space, or a council's (#5933). Unknown reads as a chapter. */
  kind?: TenantKind;
  /** A council's recruitment model, once read. Unread counts as running one. */
  recruitmentModel?: RecruitmentModel | null;
  /** The chapter isn't paying: everything outside chat is read only (#8877). */
  chatOnly?: boolean;
};

/**
 * Whether a member may open Chapter settings: they hold something one of
 * its pages needs. The phone's rule today (`chapterSettingsAccess`): the
 * chapter's own configuration, its roles, or making a channel. The exact
 * rule, a Chapter page holding a setting they can change, is the Settings
 * window's (`settingsPagesFor` in `@repo/hooks`, 3F, #6456), which reads the
 * settings index this package can't; the chapter's door on both apps reads
 * that one. This stays the shell's cheap first guess.
 */
export function mayOpenChapterSettings(
  permissions: readonly string[] | null | undefined,
): boolean {
  return (
    canAny(["chapter-config:view", "roles:manage"], permissions) ||
    canCreateChannel(permissions)
  );
}

/**
 * What the sections over the channel list may read (#8304, #8301): events
 * for Now and Up next, and the member's tasks for Needs you. Each needs its
 * own module on, and a council has neither.
 */
export function channelsHomeReads({ enabledModules, kind }: ShellAccess): {
  events: boolean;
  tasks: boolean;
} {
  const has = (key: string) =>
    kind !== "council" && isModuleEnabled(enabledModules, key);
  return { events: has("events"), tasks: has("tasks") };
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
      // A council's Calendar is its own page (`hasCouncilCalendar`).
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
    case "photos":
      // The chapter's albums (#6263, 3H #7694): every member reads and adds
      // (`members:view`, which every tier holds), with no module. A council
      // has none: every album read is a chapter route.
      return !council && can("members:view", permissions);
    case "chapterSettings":
      return mayOpenChapterSettings(permissions);
  }
}

/**
 * Whether a council's Chapters is drawn (3H step 3, #7695): web's sidebar
 * row, and the council's page's first row on the phone (#8307; Paul,
 * 2026-12-18, "yes" to bringing it to the phone). A council's space, for a
 * member who reads its chapters (`members:view`, which
 * `GET /v1/council/chapters` checks). Not a `ShellPlace`: a chapter has
 * none.
 */
export function hasCouncilChapters(access: ShellAccess): boolean {
  return access.kind === "council" && can("members:view", access.permissions);
}

/**
 * Whether a council's Calendar (#8909) is drawn and read: its own events, not
 * a chapter's `calendar` place. Everyone in the council reads it
 * (`members:view`, which `GET /v1/council/events` checks).
 */
export function hasCouncilCalendar(access: ShellAccess): boolean {
  return access.kind === "council" && can("members:view", access.permissions);
}

/** Who makes a council's events, opens check-in and reads the names. */
export function canManageCouncilCalendar(access: ShellAccess): boolean {
  return (
    hasCouncilCalendar(access) &&
    can("council:calendar_manage", access.permissions)
  );
}

/**
 * Whether a council's Recruitment, its master list (#8788), is drawn and
 * read: a row beside its Chapters on both apps. A council's space, for an
 * officer who holds `council:recruitment_view`, which
 * `GET /v1/council/recruitment/pnms` checks, and only where the council runs
 * recruitment at all: a Council admin holds every key under any model.
 */
export function hasCouncilRecruitment(access: ShellAccess): boolean {
  return (
    access.kind === "council" &&
    access.recruitmentModel !== "none" &&
    can("council:recruitment_view", access.permissions)
  );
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
  markAllReadFailed: "Couldn't mark all read.",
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
  settings: "Settings",
  documents: "Documents",
  recent: "Recent",
  unread: "Unread",
  failed: "Search didn't finish",
  /** Under `failed`, over a search that ran out of time with some of it found. */
  someMissing: "Some results may be missing.",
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

/*
 * From here down the phone's shell reads these words (#6447), and web's
 * shell reads the ones it also says (#6671).
 */

/** The gate in front of every page, when a read it depends on fails. */
export const APP_GATE_WORDS = {
  failedLabel: "Frapp",
  failedTitle: "Frapp didn't load",
} as const;

/**
 * The gate's own page for a member whose roles grant nothing, where the app
 * has no such page to hand them to (the phone; #6447). A fact and one way to
 * look again, no instructions.
 */
export const NO_ACCESS_WORDS = {
  title: "No access yet",
  line: "Your chapter hasn't given you a role.",
  again: "Check again",
} as const;

/** Said when Switch chapter couldn't open the chapter picked. */
export const SWITCH_CHAPTER_FAILED = "That chapter didn't open.";

/** "Ask Frapp Intelligence about "banquet"", the row a search always ends on. */
export function askAboutLabel(query: string): string {
  return `Ask ${ASK_COPY.name} about "${query.trim()}"`;
}

/**
 * The names of the test screens a build for development lists in Profile's
 * gear (the component gallery and the glass test).
 */
export const PREVIEW_WORDS = {
  gallery: "Gallery",
  glassTest: "Glass test",
} as const;

/**
 * Corners and spacing, a member's own setting (#6720), the same words on
 * web, the desktop app and the phone.
 */
export const SHAPE_WORDS = {
  title: "Density",
  /**
   * The stored names are the corner sets' (#6720), so a member's pick
   * carries over by position (#7947): Soft is Comfortable.
   */
  sets: {
    soft: "Comfortable",
    balanced: "Standard",
    crisp: "Compact",
  },
  /**
   * A set's line under its name, beside its drawing. What it looks like in
   * plain words: a member doesn't read a token's number.
   */
  lines: {
    soft: "The most room",
    balanced: "A little tighter",
    crisp: "The most on screen",
  },
  /** On the phone, under the sets: what a pick there does. */
  restarts: "Frapp restarts to show a new pick.",
  /** The phone saved the pick but couldn't start itself again. */
  restartYourself: "Saved. Close Frapp and open it again to see it.",
  /** The pick didn't reach the account. */
  notSaved: "That didn't save.",
} as const;

/**
 * The phone's plus sheet (R10Phones, "The plus"): the line that starts a
 * thread with Frapp Intelligence, above the things a member starts most.
 */
export const PLUS_SHEET_WORDS = {
  title: SHELL_WORDS.new,
} as const;

/** The chapter's page on the phone, for a screen reader: "Northfield, the chapter's page". */
export function chapterPageLabel(name: string | null | undefined): string {
  const shown = name?.trim();
  return shown ? `${shown}, the chapter's page` : "The chapter's page";
}
