import {
  CHAPTER_LOGS_PERMISSIONS,
  INTEREST_FORM_SETTINGS_COPY,
  RUSH_SETTINGS_COPY,
  SEMESTER_ROLLOVER_PERMISSIONS,
  canAll,
  isBetaOffModule,
  type PhoneSettingsPage,
} from "@repo/validation";
import { MODULE_SETTINGS } from "./module-settings";
import { INTELLIGENCE_PAGE_WORDS } from "./settings-user-pages";

/**
 * Settings search: one list of every setting a member can change or, in
 * the new Settings, read (`views`, #7900), with the
 * words people use for it, read by the search field on both settings pages
 * (today's: web's Chapter settings and Settings, the phone's Chapter settings
 * and Settings; the new tree's: web's Settings window and the phone's two
 * lists, through `settings-pages.ts`) and by web's Find dialog and the phone's
 * bar, which list the matches as their Settings group
 * (`find-results.ts`).
 *
 * **Every entry has a home** in the new Settings (cutover 3F, #6456): one of
 * its pages and, on a feature page, its tab. `settings-pages.ts`
 * holds the pages and decides who has which from these entries, and
 * `settings-registry.spec.ts` holds every stored setting key to an entry.
 *
 * **Why an index, not the rail.** Typing "donate" has to find the Donation link
 * field inside the Chapter page, and "rush" the Recruitment page, so the
 * search reads fields and their synonyms, not section names (Paul, 2026-11-19,
 * "like Vercel"). Vercel's, GitHub's and Slack's settings searches work the
 * same way: a hand-kept list of settings with keywords, matched on the
 * client, each opening its page scrolled to the field.
 *
 * **What the viewer can change or read.** Each entry names the permissions it
 * takes to change it (`requires`) and, where a reader has its page too, the
 * read route's keys (`views`, #7900); one the viewer can neither change nor
 * read is never listed, so a member searching "roles" isn't sent to a page
 * they can't open. `"president"` is the wildcard holder, who alone changes
 * the chapter's AI switches and hands on the presidency.
 *
 * **Where an entry opens is per platform.** `web` names the Chapter settings
 * row (`?tab=`) or the Settings section (`?section=`) and the element to
 * scroll to and light (`anchor`, a DOM id the page already carries). `phone`
 * names the phone screen and the row's anchor (`SettingAnchor` in
 * `apps/mobile/components/settings/setting-anchor.tsx`). An entry the phone
 * has no screen for is still listed there and opens the web dashboard, so
 * an officer who searches for it on the phone learns where it lives.
 *
 * Keep an entry's `label` in the words its page uses, so the result reads like
 * the field it lands on.
 */

export type SettingsArea = "chapter" | "personal";

/*
 * The new Settings' pages and tabs (3F, #6456), named here so every entry
 * can say where it lives (`home`); the pages themselves, their words and
 * who has which are `settings-pages.ts`.
 */
export type UserSettingsPageId =
  | "notifications"
  | "chat"
  | "appearance"
  | "linked-apps"
  | "intelligence"
  | "account"
  | "devices";

export type ChapterSettingsPageId =
  | "chapter-profile"
  | "semester"
  | "billing"
  | "roles"
  | "members"
  | "chapter-chat"
  | "calendar"
  | "points-and-hours"
  | "meetings"
  | "resources"
  | "recruitment"
  | "chapter-intelligence"
  | "logs"
  | "reports";

export type SettingsPageId = UserSettingsPageId | ChapterSettingsPageId;

/** A feature page's tabs: one per module it holds (R12Chapter). */
export type SettingsTabId =
  | "chat"
  | "announcements"
  | "polls"
  | "events"
  | "tasks"
  | "points"
  | "hours"
  | "documents"
  | "backwork";

/**
 * A list or page a built page opens of its own (3F2, #7444): Notifications'
 * Conversations you changed, Chat's Blocked members. A setting that is the
 * list opens it, not the page around it. Web opens it inside the window,
 * the phone as a screen of its own (`?view=`); a tier, a role or a group
 * names which with `?item=` beside it.
 */
export const SETTINGS_PAGE_VIEWS = [
  "conversations",
  "blocked",
  // #9371: Linked apps' Claude.
  "claude",
  // 3F4 (#7446): Chapter profile's pages, and Semester's Start a new semester.
  "mark",
  "accent",
  "background",
  "identity",
  "type",
  "vocabulary",
  // #8921: the roles its council can email, which Needs you opens.
  "council-officers",
  "new-semester",
  // 3F5 (#7447): Roles and permissions' pages.
  "tier",
  "role",
  "groups",
  "transfer",
  // 3F6 (#7448): Members and invites' lists.
  "fields",
  "classes",
  // 3F7 (#7449): Chapter › Chat's channels, one of them (`item`) and its
  // report queue.
  "channels",
  "channel",
  "reports",
  // One permission of a feature page (`item`).
  "permission",
  // 3F8 (#7450): Calendar's event types, Meetings' sections, Resources' Drive.
  "event-types",
  "sections",
  "drive",
  // #6598: who would lose access in Drive, before it follows Frapp.
  "drive-access",
  // 3F9 (#7451): Points and hours' tools, Recruitment's lists.
  "ledger",
  "service-history",
  // #7897 row 12: pending service hours, approved or rejected here.
  "service-review",
  // #8758: who owes study hours, and one person's (`item`).
  "study-hours",
  "goal-points",
  "goal-service",
  "interest-form",
  "stages",
  "tags",
  // #7900: Resources' document types.
  "document-types",
  // Plan and billing: what the plan holds.
  "plan",
] as const;

export type SettingsPageView = (typeof SETTINGS_PAGE_VIEWS)[number];

/** Where a setting lives: its page, its tab on a feature page, and its list. */
export type SettingHome = {
  page: SettingsPageId;
  tab?: SettingsTabId;
  view?: SettingsPageView;
};

export type SettingPhoneScreen =
  | "/chapter-settings"
  | "/chapter-mark"
  | "/chapter-identity"
  | "/chapter-type"
  | "/chapter-vocabulary"
  | "/chapter-roles"
  | "/chapter-logs"
  | "/chapter-privacy"
  | "/chapter-ai"
  | "/member-fields"
  | "/module-settings"
  | "/preferences";

