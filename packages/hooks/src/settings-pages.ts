import {
  SETTINGS_INDEX,
  SETTINGS_SEARCH_COPY,
  isSettingListed,
  searchSettings,
  type SettingEntry,
  type SettingMatch,
  type SettingsArea,
  type SettingsPageId,
  type SettingsTabId,
  type SettingsSearchContext,
} from "./settings-search";

/**
 * The new Settings' pages (cutover 3F, #6456; R12Map, R12You, R12Phones):
 * 33 stops become 19, in one list with two groups, User and Chapter. Web
 * draws them in one window and the phone in two lists (Profile › Settings,
 * the chapter's page › Chapter settings), the same pages in the same order
 * under the same words.
 *
 * Every setting in the search index (`settings-search.ts`) names its page
 * here (`home`), and a page is listed only for a viewer who can change
 * something on it (Paul's rule 5 on R12: "You see only what you can
 * change"). So the list, the chair who opens straight to their one area
 * (R12Chair) and Search settings all read one rule, `settingsPagesFor`.
 */

export type SettingsPage = {
  id: SettingsPageId;
  area: SettingsArea;
  /** Its address under its group: `/settings/<slug>` or `/settings/chapter/<slug>`. */
  slug: string;
  title: string;
  /**
   * Its cluster in the Chapter group: a thin break sits between clusters
   * (R12You), so nineteen rows read as four short lists with no more labels.
   */
  cluster: number;
  tabs?: readonly { id: SettingsTabId; title: string }[];
};

/** The nineteen pages, in the list's order (R12You, R12Phones). */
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
    title: "Chat",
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
    title: "Frapp Intelligence",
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

/** The window's and the lists' own words, the same on web and the phone. */
export const SETTINGS_WINDOW_WORDS = {
  /** The two groups, named for whose they are (Paul, 2026-11-30). */
  groups: { personal: "User", chapter: "Chapter" },
  search: SETTINGS_SEARCH_COPY.placeholder,
  none: SETTINGS_SEARCH_COPY.none,
  results: (count: number) => `${count} ${count === 1 ? "result" : "results"}`,
  /**
   * Over a page whose new look isn't built yet: its settings, each opening
   * today's page lit at it, so the pane is never empty (#6456, 3F1).
   */
  pending: "Each of these opens where it is today, until this page is rebuilt.",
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

/** The web address of a page, under the `/settings` the shell serves. */
export function settingsPagePath(page: SettingsPage): string {
  return page.area === "chapter"
    ? `/settings/chapter/${page.slug}`
    : `/settings/${page.slug}`;
}

/** What decides which pages a viewer has: the search's context, anywhere. */
export type SettingsPagesContext = Omit<
  SettingsSearchContext,
  "platform" | "area"
>;

/** The settings on a page this viewer can change, in the index's order. */
export function settingsOnPage(
  id: SettingsPageId,
  ctx: SettingsPagesContext,
): SettingEntry[] {
  return SETTINGS_INDEX.filter(
    (entry) => entry.home.page === id && isSettingListed(entry, ctx),
  );
}

/**
 * The pages this viewer has, in the list's order: each one holding at least
 * one setting they can change. A member has the five under User, a chair
 * those and their own area, an exec all nineteen (R12Member, R12Chair).
 */
export function settingsPagesFor(ctx: SettingsPagesContext): SettingsPage[] {
  const listed = new Set(
    SETTINGS_INDEX.filter((entry) => isSettingListed(entry, ctx)).map(
      (entry) => entry.home.page,
    ),
  );
  return SETTINGS_PAGES.filter((page) => listed.has(page.id));
}

/** The Chapter group's pages of a viewer's list. */
export function chapterSettingsPages(
  pages: readonly SettingsPage[],
): SettingsPage[] {
  return pages.filter((page) => page.area === "chapter");
}

/** "Points and hours · Service hours": where a setting lives, as the list names it. */
export function settingHomeHint(entry: SettingEntry): string {
  const page = settingsPageById(entry.home.page);
  const tab = page.tabs?.find((candidate) => candidate.id === entry.home.tab);
  return tab ? `${page.title} · ${tab.title}` : page.title;
}

/**
 * Search settings in the window and the lists (R12Search): the matches,
 * best first, split into the two groups, each with where it lives.
 */
export function searchSettingsPages(
  query: string,
  ctx: SettingsPagesContext,
): Record<SettingsArea, SettingMatch[]> {
  const matches = searchSettings(query, ctx).map((match) => ({
    ...match,
    hint: settingHomeHint(match.entry),
  }));
  return {
    personal: matches.filter((match) => match.entry.area === "personal"),
    chapter: matches.filter((match) => match.entry.area === "chapter"),
  };
}
