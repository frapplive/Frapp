import { COUNCIL_SETTINGS_COPY } from "@repo/validation";
import {
  SETTINGS_INDEX,
  SETTINGS_PAGE_VIEWS,
  SETTINGS_SEARCH_COPY,
  isSettingListed,
  searchSettings,
  settingEntryById,
  settingWebPath,
  type SettingEntry,
  type SettingMatch,
  type SettingsArea,
  type SettingsPageId,
  type SettingsPageView,
  type SettingsTabId,
  type SettingsSearchContext,
} from "./settings-search";

/**
 * The new Settings' pages (cutover 3F, #6456; R12Map, R12You, R12Phones):
 * 33 stops become 20, in one list with two groups, User and Chapter. Web
 * draws them in one window and the phone in two lists (Profile › Settings,
 * the chapter's page › Chapter settings), the same pages in the same order
 * under the same words.
 *
 * Every setting in the search index (`settings-search.ts`) names its page
 * here (`home`), and a page is listed for a viewer who can change
 * something on it (Paul's rule 5 on R12: "You see only what you can
 * change") or, since #7900, read it or reach one of its tools (`views`
 * on an entry), where it shows them facts. So the list, the chair who opens straight to their one area
 * (R12Chair) and Search settings all read one rule, `settingsPagesFor`.
 */

export type SettingsPage = {
  id: SettingsPageId;
  area: SettingsArea;
  /** Its address under its group: `/settings/<slug>` or `/settings/chapter/<slug>`. */
  slug: string;
  title: string;
  /**
   * Its cluster in the Chapter group, named by `SETTINGS_CLUSTER_NAMES`: the
   * fourteen Chapter rows read as four short named lists. Until #7573 a bare
   * rule sat between them (R12You), which Paul found hard to scan.
   */
  cluster: number;
  tabs?: readonly { id: SettingsTabId; title: string }[];
};

/**
 * The twenty-one pages, in the list's order (R12You, R12Phones). Appearance
 * joined User in 3F10 (#7452): no board draws it, so it sits after Chat,
 * beside the other choices about how Frapp looks to you (Chat density),
 * as Discord's and Slack's settings keep Appearance among your own.
 * Signed-in devices joined User in Cutover 4.6 (#6564), after Account.
 */
export const SETTINGS_PAGES: readonly SettingsPage[] = [
  {
    id: "notifications",
    area: "personal",
    slug: "notifications",
    title: "Notifications",
    cluster: 0,
  },
  { id: "chat", area: "personal", slug: "chat", title: "Chat", cluster: 0 },
  {
    id: "appearance",
    area: "personal",
    slug: "appearance",
    title: "Appearance",
    cluster: 0,
  },
  {
    id: "linked-apps",
    area: "personal",
    slug: "linked-apps",
    title: "Linked apps",
    cluster: 0,
  },
  {
    id: "intelligence",
    area: "personal",
    slug: "intelligence",
    title: "Frapp Intelligence",
    cluster: 0,
  },
  {
    id: "account",
    area: "personal",
    slug: "account",
    title: "Account",
    cluster: 0,
  },
  {
    // Beside Account (#6564): where a lost phone gets signed out, as
    // Discord's Devices and Google's Your devices sit with your account.
    id: "devices",
    area: "personal",
    slug: "devices",
    title: "Signed-in devices",
    cluster: 0,
  },
  {
    id: "chapter-profile",
    area: "chapter",
    slug: "profile",
    title: "Chapter profile",
    cluster: 0,
  },
  {
    id: "semester",
    area: "chapter",
    slug: "semester",
    title: "Semester",
    cluster: 0,
  },
  {
    id: "billing",
    area: "chapter",
    slug: "billing",
    title: "Plan and billing",
    cluster: 0,
  },
  {
    id: "roles",
    area: "chapter",
    slug: "roles",
    title: "Roles and permissions",
    cluster: 1,
  },
  {
    id: "members",
    area: "chapter",
    slug: "members",
    title: "Members and invites",
    cluster: 1,
  },
  {
    id: "chapter-chat",
    area: "chapter",
    slug: "chat",
    // Named for whose it is beside your own Chat (#7573: Paul couldn't
    // tell the two apart).
    title: "Chapter chat",
    cluster: 2,
    tabs: [
      { id: "chat", title: "Chat" },
      { id: "announcements", title: "Announcements" },
      { id: "polls", title: "Polls" },
    ],
  },
  {
    id: "calendar",
    area: "chapter",
    slug: "calendar",
    title: "Calendar",
    cluster: 2,
    tabs: [
      { id: "events", title: "Events" },
      { id: "tasks", title: "Tasks" },
    ],
  },
  {
    id: "points-and-hours",
    area: "chapter",
    slug: "points",
    title: "Points and hours",
    cluster: 2,
    tabs: [
      { id: "points", title: "Points" },
      { id: "service", title: "Service hours" },
      { id: "study", title: "Study hours" },
    ],
  },
  {
    id: "meetings",
    area: "chapter",
    slug: "meetings",
    title: "Meetings",
    cluster: 2,
  },
  {
    id: "resources",
    area: "chapter",
    slug: "resources",
    title: "Resources",
    cluster: 2,
    tabs: [
      { id: "documents", title: "Documents" },
      { id: "backwork", title: "Backwork" },
    ],
  },
  {
    id: "recruitment",
    area: "chapter",
    slug: "recruitment",
    title: "Recruitment",
    cluster: 2,
  },
  {
    id: "chapter-intelligence",
    area: "chapter",
    slug: "intelligence",
    // Beside your own Frapp Intelligence, as Chapter chat is (#7573).
    title: "Chapter Intelligence",
    cluster: 2,
  },
  { id: "logs", area: "chapter", slug: "logs", title: "Logs", cluster: 3 },
  {
    id: "reports",
    area: "chapter",
    slug: "reports",
    title: "Reports and data",
    cluster: 3,
  },
];

