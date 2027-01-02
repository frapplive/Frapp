import {
  COUNCIL_SETTINGS_COPY,
  SHELL_WORDS,
  STORE_REVIEW_URLS,
  type NativePlatform,
} from "@repo/validation";
import {
  SETTINGS_INDEX,
  SETTINGS_PAGE_VIEWS,
  SETTINGS_SEARCH_COPY,
  isSettingListed,
  normalizeSettingText,
  scoreSetting,
  scoreWords,
  searchSettings,
  settingWebPath,
  type SettingEntry,
  type SettingHome,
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
 * the Chapter tab › Chapter settings), the same pages in the same order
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
  /** Its symbol on every list row and search result, the same on web and the phone. */
  symbol: SettingsPageSymbol;
  /**
   * Other words a member reaches it by, so search finds the page itself
   * (Paul, 2026-12-19: "dark" and "invite" found nothing).
   */
  keywords: readonly string[];
  tabs?: readonly { id: SettingsTabId; title: string }[];
};

/**
 * The symbols the pages draw (`@repo/theme`'s `SYMBOLS`; each app's
 * `Symbol` type-checks the name). Spelled here because hooks don't read the
 * theme, the way Microsoft Outlook's and Discord's settings lists give every
 * row its own symbol.
 */
type SettingsPageSymbol =
  | "notifications"
  | "chat"
  | "appearance"
  | "link"
  | "thread"
  | "profile"
  | "phoneApp"
  | "home"
  | "remindAt"
  | "billing"
  | "roles"
  | "people"
  | "calendar"
  | "points"
  | "minutes"
  | "folder"
  | "recruitment"
  | "records"
  | "reports"
  | "news"
  | "rate"
  | "document";

/** The Chapter pages whose settings are all outside chat (#8877). */
const CHAT_ONLY_LOCKED_PAGES: ReadonlySet<SettingsPageId> = new Set([
  "chapter-profile",
  "semester",
  "calendar",
  "points-and-hours",
  "meetings",
  "resources",
  "recruitment",
]);

/**
 * Whether a chat only chapter can read this page and change nothing on it,
 * so it opens on the "Read only" row. Members, Roles and Chapter chat still
 * work, but for the two lists under Members.
 */