export type SettingEntry = {
  /** Stable; it is the `?setting=` value a link carries. */
  id: string;
  label: string;
  area: SettingsArea;
  /** The rail row (web) it sits under, as the rail names it. */
  section: string;
  /** Other words for it: synonyms, what it does, what people call it. */
  keywords: readonly string[];
  /**
   * Where it lives in the new Settings (3F, #6456): one of its
   * pages, and the tab on a feature page (`settings-pages.ts`). Every entry
   * has one, so no setting is left without a page.
   */
  home: SettingHome;
  /** Every one is needed to change it; `"president"` is the wildcard holder. */
  requires?: readonly string[] | "president";
  /**
   * Holding all of these is enough to have its page in the new Settings
   * (#7900), read-only: a viewer who can't change it still gets the page
   * its read route serves them, as today's rail showed config viewers and
   * a treasurer with `billing:view` alone their tabs (`settings-access.ts`).
   * Only a page's own entry carries it, never an action on the page (New
   * role), so search never offers what the reader can't do. Each page
   * draws what the viewer can't change as a fact, by its own access.
   */
  views?: readonly string[];
  /** Listed only while this module is on (and not off for the beta). */
  module?: string;
  /** Listed only while this module isn't off for every chapter in the beta. */
  betaModule?: string;
  /**
   * Listed only in the new Settings (`newSettings` on the context): a
   * setting today's frozen pages don't have, such as the Points term
   * (#6531), so today's search never sends anyone to a page without it.
   */
  newSettingsOnly?: true;
  /** Listed only where the server has AI. */
  needsAi?: boolean;
  /** Listed only for someone offered the switch to be found. */
  needsFindable?: true;
  /**
   * A council has it too, in the new Settings on web (3H step 3, #7695):
   * the few Chapter settings a council's routes serve, its name, logo and
   * accent (`PATCH /v1/chapters/current` and the logo routes), its plan, its
   * Logs and its Roles. Every other Chapter setting reads the chapter's config,
   * semesters or pledge classes, which a council is refused, so a
   * council's list leaves it out (`settingsPagesFor`).
   */
  council?: true;
  /** One of your own settings that a council doesn't have. */
  chapterOnly?: true;
  web?: {
    /** Chapter settings `?tab=`, or Settings `?section=`. */
    page: string;
    /** The DOM id to scroll to and light; without one, the tab opens at its top. */
    anchor?: string;
    /** More params the row needs, such as `module=points`. */
    params?: Readonly<Record<string, string>>;
  };
  /**
   * `page` is a page pushed inside the screen (the phone Settings screen's
   * `?page=`, the same address as web's `?section=`); without one the row is
   * on the screen's first page.
   */
  phone?: {
    screen: SettingPhoneScreen;
    page?: PhoneSettingsPage;
    anchor?: string;
    /** More params the screen needs, such as a module's `module=points`. */
    params?: Readonly<Record<string, string>>;
    /**
     * Drawn only for a chapter: the phone's Chapter tab parts that read the
     * chapter's config, which a council's routes refuse (#5933). A council
     * is sent to the web dashboard for it instead (`settingPhoneTarget`).
     */
    chapterOnly?: true;
  };
};

const CONFIG = ["chapter-config:view", "chapter-config:manage"] as const;

/** `GET /v1/billing/status` (`billing.controller.ts`). */
const BILLING_READ = ["billing:view"] as const;

/**
 * Recruitment's settings change with these (`recruitmentAccess`). No read
 * key lists them: every member holds `members:view` and `rush:view`
 * (`rbac.md` member defaults), and today's rail gave members no Recruitment.
 */
const RUSH_MANAGE = ["members:view", "rush:view", "rush:manage"] as const;

/**
 * Roles and permissions for a config viewer, read-only (today's Roles tab
 * let one in): its lists read `members:view` (`roles-page.tsx`).
 */
const ROLES_READ = ["chapter-config:view", "members:view"] as const;

/** The search's words, the same on web and the phone. */
export const SETTINGS_SEARCH_COPY = {
  placeholder: "Search settings",
  none: "No settings match. Try another word.",
  /** Under a phone match that only the web dashboard changes. */
  onWeb: "Changed on the web dashboard.",
  browserFailed: "The web dashboard couldn't be opened.",
  storeFailed: "The App Store couldn't be opened.",
} as const;

/** Area names, as each page's title says them. */
export const SETTINGS_AREA_LABELS: Readonly<Record<SettingsArea, string>> = {
  chapter: "Chapter settings",
  personal: "Settings",
};

/**
 * Other words for each module page. Its key, name and rail order are
 * `MODULE_SETTINGS`'s (`module-settings.ts`), so search can't drift from the
 * page.
 */
const MODULE_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  chat: ["messages", "messaging"],
  announcements: ["announce", "broadcast", "news", "officer posts"],
  events: ["calendar", "rsvp", "attendance", "check in", "check-in"],
  points: ["leaderboard", "ledger"],
  hours: ["service", "study hours", "volunteer", "community service"],
  tasks: ["todo", "to do", "assignments", "chores"],
  polls: ["vote", "voting", "survey"],
  meetings: ["minutes", "agenda", "notes", "chapter meeting"],
  documents: ["files", "bylaws", "drive", "docs", "forms"],
  backwork: ["coursework", "tests", "exams", "old tests", "test bank"],
  reports: ["export", "csv", "spreadsheet"],
  rush: ["rush", "prospects", "pnm", "bids", "intake"],
};

/**
 * Where each module's page sits in the new Settings (3F, #6456): the seven
 * feature pages named for a place in the sidebar, a tab per module, and
 * Reports and Plan and billing for the two that are no place (R12Map).
 */
export const MODULE_HOMES: Readonly<Record<string, SettingHome>> = {
  chat: { page: "chapter-chat", tab: "chat" },
  announcements: { page: "chapter-chat", tab: "announcements" },
  polls: { page: "chapter-chat", tab: "polls" },
  events: { page: "calendar", tab: "events" },
  tasks: { page: "calendar", tab: "tasks" },
  points: { page: "points-and-hours", tab: "points" },
  hours: { page: "points-and-hours", tab: "hours" },
  meetings: { page: "meetings" },
  documents: { page: "resources", tab: "documents" },
  backwork: { page: "resources", tab: "backwork" },
  reports: { page: "reports" },
  rush: { page: "recruitment" },
};

/** A module's home; a module this table doesn't name fails loudly. */
function moduleSettingsHome(moduleKey: string): SettingHome {
  const home = MODULE_HOMES[moduleKey];
  if (!home) throw new Error(`${moduleKey} has no page in Settings`);
  return home;
}

/** The module pages of Chapter settings, in rail order. */
const MODULE_WORDS = MODULE_SETTINGS.map((module) => ({
  key: module.key,
  label: module.label,
  alwaysOn: module.alwaysOn,
  keywords: MODULE_KEYWORDS[module.key] ?? [],
}));

const MODULE_SWITCH_WORDS = [
  "module",
  "turn on",
  "turn off",
  "enable",
  "disable",
  "who can",
  "permissions",
] as const;