/**
 * The Chapter group's clusters, by `cluster`, each a small heading over its
 * rows (#7573), as Calendly's, Replit's and Descript's settings windows
 * name theirs: never a bare rule.
 */
export const SETTINGS_CLUSTER_NAMES: readonly string[] = [
  "General",
  "People",
  "Features",
  "Records",
];

/** The window's and the lists' own words, the same on web and the phone. */
export const SETTINGS_WINDOW_WORDS = {
  /**
   * The two groups, named for whose they are (Paul, 2026-11-30: User and
   * Chapter; spelled out in #7573, where "User" read as a weak heading).
   * Web's list names the chapter's group by the chapter itself when known.
   */
  groups: { personal: "Your settings", chapter: "Chapter settings" },
  search: SETTINGS_SEARCH_COPY.placeholder,
  none: SETTINGS_SEARCH_COPY.none,
  results: (count: number) => `${count} ${count === 1 ? "result" : "results"}`,
  /** At an address of a page the viewer has nothing on to change. */
  notYours: "Your role can't change anything on this page.",
  loading: "Loading your settings",
  close: "Close settings",
  /** The phone's row for the Terms, the Privacy Policy and the FERPA notice. */
  legal: "Terms and privacy",
} as const;

const BY_ID: ReadonlyMap<SettingsPageId, SettingsPage> = new Map(
  SETTINGS_PAGES.map((page) => [page.id, page]),
);

export function settingsPageById(id: SettingsPageId): SettingsPage {
  return BY_ID.get(id)!;
}

/** A page by its group and address, or `undefined` for one there isn't. */
export function settingsPageBySlug(
  area: SettingsArea,
  slug: string | null | undefined,
): SettingsPage | undefined {
  return SETTINGS_PAGES.find(
    (page) => page.area === area && page.slug === slug,
  );
}

/** A `?view=` value as one of the lists a page opens, or `undefined`. */
export function settingsPageView(
  value: string | string[] | null | undefined,
): SettingsPageView | undefined {
  return typeof value === "string" &&
    (SETTINGS_PAGE_VIEWS as readonly string[]).includes(value)
    ? (value as SettingsPageView)
    : undefined;
}

/**
 * A `?item=` value: which tier, role or group a view opens (3F5, #7447),
 * or which study zone Study zones' map editor opens (`new` for a new one,
 * #7713), beside `?view=`. An id is opaque here; the page finds it or says it's gone.
 */
export function settingsPageItem(
  value: string | string[] | null | undefined,
): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/** The web address of a page, under the `/settings` the shell serves. */
export function settingsPagePath(page: SettingsPage): string {
  return page.area === "chapter"
    ? `/settings/chapter/${page.slug}`
    : `/settings/${page.slug}`;
}

/**
 * What decides which pages a viewer has: the search's context, with the
 * platform drawing them, so web never lists a setting only the phone has
 * (Push notifications) and the reverse falls to the web dashboard as the
 * phone's search does. `council` is a council's space (#5933): on web its
 * Chapter group holds only what a council's routes serve (`council` on an
 * entry, 3H step 3, #7695), its profile, Logs and Roles; the phone has no
 * council settings in the new look (Paul, 2026-12-11: a council is web
 * only), and Find leaves a council's Settings out.
 */