export function settingsPageLocks(
  page: SettingsPageId,
  view?: SettingsPageView,
): boolean {
  return (
    CHAT_ONLY_LOCKED_PAGES.has(page) ||
    (page === "members" && (view === "fields" || view === "classes"))
  );
}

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
    symbol: "notifications",
    keywords: ["alerts", "push", "mute", "sounds", "quiet"],
  },
  {
    id: "chat",
    area: "personal",
    slug: "chat",
    title: "Chat",
    cluster: 0,
    symbol: "chat",
    keywords: [
      "messages",
      "read receipts",
      "blocked",
      "block",
      "gifs",
      "density",
    ],
  },
  {
    id: "appearance",
    area: "personal",
    slug: "appearance",
    title: "Appearance",
    cluster: 0,
    symbol: "appearance",
    keywords: [
      "dark",
      "light",
      "theme",
      "mode",
      "display",
      "look",
      "font",
      "text size",
      "density",
    ],
  },
  {
    id: "linked-apps",
    area: "personal",
    slug: "linked-apps",
    title: "Linked apps",
    cluster: 0,
    symbol: "link",
    keywords: [
      "google",
      "drive",
      "calendar sync",
      "connect",
      "integrations",
      "apps",
      "ai apps",
    ],
  },
  {
    id: "intelligence",
    area: "personal",
    slug: "intelligence",
    title: "Frapp Intelligence",
    cluster: 0,
    symbol: "thread",
    keywords: ["ai", "assistant", "ask", "threads", "history"],
  },
  {
    id: "account",
    area: "personal",
    slug: "account",
    title: "Account",
    cluster: 0,
    symbol: "profile",
    keywords: [
      "email",
      "password",
      "sign in",
      "sign out",
      "log out",
      "delete account",
    ],
  },
  {
    // Beside Account (#6564): where a lost phone gets signed out, as
    // Discord's Devices and Google's Your devices sit with your account.
    id: "devices",
    area: "personal",
    slug: "devices",
    title: "Signed-in devices",
    cluster: 0,
    symbol: "phoneApp",
    keywords: ["sessions", "phones", "logged in", "sign out everywhere"],
  },
  {
    id: "chapter-profile",
    area: "chapter",
    slug: "profile",
    title: "Chapter profile",
    cluster: 0,
    symbol: "home",
    keywords: [
      "chapter name",
      "logo",
      "colors",
      "accent",
      "letters",
      "school",
      "about",
    ],
  },
  {
    id: "semester",
    area: "chapter",
    slug: "semester",
    title: "Semester",
    cluster: 0,
    symbol: "remindAt",
    keywords: ["new semester", "academic year", "dates"],
  },
  {
    id: "billing",
    area: "chapter",
    slug: "billing",
    title: "Plan and billing",
    cluster: 0,
    symbol: "billing",
    keywords: ["plan", "subscription", "payment", "upgrade", "pricing"],
  },
  {
    id: "roles",
    area: "chapter",
    slug: "roles",
    title: "Roles and permissions",
    cluster: 1,
    symbol: "roles",
    keywords: [
      "permissions",
      "officers",
      "admin",
      "positions",
      "exec",
      "tiers",
    ],
  },
  {
    id: "members",
    area: "chapter",
    slug: "members",
    title: "Members and invites",
    cluster: 1,
    symbol: "people",
    keywords: [
      "invite",
      "invites",
      "join link",
      "roster",
      "new members",
      "pledge class",
      "member fields",
    ],
  },
  {
    id: "chapter-chat",
    area: "chapter",
    slug: "chat",
    // Named for whose it is beside your own Chat (#7573: Paul couldn't
    // tell the two apart).
    title: "Chapter chat",
    cluster: 2,
    symbol: "chat",
    keywords: ["channels", "announcements", "polls"],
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
    symbol: "calendar",
    keywords: ["events", "tasks", "rsvp", "attendance", "event types"],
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
    symbol: "points",
    keywords: ["service hours", "study hours", "leaderboard", "goals"],
    tabs: [
      { id: "points", title: "Points" },
      { id: "hours", title: "Hours" },
    ],
  },
  {
    id: "meetings",
    area: "chapter",
    slug: "meetings",
    title: "Meetings",
    cluster: 2,
    symbol: "minutes",
    keywords: ["minutes", "agenda", "sections"],
  },
  {
    id: "resources",
    area: "chapter",
    slug: "resources",
    title: "Resources",
    cluster: 2,
    symbol: "folder",
    keywords: ["documents", "files", "backwork", "docs", "drive"],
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
    symbol: "recruitment",
    keywords: ["rush", "pnm", "bids", "interest form"],
  },
  {
    id: "chapter-intelligence",
    area: "chapter",
    slug: "intelligence",
    // Beside your own Frapp Intelligence, as Chapter chat is (#7573).
    title: "Chapter Intelligence",
    cluster: 2,
    symbol: "thread",
    keywords: ["ai", "assistant"],
  },
  {
    id: "logs",
    area: "chapter",
    slug: "logs",
    title: "Logs",
    cluster: 3,
    symbol: "records",
    keywords: ["audit", "history", "activity"],
  },
  {
    id: "reports",
    area: "chapter",
    slug: "reports",
    title: "Reports and data",
    cluster: 3,
    symbol: "reports",
    keywords: ["export", "data", "download", "csv"],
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
  /** The foot of Settings: the version this app runs, where its build has one. */
  version: (number?: string) => (number ? `Frapp ${number}` : "Frapp"),
  /** Beside it, for a member on the beta ring. */
  beta: "Beta",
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

/**
 * Views that are gone, by the one that took their place, so a kept link
 * still lands: study zones and the weekly study goal (#8758).
 */
const MOVED_VIEWS: ReadonlyMap<string, SettingsPageView> = new Map([
  ["study-zones", "study-hours"],
  ["goal-study", "study-hours"],
]);

/** A `?view=` value as one of the lists a page opens, or `undefined`. */
export function settingsPageView(
  value: string | string[] | null | undefined,
): SettingsPageView | undefined {
  const moved = typeof value === "string" ? MOVED_VIEWS.get(value) : undefined;
  if (moved) return moved;
  return typeof value === "string" &&
    (SETTINGS_PAGE_VIEWS as readonly string[]).includes(value)
    ? (value as SettingsPageView)
    : undefined;
}

/**
 * A `?item=` value: which tier, role or group a view opens (3F5, #7447),
 * or whose study hours Study hours opens (#8758), beside its `?view=`. An id
 * is opaque here; the page finds it or says it's gone. A view that is gone
 * named an item of its own (a study zone), which its new place doesn't have.
 */
export function settingsPageItem(
  value: string | string[] | null | undefined,
  view: string | string[] | null | undefined,
): string | undefined {
  if (typeof view === "string" && MOVED_VIEWS.has(view)) return undefined;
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
 * council settings (Paul, 2026-12-11: a council is web only), so a search
 * there finds the member's own.
 */
export type SettingsPagesContext = Omit<SettingsSearchContext, "area"> & {
  council?: boolean;
};

/** Whether this viewer has a setting on this platform. */
export function listedHere(
  entry: SettingEntry,
  ctx: SettingsPagesContext,
): boolean {
  if (ctx.council && entry.chapterOnly) return false;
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
 * Whether this viewer has the page `home` names, and the list it opens inside
 * it: someone who can order the pledge classes has Members and invites, and
 * not its Member fields.
 */
export function hasSettingHome(
  { page, view }: SettingHome,
  ctx: SettingsPagesContext,
): boolean {
  const onPage = SETTINGS_INDEX.filter((entry) => entry.home.page === page);
  const inView = onPage.filter((entry) => view && entry.home.view === view);
  return (inView.length > 0 ? inView : onPage).some((entry) =>
    listedHere(entry, ctx),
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

/**
 * "Points and hours · Hours": where a setting lives, as the list
 * names it. A tab the page's name already says is left off: "Chapter chat",
 * never "Chapter chat · Chat" (Paul's recording, 2026-12-19).
 */
export function settingHomeHint(
  entry: SettingEntry,
  ctx?: Pick<SettingsPagesContext, "council">,
): string {
  const page = settingsPageById(entry.home.page);
  const title = settingsPageTitle(page, ctx);
  const tab = page.tabs?.find((candidate) => candidate.id === entry.home.tab);
  if (!tab) return title;
  const said = new Set(normalizeSettingText(title).split(" "));
  const repeats = normalizeSettingText(tab.title)
    .split(" ")
    .every((word) => said.has(word));
  return repeats ? title : `${title} · ${tab.title}`;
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

/**
 * The settings a search names that this space has, best first. Filtered before
 * any cut, so a chapter setting a council is refused never takes the place one
 * of its own would have had.
 */
export function settingsFoundHere(
  query: string,
  ctx: SettingsPagesContext,
): SettingMatch[] {
  return searchSettings(query, ctx, Number.POSITIVE_INFINITY).filter((match) =>
    listedHere(match.entry, ctx),
  );
}

/** How many settings Search settings shows, after the pages it finds. */
const SETTINGS_SEARCH_LIMIT = 12;

/**
 * The phone's rows under Your settings that aren't pages of settings: What's
 * new, Rate Frapp and Terms and privacy. Search finds them as it finds a page.
 */
export type SettingsLink = {
  id: "whats-new" | "rate" | "legal";
  title: string;
  symbol: SettingsPageSymbol;
  keywords: readonly string[];
};

const PHONE_LINKS: readonly SettingsLink[] = [
  {
    id: "whats-new",
    title: SHELL_WORDS.whatsNew,
    symbol: "news",
    keywords: ["release notes", "updates", "changelog", "new features"],
  },
  {
    id: "rate",
    title: SHELL_WORDS.rate,
    symbol: "rate",
    keywords: ["review", "rating", "app store"],
  },
  {
    id: "legal",
    title: SETTINGS_WINDOW_WORDS.legal,
    symbol: "document",
    keywords: ["terms", "privacy policy", "ferpa", "legal"],
  },
];

/** Each phone's rows: Rate Frapp only where its store takes reviews. */
export const SETTINGS_PHONE_LINKS: Readonly<
  Record<NativePlatform, readonly SettingsLink[]>
> = {
  ios: PHONE_LINKS,
  android: STORE_REVIEW_URLS.android
    ? PHONE_LINKS
    : PHONE_LINKS.filter(({ id }) => id !== "rate"),
};

/**
 * A search's finds under one of the two groups' names, an empty group left
 * out: the pages it names first, then its settings, then (on the phone) the
 * rows beside them.
 */
export type SettingsMatchGroup = {
  area: SettingsArea;
  pages: SettingsPage[];
  matches: SettingMatch[];
  links: SettingsLink[];
};

function bestFirst<T>(items: readonly T[], score: (item: T) => number): T[] {
  return items
    .map((item, index) => ({ item, index, score: score(item) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((row) => row.item);
}

/**
 * A find this far below the search's best is left out: "logs" lists the
 * Logs page, not Account through "log out" beside it. Relative, so a
 * search whose best is only a keyword still lists what it found.
 */
const WEAK_FIND = 0.25;

/** What a settings search finds, best first in each kind. */
type SettingsFinds = {
  pages: SettingsPage[];
  matches: SettingMatch[];
  links: SettingsLink[];
};

/**
 * A setting that is its page by name ("Logs") is left out, since the page is
 * there. `links` adds the phone's own rows.
 */
export function findSettings(
  query: string,
  ctx: SettingsPagesContext,
  phoneLinks: readonly SettingsLink[],
  weakest = WEAK_FIND,
): SettingsFinds {
  const pageScore = (page: SettingsPage) =>
    scoreWords(
      { label: settingsPageTitle(page, ctx), keywords: page.keywords },
      query,
    );
  const linkScore = (link: SettingsLink) =>
    scoreWords({ label: link.title, keywords: link.keywords }, query);
  const foundPages = bestFirst(settingsPagesFor(ctx), pageScore);
  // A setting named as its own page ("Logs" on Logs) is drawn as the page.
  const named = new Set(
    foundPages.map(
      (page) =>
        `${page.id} ${normalizeSettingText(settingsPageTitle(page, ctx))}`,
    ),
  );
  const foundMatches = settingsFoundHere(query, ctx).filter(
    (match) =>
      !named.has(
        `${match.entry.home.page} ${normalizeSettingText(match.entry.label)}`,
      ),
  );
  const foundLinks = bestFirst(phoneLinks, linkScore);
  // A row beside the settings never hides one: "rat" on the way to a rate
  // keeps the setting under Rate Frapp.
  const best = Math.max(
    0,
    ...foundPages.map(pageScore),
    ...foundMatches.map((match) => scoreSetting(match.entry, query)),
  );
  const strong = (score: number) => score >= best * weakest;
  const pages = foundPages.filter((page) => strong(pageScore(page)));
  const matches = withHomeHints(
    foundMatches
      .filter((match) => strong(scoreSetting(match.entry, query)))
      .slice(0, SETTINGS_SEARCH_LIMIT),
    ctx,
  );
  const links = foundLinks.filter((link) => strong(linkScore(link)));
  return { pages, matches, links };
}

/**
 * Search settings in the window and the lists (R12Search): best first under
 * Your settings and Chapter settings, always in that order so the groups
 * never swap places between keystrokes, the pages it finds before the
 * settings, as iOS Settings and Outlook's settings search list a page
 * above what is on it. `links` adds the phone's own rows.
 */
export function searchSettingsPages(
  query: string,
  ctx: SettingsPagesContext,
  options: { links?: readonly SettingsLink[] } = {},
): SettingsMatchGroup[] {
  const { pages, matches, links } = findSettings(
    query,
    ctx,
    options.links ?? [],
  );
  return (["personal", "chapter"] as const)
    .map((area) => ({
      area,
      pages: pages.filter((page) => page.area === area),
      matches: matches.filter((match) => match.entry.area === area),
      links: area === "personal" ? links : [],
    }))
    .filter(
      (group) =>
        group.pages.length + group.matches.length + group.links.length > 0,
    );
}

/** How many finds a search's groups hold: the window's title. */
export function settingsMatchCount(
  groups: readonly SettingsMatchGroup[],
): number {
  return groups.reduce(
    (sum, group) =>
      sum + group.pages.length + group.matches.length + group.links.length,
    0,
  );
}

/**
 * Each Settings search, to PostHog (Paul, 2026-12-19: a search that finds
 * nothing must show up in the data). Sent once a search ends: a find is
 * opened, or the search is cleared or left. Its shape only, never the typed
 * words (`spec/behavior/observability.md` § Settings Search Telemetry).
 */
export const SETTINGS_SEARCHED_EVENT = "settings-searched";

/** What a search ended on: a page, a setting, a phone row, or nothing. */
export type SettingsSearchOpened =
  | { kind: "page"; id: SettingsPageId }
  | { kind: "setting"; id: string }
  | { kind: "link"; id: SettingsLink["id"] }
  | { kind: "none" };

export function settingsSearchedProperties(input: {
  query: string;
  groups: readonly SettingsMatchGroup[];
  opened: SettingsSearchOpened;
  surface: "list" | "window";
}): Record<string, string | number | boolean | null> {
  const words = normalizeSettingText(input.query);
  const count = settingsMatchCount(input.groups);
  return {
    surface: input.surface,
    query_length: words.length,
    query_word_count: words ? words.split(" ").length : 0,
    result_count: count,
    zero_result: count === 0,
    opened_kind: input.opened.kind,
    // A page's, a setting's or a row's fixed id, never the member's words.
    opened_id: input.opened.kind === "none" ? null : input.opened.id,
  };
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
 */
export function settingsAddress(
  pathname: string,
  search: string | URLSearchParams = "",
): SettingsAddress | undefined {
  const parts = pathname.split("/").filter(Boolean);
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
    item: chapter
      ? settingsPageItem(query.get("item"), query.get("view"))
      : undefined,
  };
}

/** Whether an address is one of the Settings window's (`settingsAddress`). */
export function isSettingsPath(pathname: string): boolean {
  return settingsAddress(pathname) !== undefined;
}