const CHAPTER_ENTRIES: readonly SettingEntry[] = [
  // ---- Chapter --------------------------------------------------------
  {
    id: "chapter-name",
    label: "Chapter name",
    area: "chapter",
    section: "Chapter",
    council: true,
    home: { page: "chapter-profile" },
    keywords: ["name", "rename", "organization name", "fraternity", "sorority"],
    requires: CONFIG,
    web: { page: "org", anchor: "chapter-name" },
    phone: {
      screen: "/chapter-settings",
      anchor: "chapter-name",
      chapterOnly: true,
    },
  },
  {
    id: "university",
    label: "University",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile" },
    keywords: ["school", "college", "campus"],
    requires: CONFIG,
    web: { page: "org", anchor: "chapter-university" },
    phone: {
      screen: "/chapter-settings",
      anchor: "university",
      chapterOnly: true,
    },
  },
  {
    id: "donation-link",
    label: "Donation link",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile" },
    keywords: [
      "donate",
      "donations",
      "give",
      "giving",
      "fundraising",
      "philanthropy",
      "support the chapter",
    ],
    requires: CONFIG,
    web: { page: "org", anchor: "chapter-donation" },
    phone: {
      screen: "/chapter-settings",
      anchor: "donation-link",
      chapterOnly: true,
    },
  },
  {
    id: "logo",
    label: "Logo",
    area: "chapter",
    section: "Chapter",
    council: true,
    home: { page: "chapter-profile", view: "mark" },
    keywords: ["crest", "image", "picture", "icon", "emblem", "chapter mark"],
    requires: CONFIG,
    web: {
      page: "org",
      anchor: "settings-chapter-mark",
      params: { page: "mark" },
    },
    phone: {
      screen: "/chapter-mark",
      anchor: "logo",
      chapterOnly: true,
    },
  },
  {
    id: "short-name",
    label: "Short name",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "mark" },
    keywords: ["nickname", "abbreviation", "chapter mark"],
    requires: CONFIG,
    web: {
      page: "org",
      anchor: "chapter-short-name",
      params: { page: "mark" },
    },
    phone: {
      screen: "/chapter-mark",
      anchor: "short-name",
      chapterOnly: true,
    },
  },
  {
    id: "accent",
    label: "Accent color",
    area: "chapter",
    section: "Chapter",
    council: true,
    home: { page: "chapter-profile", view: "accent" },
    keywords: ["color", "colour", "theme", "brand", "branding", "tint"],
    requires: CONFIG,
    web: { page: "org", anchor: "settings-accent", params: { page: "accent" } },
    phone: { screen: "/chapter-settings", anchor: "accent" },
  },
  {
    // Set from the phone's Chapter settings and, on web, from the Chat page's
    // Chat background row, which opens its own page (#6031).
    id: "chat-background",
    label: "Chat background",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "background" },
    keywords: ["wallpaper", "background", "chat theme", "pattern"],
    requires: CONFIG,
    web: { page: "chat", params: { page: "background" } },
    phone: { screen: "/chapter-settings", anchor: "chat-background" },
  },
  {
    id: "greek-letters",
    label: "Greek letters",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "identity" },
    keywords: ["letters", "symbols"],
    requires: CONFIG,
    web: { page: "org", anchor: "greek-letters", params: { page: "identity" } },
    phone: {
      screen: "/chapter-identity",
      anchor: "greek-letters",
      chapterOnly: true,
    },
  },
  {
    id: "designation",
    label: "Chapter designation",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "identity" },
    keywords: ["chapter letters", "which chapter"],
    requires: CONFIG,
    web: { page: "org", anchor: "designation", params: { page: "identity" } },
    phone: {
      screen: "/chapter-identity",
      anchor: "designation",
      chapterOnly: true,
    },
  },
  {
    id: "school-short",
    label: "School (short)",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "identity" },
    keywords: ["school abbreviation", "university short name"],
    requires: CONFIG,
    web: { page: "org", anchor: "school-short", params: { page: "identity" } },
    phone: {
      screen: "/chapter-identity",
      anchor: "school-short",
      chapterOnly: true,
    },
  },
  {
    id: "founded-year",
    label: "Founded year",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "identity" },
    keywords: ["founding", "founded", "established", "charter", "since"],
    requires: CONFIG,
    web: { page: "org", anchor: "founded-year", params: { page: "identity" } },
    phone: {
      screen: "/chapter-identity",
      anchor: "founded-year",
      chapterOnly: true,
    },
  },
  {
    id: "organization-type",
    label: "Organization type",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "type" },
    keywords: [
      "archetype",
      "fraternity",
      "sorority",
      "council",
      "nphc",
      "ifc",
      "panhellenic",
      "professional",
      "multicultural",
    ],
    requires: CONFIG,
    web: {
      page: "org",
      anchor: "settings-archetype",
      params: { page: "type" },
    },
    phone: {
      screen: "/chapter-settings",
      anchor: "organization-type",
      chapterOnly: true,
    },
  },
  {
    // The chapter's school and its councils (#7712): today's School and
    // council page (`/affiliations`), which no settings search reached, on
    // Chapter profile's page of that name in the new Settings.
    id: "school-and-council",
    label: "School and council",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "type" },
    newSettingsOnly: true,
    keywords: [
      "school",
      "university",
      "college",
      "council",
      "affiliations",
      "join a council",
      "officers",
      "match roles",
      "leave council",
      "ifc",
      "panhellenic",
      "nphc",
    ],
    requires: CONFIG,
    // The affiliations read takes `chapter-config:view`
    // (`affiliation.controller.ts`), so a config reader sees the steps as facts.
    views: ["chapter-config:view"],
    web: { page: "org", params: { page: "type" } },
    phone: {
      screen: "/chapter-settings",
      anchor: "organization-type",
      chapterOnly: true,
    },
  },
  {
    id: "vocabulary",
    label: "Vocabulary",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "vocabulary" },
    keywords: ["words", "terms", "terminology", "naming", "language"],
    requires: CONFIG,
    web: {
      page: "org",
      anchor: "settings-vocabulary",
      params: { page: "vocabulary" },
    },
    phone: {
      screen: "/chapter-settings",
      anchor: "vocabulary",
      chapterOnly: true,
    },
  },
  {
    id: "vocab-recruitment",
    label: "Recruitment process",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "vocabulary" },
    keywords: ["rush", "intake", "vocabulary"],
    requires: CONFIG,
    web: {
      page: "org",
      anchor: "vocab-recruitment",
      params: { page: "vocabulary" },
    },
    phone: {
      screen: "/chapter-vocabulary",
      anchor: "vocab-recruitment",
      chapterOnly: true,
    },
  },
  {
    id: "vocab-pledge",
    label: "New member term",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "vocabulary" },
    keywords: [
      "pledge",
      "new member",
      "aspirant",
      "candidate",
      "associate member",
      "vocabulary",
    ],
    requires: CONFIG,
    web: {
      page: "org",
      anchor: "vocab-pledge",
      params: { page: "vocabulary" },
    },
    phone: {
      screen: "/chapter-vocabulary",
      anchor: "vocab-pledge",
      chapterOnly: true,
    },
  },
  {
    id: "vocab-class",
    label: "Cohort label",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "vocabulary" },
    keywords: ["pledge class", "line", "class", "cohort", "vocabulary"],
    requires: CONFIG,
    web: { page: "org", anchor: "vocab-class", params: { page: "vocabulary" } },
    phone: {
      screen: "/chapter-vocabulary",
      anchor: "vocab-class",
      chapterOnly: true,
    },
  },
  {
    id: "vocab-order",
    label: "Member order number",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "vocabulary" },
    keywords: [
      "roll number",
      "bond number",
      "order number",
      "badge number",
      "scroll number",
      "vocabulary",
    ],
    requires: CONFIG,
    web: { page: "org", anchor: "vocab-order", params: { page: "vocabulary" } },
    phone: {
      screen: "/chapter-vocabulary",
      anchor: "vocab-order",
      chapterOnly: true,
    },
  },
  {
    id: "vocab-tier",
    label: "Role tier",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "vocabulary" },
    keywords: ["tier", "rank", "officer level", "vocabulary"],
    requires: CONFIG,
    web: { page: "org", anchor: "vocab-tier", params: { page: "vocabulary" } },
    phone: {
      screen: "/chapter-vocabulary",
      anchor: "vocab-tier",
      chapterOnly: true,
    },
  },
  {
    // The sixth term (#6531): one point and many, stored as two words. Only
    // the new Settings has it (`newSettingsOnly`); today's Vocabulary pages
    // keep their five, so today's search doesn't list it.
    id: "vocab-points",
    label: "Points term",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-profile", view: "vocabulary" },
    newSettingsOnly: true,
    keywords: ["point", "merits", "stars", "what we call points", "vocabulary"],
    requires: CONFIG,
    web: {
      page: "org",
      anchor: "settings-vocabulary",
      params: { page: "vocabulary" },
    },
    phone: {
      screen: "/chapter-settings",
      anchor: "vocabulary",
      chapterOnly: true,
    },
  },
  {
    id: "birthday-posts",
    label: "Birthday posts",
    area: "chapter",
    section: "Chapter",
    home: { page: "chapter-chat", tab: "chat" },
    keywords: ["birthday", "birthdays", "celebrate", "birthday channel"],
    requires: CONFIG,
    web: { page: "org", anchor: "birthday-channel" },
    phone: {
      screen: "/chapter-settings",
      anchor: "birthday-posts",
      chapterOnly: true,
    },
  },

  // ---- Semester, Privacy, AI, Plan and billing --------------------------
  {
    id: "new-semester",
    label: "Start a new semester",
    area: "chapter",
    section: "Semester",
    home: { page: "semester", view: "new-semester" },
    keywords: [
      "rollover",
      "new term",
      "new year",
      "end semester",
      "archive semester",
      "promote new members",
    ],
    requires: SEMESTER_ROLLOVER_PERMISSIONS,
    web: { page: "semester", anchor: "settings-start-a-new-semester" },
  },
  {
    id: "analytics",
    label: "Usage analytics",
    area: "chapter",
    section: "Privacy",
    home: { page: "reports" },
    keywords: ["analytics", "tracking", "telemetry", "privacy", "opt out"],
    requires: CONFIG,
    web: { page: "privacy", anchor: "settings-privacy" },
    // The config read refuses a council, so its search opens web's page.
    phone: { screen: "/chapter-privacy", chapterOnly: true },
  },
  {
    // The record of officer changes (Paul, 2026-11-21), which was the
    // `#chapter-audit` channel. Read-only, so `requires` is what reading takes.
    id: "logs",
    label: "Logs",
    area: "chapter",
    section: "Logs",
    council: true,
    home: { page: "logs" },
    keywords: ["audit", "audit log", "history", "changes", "who changed"],
    requires: CHAPTER_LOGS_PERMISSIONS,
    web: { page: "logs" },
    phone: { screen: "/chapter-logs" },
  },
  {
    id: "chapter-ai",
    label: "AI features",
    area: "chapter",
    section: "AI",
    home: { page: "chapter-intelligence" },
    keywords: [
      "ai",
      "ask frapp",
      "frapp intelligence",
      "questions and requests",
      "assistant",
      "meeting notes",
      "transcription",
      "more time",
      "extension",
      "chat as a source",
    ],
    requires: "president",
    // Every officer who opens it reads the switches (#7900; today's AI tab).
    views: ["chapter-config:view"],
    needsAi: true,
    web: { page: "ai" },
    phone: { screen: "/chapter-ai" },
  },
  {
    id: "plan",
    label: "Plan",
    area: "chapter",
    section: "Plan and billing",
    council: true,
    home: { page: "billing" },
    keywords: [
      "subscription",
      "upgrade",
      "pricing",
      "billing",
      "payment method",
      "card",
    ],
    // The Billing tab and its controller both need `billing:view` as well.
    requires: ["billing:view", "billing:manage"],
    views: BILLING_READ,
    web: { page: "billing", anchor: "plan-panel-heading" },
  },
  {
    id: "bring-in-chapter",
    label: "Bring in a chapter",
    area: "chapter",
    section: "Plan and billing",
    home: { page: "billing" },
    keywords: ["free months", "refer a chapter", "referral", "share link"],
    requires: ["billing:view"],
    views: BILLING_READ,
    web: { page: "billing" },
  },
  {
    id: "cancel-chapter",
    label: "Cancel plan",
    area: "chapter",
    section: "Plan and billing",
    council: true,
    home: { page: "billing" },
    keywords: [
      "cancel subscription",
      "close the chapter",
      "close the council",
      "delete chapter",
      "shut down",
      "downgrade",
    ],
    requires: ["billing:view", "billing:manage"],
    web: { page: "billing", anchor: "plan-cancel-or-close" },
  },

  // ---- People -----------------------------------------------------------
  {
    id: "roles",
    label: "Roles",
    area: "chapter",
    section: "Roles",
    council: true,
    home: { page: "roles" },
    keywords: [
      "role",
      "positions",
      "officers",
      "exec",
      "permissions",
      "access",
      "titles",
      "tiers",
      "who can",
    ],
    requires: ["roles:manage"],
    views: ROLES_READ,
    web: { page: "roles" },
    phone: { screen: "/chapter-roles" },
  },
  {
    // Both apps add a role in its tier on Roles (#6029; the
    // phone's Chapter settings row from #5296 is gone).
    id: "new-role",
    label: "New role",
    area: "chapter",
    section: "Roles",
    council: true,
    home: { page: "roles" },
    keywords: ["create role", "add role", "make a role", "new position"],
    requires: ["roles:manage"],
    web: { page: "roles" },
    phone: { screen: "/chapter-roles" },
  },
  {
    id: "default-invite-role",
    label: "Default invite role",
    area: "chapter",
    section: "Roles",
    home: { page: "members" },
    keywords: [
      "invite",
      "new members join as",
      "joining role",
      "starting role",
    ],
    requires: CONFIG,
    web: { page: "roles", anchor: "default-invite-role" },
  },
  {
    // Per-chapter nicknames (#8231): on unless an officer turns them off.
    id: "nicknames",
    label: "Members can pick nicknames",
    area: "chapter",
    section: "Members",
    home: { page: "members" },
    keywords: ["nickname", "display name", "chat name", "goes by"],
    requires: CONFIG,
    newSettingsOnly: true,
    web: { page: "members", anchor: "settings-members" },
  },
  {
    id: "transfer-presidency",
    label: "Transfer presidency",
    area: "chapter",
    section: "Roles",
    home: { page: "roles", view: "transfer" },
    keywords: ["president", "hand over", "successor", "new president"],
    requires: "president",
    web: { page: "roles", anchor: "settings-transfer-presidency" },
  },
  {
    id: "pledge-class",
    label: "Classes",
    area: "chapter",
    section: "Classes",
    home: { page: "members", view: "classes" },
    keywords: [
      "pledge class",
      "line",
      "class",
      "new member class",
      "cohort",
      "fraternal order",
      "order number",
      "roll number",
    ],
    // `members:order` (#6529), the key every class write takes, with the
    // `members:view` its list and roster reads take. Only the new Settings
    // lists it: today's Pledge class pages on web and the phone are deleted
    // (#6529, Paul 2026-12-10), so today's search would open nothing. `web`
    // stays so an old `?tab=classes` link still finds its new home
    // (`settings-old-links.ts`).
    newSettingsOnly: true,
    requires: ["members:order", "members:view"],
    web: { page: "classes", anchor: "settings-classes" },
  },
  {
    id: "member-fields",
    label: "Member fields",
    area: "chapter",
    section: "Member fields",
    home: { page: "members", view: "fields" },
    keywords: [
      "custom fields",
      "profile fields",
      "directory fields",
      "questions",
      "member info",
      "major",
      "shirt size",
    ],
    requires: CONFIG,
    web: { page: "fields", anchor: "settings-custom-member-fields" },
    phone: { screen: "/member-fields", chapterOnly: true },
  },

  // ---- One per module page, then what sits on them ----------------------
  ...MODULE_WORDS.map((module): SettingEntry => {
    // An always-on module (Chat, Announcements) has no switch to light or
    // turn off, so its page opens at the top and offers no switch words.
    const alwaysOn = module.alwaysOn;
    return {
      id: moduleSettingId(module.key),
      label: module.label,
      area: "chapter",
      section: "Modules",
      keywords: alwaysOn
        ? module.keywords
        : [...module.keywords, ...MODULE_SWITCH_WORDS],
      requires: CONFIG,
      betaModule: module.key,
      home: moduleSettingsHome(module.key),
      web: alwaysOn
        ? { page: module.key }
        : { page: module.key, anchor: `settings-module-${module.key}-switch` },
      // The module's screen on the phone (#6030), which reads the chapter's
      // config, so a council is sent to the web dashboard.
      phone: {
        screen: "/module-settings",
        params: { module: module.key },
        chapterOnly: true,
      },
    };
  }),
  // Recruitment's stages and tags are edited with `rush:manage`
  // (`rushPipelineAccess`), not `chapter-config:manage`, so a recruitment
  // chair (R12Chair) has the Recruitment page and opens straight to it
  // (3F9, #7451). Only who is shown the page changes; the server's rule
  // doesn't. Only the new Settings lists these (`newSettingsOnly`).
  {
    id: "recruitment-stages",
    label: "Recruitment stages",
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment", view: "stages" },
    newSettingsOnly: true,
    keywords: ["rush", "pipeline", "stages", "columns", "prospects"],
    requires: ["members:view", "rush:view", "rush:manage"],
    module: "rush",
    web: { page: "rush", params: { page: "stages" } },
    phone: {
      screen: "/module-settings",
      params: { module: "rush", page: "stages" },
      chapterOnly: true,
    },
  },
  {
    id: "recruitment-tags",
    label: "Recruitment tags",
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment", view: "tags" },
    newSettingsOnly: true,
    keywords: ["rush", "labels", "tags", "prospects"],
    requires: ["members:view", "rush:view", "rush:manage"],
    module: "rush",
    web: { page: "rush", params: { page: "tags" } },
    phone: {
      screen: "/module-settings",
      params: { module: "rush", page: "tags" },
      chapterOnly: true,
    },
  },
  // Recruitment's other settings, findable since #7900; each changes with
  // `rush:manage` (`recruitmentAccess`), the interest form's likewise
  // (`interest-form.controller.ts`).
  {
    id: "interest-form",
    label: INTEREST_FORM_SETTINGS_COPY.title,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment", view: "interest-form" },
    newSettingsOnly: true,
    keywords: [
      "interest form",
      "sign up form",
      "signup",
      "form",
      "join code",
      "code",
      "qr",
    ],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "bid-vote-voters",
    label: RUSH_SETTINGS_COPY.voting.who,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: [
      "bid vote",
      "vote on bids",
      "voting on bids",
      "voters",
      "roles that vote",
    ],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "bid-vote-quorum",
    label: RUSH_SETTINGS_COPY.voting.quorum,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: [
      "bid vote",
      "vote on bids",
      "voting on bids",
      "how many vote",
      "percent",
    ],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "bid-vote-pass",
    label: RUSH_SETTINGS_COPY.voting.pass,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: [
      "bid vote",
      "vote on bids",
      "voting on bids",
      "two thirds",
      "majority",
      "percent",
    ],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "bid-vote-abstain",
    label: RUSH_SETTINGS_COPY.voting.abstain,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: ["bid vote", "vote on bids", "voting on bids", "abstain"],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "bid-vote-names",
    label: RUSH_SETTINGS_COPY.voting.namesSeenBy,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: [
      "bid vote",
      "vote on bids",
      "voting on bids",
      "anonymous",
      "secret ballot",
    ],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "follow-up-days",
    label: RUSH_SETTINGS_COPY.staleDays.label,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: ["follow up", "stale", "days", "reminder"],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "joining-role",
    label: RUSH_SETTINGS_COPY.joining.label,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: ["joining", "role", "new member", "invite", "bid"],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "signup-contacts",
    label: RUSH_SETTINGS_COPY.signUps.contacts,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: ["contacts", "sign-ups", "who hears", "recruitment chair"],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "card-channel",
    label: RUSH_SETTINGS_COPY.signUps.card,
    area: "chapter",
    section: "Recruitment",
    home: { page: "recruitment" },
    newSettingsOnly: true,
    keywords: ["channel", "sign-up card", "post", "announce sign ups"],
    requires: RUSH_MANAGE,
    module: "rush",
    web: { page: "rush" },
  },
  {
    id: "channels",
    label: "Channels",
    area: "chapter",
    section: "Chat",
    home: { page: "chapter-chat", tab: "chat" },
    keywords: [
      "chat admin",
      "create channel",
      "categories",
      "pins",
      "report queue",
      "moderation",
      "reported messages",
    ],
    requires: ["channels:manage"],
    web: { page: "chat", params: { page: "chat-admin" } },
  },
  {
    // The phone's Chapter settings row (#5296); web makes a channel from the
    // channel list, which the Channels entry opens.
    id: "new-channel",
    label: "New channel",
    area: "chapter",
    section: "Chat",
    home: { page: "chapter-chat", tab: "chat" },
    keywords: ["create channel", "add channel", "make a channel"],
    requires: ["channels:create", "channels:manage"],
    web: { page: "chat", params: { page: "chat-admin" } },
    phone: { screen: "/chapter-settings", anchor: "new-channel" },
  },
  {
    id: "service-rules",
    label: "Service hours rules",
    area: "chapter",
    section: "Service hours",
    home: { page: "points-and-hours", tab: "hours" },
    keywords: [
      "minutes per point",
      "hours to points",
      "rate",
      "approval",
      "approve",
      "receipt",
      "proof",
    ],
    requires: CONFIG,
    betaModule: "hours",
    web: { page: "hours", anchor: "settings-module-hours-rules" },
    phone: {
      screen: "/module-settings",
      params: { module: "hours" },
      chapterOnly: true,
    },
  },
  {
    id: "service-goals",
    label: "Service hours goal",
    area: "chapter",
    section: "Service hours",
    home: { page: "points-and-hours", tab: "hours", view: "goal-service" },
    keywords: ["goal", "target", "requirement", "minimum", "quota"],
    requires: CONFIG,
    betaModule: "hours",
    web: {
      page: "hours",
      anchor: "settings-module-service-goals",
      params: { page: "goal-service" },
    },
    phone: {
      screen: "/module-settings",
      params: { module: "hours", page: "goal-service" },
      chapterOnly: true,
    },
  },
  {
    id: "study-hours",
    label: "Study hours",
    area: "chapter",
    section: "Study hours",
    home: { page: "points-and-hours", tab: "hours", view: "study-hours" },
    newSettingsOnly: true,
    keywords: [
      "who owes",
      "required hours",
      "weekly",
      "scholarship",
      "academic",
      "probation",
      "library",
      "timer",
    ],
    requires: ["geofences:manage"],
    module: "hours",
    web: { page: "hours" },
  },
  {
    id: "points-rules",
    label: "Points rules",
    area: "chapter",
    section: "Points",
    home: { page: "points-and-hours", tab: "points" },
    keywords: ["limits", "cap", "maximum", "max points", "daily limit"],
    requires: CONFIG,
    betaModule: "points",
    web: { page: "points", anchor: "settings-module-points-rules" },
    phone: {
      screen: "/module-settings",
      params: { module: "points" },
      chapterOnly: true,
    },
  },
  {
    id: "points-goal",
    label: "Points goal",
    area: "chapter",
    section: "Points",
    home: { page: "points-and-hours", tab: "points", view: "goal-points" },
    keywords: ["goal", "target", "requirement", "minimum", "quota"],
    requires: CONFIG,
    betaModule: "points",
    web: {
      page: "points",
      anchor: "settings-module-points-goals",
      params: { page: "goal-points" },
    },
    phone: {
      screen: "/module-settings",
      params: { module: "points", page: "goal-points" },
      chapterOnly: true,
    },
  },
  // Points and hours' tools (#7900): today's rail gave each holder its
  // page with no config (`settings-access.ts` SETTINGS_TOOLS), so a points
  // chair or a treasurer reaches Points and hours by its tool alone.
  {
    id: "points-ledger",
    label: "Points ledger",
    area: "chapter",
    section: "Points",
    home: { page: "points-and-hours", tab: "points", view: "ledger" },
    newSettingsOnly: true,
    keywords: ["ledger", "transactions", "audit", "history", "flagged"],
    requires: ["points:view_all"],
    module: "points",
    web: { page: "points" },
  },
  {
    id: "adjust-points",
    label: "Adjust points",
    area: "chapter",
    section: "Points",
    home: { page: "points-and-hours", tab: "points", view: "ledger" },
    newSettingsOnly: true,
    keywords: ["adjust", "give points", "take points", "correct", "award"],
    // Adjust points sits in the ledger, which only a `points:view_all`
    // holder opens (`ledgerAccess`), as today's rail tool.
    requires: ["points:view_all", "points:adjust"],
    module: "points",
    web: { page: "points" },
  },
  {
    id: "service-review",
    label: "Waiting for review",
    area: "chapter",
    section: "Service hours",
    home: {
      page: "points-and-hours",
      tab: "hours",
      view: "service-review",
    },
    newSettingsOnly: true,
    keywords: ["approve", "reject", "pending", "service", "hours", "review"],
    requires: ["service:approve"],
    module: "hours",
    web: { page: "hours" },
  },
  {
    id: "service-history",
    label: "Service history",
    area: "chapter",
    section: "Service hours",
    home: {
      page: "points-and-hours",
      tab: "hours",
      view: "service-history",
    },
    newSettingsOnly: true,
    keywords: ["service", "approved", "rejected", "volunteer", "hours log"],
    requires: ["service:approve"],
    module: "hours",
    web: { page: "hours" },
  },
  {
    id: "minutes-sections",
    label: "Sections in the minutes",
    area: "chapter",
    section: "Meetings",
    home: { page: "meetings", view: "sections" },
    keywords: ["minutes template", "agenda", "officer reports", "minutes"],
    // `MeetingController` carries `members:view` on its class, and both
    // clients draw the sections only with it (#5634).
    requires: [...CONFIG, "members:view"],
    // The template's write is refused while Meetings is off.
    module: "meetings",
    web: {
      page: "meetings",
      anchor: "settings-module-meetings-rules",
      params: { page: "sections" },
    },
    phone: {
      screen: "/module-settings",
      params: { module: "meetings", page: "sections" },
      chapterOnly: true,
    },
  },
  {
    id: "event-types",
    label: "Event types",
    area: "chapter",
    section: "Events",
    home: { page: "calendar", tab: "events", view: "event-types" },
    newSettingsOnly: true,
    keywords: [
      "event type",
      "categories",
      "kinds of events",
      "chapter meeting",
    ],
    // `event-type.controller.ts`: reads `members:view`, writes add
    // `events:update`.
    requires: ["members:view", "events:update"],
    module: "events",
    web: { page: "events" },
  },
  {
    id: "document-types",
    label: "Document types",
    area: "chapter",
    section: "Documents",
    home: { page: "resources", tab: "documents", view: "document-types" },
    newSettingsOnly: true,
    keywords: ["document type", "kinds of documents", "bylaws", "categories"],
    // `chapter-document.controller.ts`: reads `members:view`, writes add
    // `chapter_docs:manage`.
    requires: ["members:view", "chapter_docs:manage"],
    module: "documents",
    web: { page: "documents" },
  },
  {
    id: "drive-folder",
    label: "Google Drive folder",
    area: "chapter",
    section: "Documents",
    home: { page: "resources", tab: "documents", view: "drive" },
    newSettingsOnly: true,
    keywords: [
      "google drive",
      "drive",
      "folder",
      "connect drive",
      "sync",
      "drive access",
      "sharing",
    ],
    // `google-drive.controller.ts` carries `chapter_docs:manage`.
    requires: ["chapter_docs:manage"],
    module: "documents",
    web: { page: "documents" },
  },
  {
    id: "export-reports",
    label: "Export reports",
    area: "chapter",
    section: "Reports",
    home: { page: "reports" },
    keywords: ["csv", "spreadsheet", "download", "attendance report"],
    requires: ["reports:export"],
    module: "reports",
    web: { page: "reports", params: { page: "reports" } },
  },
];