export type SettingsPagesContext = Omit<SettingsSearchContext, "area"> & {
  council?: boolean;
};

function listedHere(entry: SettingEntry, ctx: SettingsPagesContext): boolean {
  if (ctx.council && entry.area === "chapter") {
    if (ctx.platform !== "web" || !entry.council) return false;
  }
  return isSettingListed(entry, ctx);
}

/**
 * The pages built in the new look, each step of 3F adding its own (#6456),
 * all twenty since 3F10 (#7452), and Signed-in devices since 4.6
 * (#6564). Web's window (`BUILT_PAGE_VIEWS`) and the
 * phone's page screen (`BUILT_PAGE_SCREENS`) each hold a view per id here,
 * their specs hold them to it, and the registry test holds it to the
 * list. A page missing from here has no view: web's window assumes one,
 * and the phone shows its no-page screen. Until #7573 an unbuilt page
 * listed its settings instead; that list is gone with the last of them.
 */
export const BUILT_SETTINGS_PAGES: readonly SettingsPageId[] = [
  // 3F2 (#7444): Notifications and Chat, under User.
  "notifications",
  "chat",
  // 3F3 (#7445): Linked apps, Frapp Intelligence and Account, under User.
  "linked-apps",
  "intelligence",
  "account",
  // 3F4 (#7446): Chapter profile and Semester.
  "chapter-profile",
  "semester",
  // 3F5 (#7447): Roles and permissions.
  "roles",
  // 3F6 (#7448): Members and invites.
  "members",
  // 3F7 (#7449): the feature pages' frame, and Chapter › Chat.
  "chapter-chat",
  // 3F8 (#7450): Calendar, Meetings and Resources.
  "calendar",
  "meetings",
  "resources",
  // 3F9 (#7451): Points and hours, Recruitment, chapter Frapp Intelligence.
  "points-and-hours",
  "recruitment",
  "chapter-intelligence",
  // 3F10 (#7452): Plan and billing, Logs, Reports and data, and Appearance,
  // moved into the window.
  "billing",
  "logs",
  "reports",
  "appearance",
  // Cutover 4.6 (#6564): Signed-in devices, under User.
  "devices",
];

export function isSettingsPageBuilt(id: SettingsPageId): boolean {
  return BUILT_SETTINGS_PAGES.includes(id);
}

/**
 * Where a setting opens from the new tree on web: its page in Settings once
 * that page is built, else today's page lit at it (`settingWebPath`). The
 * window's search and Find open a setting here.
 */
export function settingNewWebPath(entry: SettingEntry): string | null {
  if (isSettingsPageBuilt(entry.home.page)) {
    const path = settingsPagePath(settingsPageById(entry.home.page));
    // A feature page's setting opens on its tab, and one that is a list
    // the page opens lands on the list, its way back naming the tab.
    const query = new URLSearchParams();
    if (entry.home.tab) query.set("tab", entry.home.tab);
    if (entry.home.view) query.set("view", entry.home.view);
    const search = query.toString();
    return search ? `${path}?${search}` : path;
  }
  return settingWebPath(entry);
}

/**
 * Points and hours' Waiting for review on web (#7897 row 12), where an
 * approver's "<Name> logged 2 service hours" notice opens.
 */
export function serviceReviewWebPath(): string {
  const entry = settingEntryById("service-review");
  return (entry && settingNewWebPath(entry)) ?? "/settings";
}

/** The settings on a page this viewer can change or read, in the index's order. */
export function settingsOnPage(
  id: SettingsPageId,
  ctx: SettingsPagesContext,
): SettingEntry[] {
  return SETTINGS_INDEX.filter(
    (entry) => entry.home.page === id && listedHere(entry, ctx),
  );
}

/**
 * The pages this viewer has, in the list's order: each one holding at least
 * one setting they can change or read (#7900). A member has the seven under User, a chair
 * those and their own area, an exec all twenty-one (R12Member, R12Chair).
 */
export function settingsPagesFor(ctx: SettingsPagesContext): SettingsPage[] {
  const listed = new Set(
    SETTINGS_INDEX.filter((entry) => listedHere(entry, ctx)).map(
      (entry) => entry.home.page,
    ),
  );
  return SETTINGS_PAGES.filter((page) => listed.has(page.id)).map((page) =>
    ctx.council ? { ...page, title: settingsPageTitle(page, ctx) } : page,
  );
}

/**
 * A page's name for this viewer: a council's profile is the council's, by
 * name, as today's Council settings has it (#7695). The list, the window's
 * title and search's hints all read it here.
 */