const PERSONAL_ENTRIES: readonly SettingEntry[] = [
  {
    // Web has no push switch: a browser asks for its own.
    id: "push",
    label: "Push notifications",
    area: "personal",
    section: "Notifications",
    home: { page: "notifications" },
    keywords: ["notifications", "alerts", "notify", "sounds"],
    phone: { screen: "/preferences", page: "notifications", anchor: "push" },
  },
  {
    id: "quiet-hours",
    label: "Quiet hours",
    area: "personal",
    section: "Notifications",
    home: { page: "notifications" },
    keywords: ["do not disturb", "dnd", "sleep", "mute", "silence", "night"],
    web: { page: "notifications", anchor: "quiet-hours" },
    phone: {
      screen: "/preferences",
      page: "notifications",
      anchor: "quiet-hours",
    },
  },
  {
    id: "chat-notifications",
    label: "Messages",
    area: "personal",
    section: "Notifications",
    home: { page: "notifications" },
    keywords: [
      "chat messages",
      "chat notifications",
      "mentions only",
      "all messages",
      "notify",
      "notification level",
    ],
    web: { page: "notifications", anchor: "chat-level-legend" },
    phone: {
      screen: "/preferences",
      page: "notifications",
      anchor: "chat-messages",
    },
  },
  {
    id: "reaction-notifications",
    label: "Reactions",
    area: "personal",
    section: "Notifications",
    home: { page: "notifications" },
    newSettingsOnly: true,
    keywords: ["reaction notifications", "emoji", "likes"],
    web: { page: "notifications", anchor: "chapter-alerts" },
    phone: {
      screen: "/preferences",
      page: "notifications",
      anchor: "chapter-alerts",
    },
  },
  {
    id: "chapter-alerts",
    label: "Chapter notifications",
    area: "personal",
    section: "Notifications",
    home: { page: "notifications" },
    keywords: [
      "notifications",
      "alerts",
      "event reminders",
      "task reminders",
      "points",
      "service hours",
      "payments",
      "new members",
      "weekly recap",
      "alert types",
    ],
    web: { page: "notifications", anchor: "chapter-alerts" },
    phone: {
      screen: "/preferences",
      page: "notifications",
      anchor: "chapter-alerts",
    },
  },
  {
    // The list Notifications opens of the channels and messages you muted
    // or changed (#7900's `conversations` view). Until 2026-12-19 search
    // couldn't reach it, so "mute" found only Quiet hours. Today's pages
    // have no such list.
    id: "conversations-you-changed",
    label: "Conversations you changed",
    area: "personal",
    section: "Notifications",
    home: { page: "notifications", view: "conversations" },
    newSettingsOnly: true,
    keywords: [
      "mute",
      "muted",
      "unmute",
      "muted channels",
      "muted chats",
      "channel notifications",
    ],
    web: { page: "notifications" },
  },
  {
    id: "chat-density",
    label: "Chat density",
    area: "personal",
    section: "Chat",
    home: { page: "chat" },
    keywords: ["compact", "cozy", "spacing", "layout", "dense", "appearance"],
    web: { page: "chat", anchor: "chat-density" },
    phone: { screen: "/preferences", page: "chat", anchor: "chat-density" },
  },
  {
    id: "autoplay-gifs",
    label: "Play GIFs automatically",
    area: "personal",
    section: "Chat",
    home: { page: "chat" },
    keywords: ["gif", "animation", "autoplay", "motion", "animated"],
    web: { page: "chat", anchor: "autoplay-gifs" },
    phone: { screen: "/preferences", page: "chat", anchor: "autoplay-gifs" },
  },
  {
    id: "read-receipts",
    label: "Read receipts",
    area: "personal",
    section: "Chat",
    home: { page: "chat" },
    keywords: ["seen", "read status", "privacy"],
    web: { page: "chat", anchor: "read-receipts" },
    phone: { screen: "/preferences", page: "chat", anchor: "read-receipts" },
  },
  {
    id: "findable",
    label: "Let people find me",
    area: "personal",
    section: "Chat",
    home: { page: "chat" },
    newSettingsOnly: true,
    needsFindable: true,
    keywords: [
      "other chapters",
      "findable",
      "find me",
      "visibility",
      "privacy",
      "message requests",
    ],
    web: { page: "chat", anchor: "findable" },
    phone: { screen: "/preferences", page: "chat", anchor: "findable" },
  },
  {
    // Your density (#7947; corners and spacing until then, #6720),
    // Appearance's one setting since it moved into the window (3F10,
    // #7452). Today's Settings has no such choice, so only the new one
    // lists it; `web` names today's nearest page, Chat, where today's
    // `?section=appearance` opens.
    id: "density",
    label: "Density",
    area: "personal",
    section: "Appearance",
    home: { page: "appearance" },
    newSettingsOnly: true,
    keywords: [
      "appearance",
      "density",
      "spacing",
      "compact",
      "comfortable",
      "roomy",
      "dense",
      "look",
    ],
    web: { page: "chat" },
  },
  {
    id: "linked-apps",
    label: "Linked apps",
    area: "personal",
    section: "Linked apps",
    home: { page: "linked-apps" },
    keywords: ["discord", "google", "connect", "integrations", "link account"],
    web: { page: "apps", anchor: "linked-apps" },
    phone: { screen: "/preferences", page: "apps", anchor: "linked-apps" },
  },
  {
    id: "calendar",
    label: "Calendar apps",
    area: "personal",
    section: "Linked apps",
    home: { page: "linked-apps" },
    keywords: [
      "calendar",
      "google calendar",
      "subscribe",
      "ical",
      "sync",
      "calendar feed",
      "outlook",
      "apple calendar",
    ],
    web: { page: "apps", anchor: "linked-apps" },
    phone: { screen: "/preferences", page: "apps", anchor: "linked-apps" },
  },
  {
    // #9371: your own Claude, asking Frapp. The page and its row are there
    // for whoever the chapter lets connect one.
    id: "claude",
    label: "Claude",
    area: "personal",
    section: "Linked apps",
    home: { page: "linked-apps", view: "claude" },
    requires: ["ai:connect"],
    chapterOnly: true,
    newSettingsOnly: true,
    keywords: ["anthropic", "ai app", "connector", "mcp", "chatgpt", "connect"],
    web: { page: "apps", anchor: "linked-apps" },
  },
  {
    id: "frapp-ai",
    label: "Frapp Intelligence",
    area: "personal",
    section: "Frapp Intelligence",
    home: { page: "intelligence" },
    keywords: ["ai", "ask frapp", "assistant", "consent"],
    needsAi: true,
    web: { page: "ai", anchor: "ai" },
    phone: { screen: "/preferences", page: "ai", anchor: "ai" },
  },
  {
    // Delete your threads (R15Settings, Paul's pick of November 30): only
    // the new Settings has it (`newSettingsOnly`), so today's search never
    // sends anyone to a page without it.
    id: "delete-history",
    label: INTELLIGENCE_PAGE_WORDS.deleteHistory,
    area: "personal",
    section: "Frapp Intelligence",
    home: { page: "intelligence" },
    keywords: [
      "delete threads",
      "clear threads",
      "ask history",
      "clear chats",
      "delete chats",
      "ai history",
    ],
    needsAi: true,
    newSettingsOnly: true,
    web: { page: "ai", anchor: "ai" },
    phone: { screen: "/preferences", page: "ai", anchor: "ai" },
  },
  {
    id: "sign-in",
    label: "Sign in",
    area: "personal",
    section: "Account",
    home: { page: "account" },
    keywords: ["password", "email", "google sign in", "apple sign in", "login"],
    web: { page: "account", anchor: "account" },
    phone: { screen: "/preferences", page: "account", anchor: "sign-in" },
  },
  {
    id: "contact-emails",
    label: "Contact emails",
    area: "personal",
    section: "Account",
    home: { page: "account" },
    newSettingsOnly: true,
    keywords: [
      "preferred email",
      "second email",
      "personal email",
      "school email",
      "share email",
      "council",
    ],
    web: { page: "account", anchor: "account" },
  },
  {
    // Signed-in devices (#6564, `N-PhoneStates`): where a lost phone gets
    // signed out. Today's Settings has no such page, so only the new one
    // lists it; `web` names today's nearest page, Account.
    id: "signed-in-devices",
    label: "Signed-in devices",
    area: "personal",
    section: "Account",
    home: { page: "devices" },
    newSettingsOnly: true,
    keywords: [
      "devices",
      "sessions",
      "signed in",
      "lost phone",
      "log out",
      "where am i signed in",
    ],
    web: { page: "account", anchor: "account" },
  },
  {
    id: "sign-out-everywhere",
    label: "Sign out everywhere else",
    area: "personal",
    section: "Account",
    home: { page: "devices" },
    newSettingsOnly: true,
    keywords: ["log out everywhere", "other devices", "sign out all"],
    web: { page: "account", anchor: "account" },
  },
  {
    id: "sign-out",
    label: "Sign out",
    area: "personal",
    section: "Account",
    home: { page: "account" },
    keywords: ["log out", "logout", "sign off"],
    web: { page: "account", anchor: "account" },
    phone: { screen: "/preferences", page: "account", anchor: "sign-out" },
  },
  {
    id: "delete-account",
    label: "Delete account",
    area: "personal",
    section: "Account",
    home: { page: "account" },
    keywords: ["remove account", "close account", "deactivate", "erase data"],
    web: { page: "account", anchor: "account" },
    phone: {
      screen: "/preferences",
      page: "account",
      anchor: "delete-account",
    },
  },
  {
    id: "blocked-members",
    label: "Blocked members",
    area: "personal",
    section: "Blocked members",
    home: { page: "chat", view: "blocked" },
    keywords: ["block", "unblock", "blocked users"],
    web: { page: "blocked", anchor: "blocked-members" },
    phone: { screen: "/preferences", anchor: "blocked" },
  },
];

export const SETTINGS_INDEX: readonly SettingEntry[] = [
  ...CHAPTER_ENTRIES,
  ...PERSONAL_ENTRIES,
];

const BY_ID: ReadonlyMap<string, SettingEntry> = new Map(
  SETTINGS_INDEX.map((entry) => [entry.id, entry]),
);

/**
 * A module's entry: its page, lit at its switch. Settings search, chat's
 * ops-setup nudge and old `?module=` links all land on a module's switch
 * through it (#5634).
 */
export function moduleSettingId(moduleKey: string): string {
  return `module-${moduleKey}`;
}

export function settingEntryById(
  id: string | null | undefined,
): SettingEntry | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/**
 * The mark a Settings page puts on what draws an entry (#7900): web spreads
 * `settingMark(id)` (a `data-setting` attribute) on the section, row or
 * field, the phone passes `settingTestId(id)` as its `testID`. Each app's
 * `settings-drawn.spec.ts` holds every entry to a mark on its own page, so
 * an entry whose page never draws it fails there, and a mark naming no
 * entry fails too.
 */
export function settingMark(id: string): { "data-setting": string } {
  return { "data-setting": id };
}

/**
 * An entry's id where a page hands it on rather than marking it in place
 * (a table of a few rows, as Recruitment's days): the drawn specs read the
 * id by this name, as they read `settingMark`'s.
 */