export function settingsPageTitle(
  page: SettingsPage,
  ctx?: Pick<SettingsPagesContext, "council">,
): string {
  return ctx?.council && page.id === "chapter-profile"
    ? COUNCIL_SETTINGS_COPY.profile
    : page.title;
}

/** The Chapter group's pages of a viewer's list. */
export function chapterSettingsPages(
  pages: readonly SettingsPage[],
): SettingsPage[] {
  return pages.filter((page) => page.area === "chapter");
}

/** "Points and hours · Service hours": where a setting lives, as the list names it. */
export function settingHomeHint(
  entry: SettingEntry,
  ctx?: Pick<SettingsPagesContext, "council">,
): string {
  const page = settingsPageById(entry.home.page);
  const title = settingsPageTitle(page, ctx);
  const tab = page.tabs?.find((candidate) => candidate.id === entry.home.tab);
  return tab ? `${title} · ${tab.title}` : title;
}

/**
 * Settings search's matches named by where they live in the new Settings
 * (`settingHomeHint`): the window's and the lists' search, web's Find and
 * the phone's Search all read their hint from here.
 */
export function withHomeHints(
  matches: readonly SettingMatch[],
  ctx?: Pick<SettingsPagesContext, "council">,
): SettingMatch[] {
  return matches.map((match) => ({
    ...match,
    hint: settingHomeHint(match.entry, ctx),
  }));
}

/** How many matches Search settings shows, as `searchSettings` cuts them. */
const SETTINGS_SEARCH_LIMIT = 12;

/** A search's matches under the two groups' names, an empty group left out. */
export type SettingsMatchGroup = {
  area: SettingsArea;
  matches: SettingMatch[];
};

/**
 * Search settings in the window and the lists (R12Search): the matches,
 * best first, under User and Chapter, each with where it lives.
 */
export function searchSettingsPages(
  query: string,
  ctx: SettingsPagesContext,
): SettingsMatchGroup[] {
  // Filtered before the cut, so a council's leftover chapter matches never
  // take the places its own would have had.
  const matches = withHomeHints(
    searchSettings(query, ctx, Number.POSITIVE_INFINITY)
      .filter((match) => listedHere(match.entry, ctx))
      .slice(0, SETTINGS_SEARCH_LIMIT),
    ctx,
  );
  return (["personal", "chapter"] as const)
    .map((area) => ({
      area,
      matches: matches.filter((match) => match.entry.area === area),
    }))
    .filter((group) => group.matches.length > 0);
}

/** How many matches a search's groups hold: the window's title. */
export function settingsMatchCount(
  groups: readonly SettingsMatchGroup[],
): number {
  return groups.reduce((sum, group) => sum + group.matches.length, 0);
}

/** Where the Settings window is, as its address names it. */
export type SettingsAddress = {
  area: SettingsArea;
  /** The page's address in its group; without one, the group's first page. */
  slug?: string;
  view?: SettingsPageView;
  item?: string;
};

/**
 * Where an address puts the Settings window, or `undefined` for an address
 * outside it (#7605). The window moves between its pages with the History
 * API, so the server page's props stay at the page it first opened on, and
 * the window reads where it is from here: `/settings[/<slug>]` under User,
 * `/settings/chapter[/<slug>]` under Chapter, with `?view=` (and `?item=`
 * on a Chapter page), as the five server routes read them.
 * The browser shows the real address, not the `/x` one the preview rewrite
 * serves (proved on a build, #7605), but both read the same.
 */
export function settingsAddress(
  pathname: string,
  search: string | URLSearchParams = "",
): SettingsAddress | undefined {
  const path = pathname.startsWith("/x/") ? pathname.slice(2) : pathname;
  const parts = path.split("/").filter(Boolean);
  if (parts[0] !== "settings" || parts.length > 3) return undefined;
  const chapter = parts[1] === "chapter";
  if (!chapter && parts.length > 2) return undefined;
  const area: SettingsArea = chapter ? "chapter" : "personal";
  const slug = chapter ? parts[2] : parts[1];
  const query =
    typeof search === "string" ? new URLSearchParams(search) : search;
  return {
    area,
    ...(slug ? { slug: decodeURIComponent(slug) } : {}),
    view: settingsPageView(query.get("view")),
    // Only a Chapter page opens a tier, role or group, as its route reads.
    item: chapter ? settingsPageItem(query.get("item")) : undefined,
  };
}

/** Whether an address is one of the Settings window's (`settingsAddress`). */
export function isSettingsPath(pathname: string): boolean {
  return settingsAddress(pathname) !== undefined;
}