export function settingId(id: string): string {
  return id;
}

/** A chapter word's entry (`vocab-pledge`), by its term in `CHAPTER_VOCABULARY_TERMS`. */
export function vocabularySettingId(termId: string): string {
  return `vocab-${termId}`;
}

/** The phone's mark for an entry: see `settingMark`. */
export function settingTestId(id: string): string {
  return `setting-${id}`;
}

export type SettingsSearchContext = {
  /** The viewer's grants; nothing chapter-side is listed while unknown. */
  permissions: readonly string[] | null | undefined;
  /**
   * Which platform is asking: web lists only what web can open. Left out,
   * whether the viewer can change it anywhere (the new Settings' pages,
   * `settings-pages.ts`).
   */
  platform?: "web" | "phone";
  /** Whether the server has AI (`aiAvailableFrom`), `true` only. */
  aiAvailable?: boolean;
  /** Whether they are offered the switch to be found (`useFindableOffered`). */
  findable?: boolean;
  /**
   * Whether the new Settings is asking (`useSettingsPages`): only it lists
   * the settings today's pages don't have (`newSettingsOnly`).
   */
  newSettings?: boolean;
  /** A module's switch; undefined while unresolved, which lists nothing gated. */
  isModuleEnabled?: (moduleKey: string) => boolean;
  /** Only this area, for a page that searches its own settings. */
  area?: SettingsArea;
  /** False for a council: its phone has no Chapter tab pages (`chapterOnly`). */
  chapterFeatures?: boolean;
};

/**
 * Where a setting opens on the phone for this tenant, or `undefined` when
 * only the web dashboard has it there: a council has no Chapter tab parts
 * that read the chapter's config (`chapterOnly`).
 */
export function settingPhoneTarget(
  entry: SettingEntry,
  options: { chapterFeatures?: boolean } = {},
): SettingEntry["phone"] {
  if (entry.phone?.chapterOnly && options.chapterFeatures === false) {
    return undefined;
  }
  return entry.phone;
}

/** Whether this viewer could change it, on this platform or on the web. */
export function isSettingListed(
  entry: SettingEntry,
  ctx: SettingsSearchContext,
): boolean {
  if (ctx.area && entry.area !== ctx.area) return false;
  if (ctx.platform === "web" && !entry.web) return false;
  if (entry.newSettingsOnly && !ctx.newSettings) return false;
  if (entry.needsAi && ctx.aiAvailable !== true) return false;
  if (entry.needsFindable && ctx.findable !== true) return false;
  if (entry.betaModule && isBetaOffModule(entry.betaModule)) return false;
  if (entry.module) {
    if (isBetaOffModule(entry.module)) return false;
    if (!ctx.isModuleEnabled?.(entry.module)) return false;
  }
  if (canChangeSetting(entry, ctx.permissions)) return true;
  // A reader's page is the new Settings' (#7900); today's frozen searches
  // keep listing only what the viewer can change.
  return (
    !!ctx.newSettings && !!entry.views && canAll(entry.views, ctx.permissions)
  );
}

/**
 * Whether this viewer can change a setting by its `requires`, not only
 * read it (#7900). Unknown permissions change nothing.
 */
export function canChangeSetting(
  entry: SettingEntry,
  permissions: readonly string[] | null | undefined,
): boolean {
  if (entry.requires === "president") return !!permissions?.includes("*");
  if (entry.requires) return canAll(entry.requires, permissions);
  return true;
}

/** Lower case, accents dropped, punctuation as spaces. */
export function normalizeSettingText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** A plural and its singular match each other ("roles", "role"). */
function stem(word: string): string {
  return word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
}

/** At most one letter added, dropped, changed or swapped. */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    // A swap of two neighbours.
    return (
      a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2)
    );
  }
  return a.length > b.length
    ? a.slice(i + 1) === b.slice(i)
    : a.slice(i) === b.slice(i + 1);
}

/** How well one typed word fits one word of the entry; 0 for not at all. */
function wordScore(token: string, word: string): number {
  if (word === token || stem(word) === stem(token)) return 1;
  if (word.startsWith(token)) return 0.8;
  // A typo, once the word is long enough that one letter can't change it.
  if (token.length >= 5) {
    if (withinOneEdit(stem(token), stem(word))) return 0.6;
    if (
      word.length > token.length &&
      withinOneEdit(token, word.slice(0, token.length))
    ) {
      return 0.5;
    }
  }
  return 0;
}

type Haystack = { words: readonly string[]; weight: number };

/** The words a thing is found by: its name first, then other words for it. */
export type SearchableWords = {
  label: string;
  keywords: readonly string[];
  /** Where it sits today (a setting's rail row), the weakest of the three. */
  section?: string;
};

function haystacksFor(words: SearchableWords): Haystack[] {
  const split = (text: string) => normalizeSettingText(text).split(" ");
  return [
    { words: split(words.label), weight: 3 },
    { words: words.keywords.flatMap(split), weight: 2 },
    ...(words.section ? [{ words: split(words.section), weight: 1 }] : []),
  ];
}

/**
 * How much of a thing a short search reads (Paul, 2026-12-19: "b" listed
 * twelve settings, most through a word nobody sees). One letter finds what
 * is named with it, as iOS Settings' and Discord's searches do; two read
 * its other words too ("ai", "qr", "pa" on the way to "password"); a
 * setting's rail row counts from the third.
 */
const NAME_ONLY_LENGTH = 1;
const NO_RAIL_LENGTH = 2;

/**
 * How well a thing fits the query, or 0 when a typed word matches nothing:
 * a setting (`scoreSetting`), a Settings page or a row beside them.
 */
export function scoreWords(words: SearchableWords, query: string): number {
  const needle = normalizeSettingText(query);
  if (!needle) return 0;
  const tokens = needle.split(" ");
  const all = haystacksFor(words);
  const haystacks =
    needle.length <= NAME_ONLY_LENGTH
      ? all.slice(0, 1)
      : needle.length <= NO_RAIL_LENGTH
        ? all.slice(0, 2)
        : all;
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const { words: inWords, weight } of haystacks) {
      for (const word of inWords) {
        best = Math.max(best, wordScore(token, word) * weight);
      }
    }
    if (best === 0) return 0;
    total += best;
  }
  const label = normalizeSettingText(words.label);
  if (label === needle) total += 10;
  else if (label.startsWith(needle)) total += 5;
  else if (
    words.keywords.some((keyword) => normalizeSettingText(keyword) === needle)
  ) {
    total += 3;
  }
  return total;
}

/** The entry's fit for the query, or 0 when a typed word matches nothing. */
export function scoreSetting(entry: SettingEntry, query: string): number {
  return scoreWords(entry, query);
}

export type SettingMatch = {
  entry: SettingEntry;
  /**
   * Where it lives: `"Chapter settings · Roles"` from today's pages
   * (`settingHint`), or `"Points and hours · Service hours"` where the new
   * tree names it by its home (`withHomeHints` in `settings-pages.ts`).
   */
  hint: string;
  /** False on the phone for a setting only the web dashboard changes. */
  opensHere: boolean;
};

export function settingHint(entry: SettingEntry): string {
  return `${SETTINGS_AREA_LABELS[entry.area]} · ${entry.section}`;
}

/**
 * The settings that match, best first, of those this viewer can change (or,
 * in the new Settings, read: `views`). Ties
 * keep the index's order, which is the pages' order.
 */
export function searchSettings(
  query: string,
  ctx: SettingsSearchContext,
  limit = 12,
): SettingMatch[] {
  if (!normalizeSettingText(query)) return [];
  return SETTINGS_INDEX.map((entry, index) => ({
    entry,
    index,
    score: isSettingListed(entry, ctx) ? scoreSetting(entry, query) : 0,
  }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ entry }) => ({
      entry,
      hint: settingHint(entry),
      opensHere:
        ctx.platform === "web"
          ? !!entry.web
          : ctx.platform === "phone"
            ? !!settingPhoneTarget(entry, {
                chapterFeatures: ctx.chapterFeatures,
              })
            : true,
    }));
}

/**
 * The dashboard address that opens a setting, lit: a path, so web can push it
 * and the phone can put its web origin in front.
 */
export function settingWebPath(entry: SettingEntry): string | null {
  if (!entry.web) return null;
  const params = new URLSearchParams();
  params.set(entry.area === "chapter" ? "tab" : "section", entry.web.page);
  for (const [key, value] of Object.entries(entry.web.params ?? {})) {
    params.set(key, value);
  }
  params.set("setting", entry.id);
  const path = entry.area === "chapter" ? "/settings" : "/preferences";
  return `${path}?${params.toString()}`;
}
