import {
  BUILT_SETTINGS_PAGES,
  settingsPageById,
  settingsPagePath,
} from "./settings-pages";
import {
  MODULE_HOMES,
  SETTINGS_INDEX,
  settingEntryById,
  type SettingEntry,
  type SettingHome,
  type SettingsArea,
} from "./settings-search";

/**
 * Old settings links in the new Settings (cutover 3F10, #7452). Today's app
 * keeps Chapter settings at `/settings?tab=&page=&tool=…` and your own at
 * `/preferences?section=`, and the phone at `/chapter-*`, `/module-settings`
 * and `/preferences?page=`. With the new app on, each opens its page in the
 * new Settings: web's window (`/settings/<page>`, `/settings/chapter/<page>`)
 * and the phone's page screen (`settingsPageRoute`).
 *
 * The map is the search index's (`settings-search.ts`): every entry pairs
 * the address it opens today (`web`, `phone`) with its page in the new
 * Settings (`home`), so an old address lands where its setting lives now.
 * One the index doesn't name falls back to the page its module or tab
 * belongs to (`MODULE_HOMES`), then to the group's first page.
 *
 * A page not built yet (`BUILT_SETTINGS_PAGES`) keeps opening today's page,
 * and so does an address naming something only today's page opens (a
 * sign-in's return): the new page would land without it. One channel's
 * settings is no page of Settings: web's switch sends it to the channel
 * with its details (`MOVED_ADDRESS_PARAMS` in `apps/web/frapp/preview.js`)
 * before the window reads it, and the phone hands it to the channel's
 * details (#6450). Discord import (`tool=discord-import`) opens Chat's view, carrying
 * its page and Discord's return with it (3H step 5, #7697). A study zone's
 * map editor (`page=study-zones&zone=<id|new>`, and `/geofences?zone=`,
 * which redirects there) opens the new one (#7713).
 */

/** Where an old link opens: a page of the new Settings, a group, or today's page. */
export type OldSettingsLink =
  | {
      to: "page";
      home: SettingHome;
      item?: string;
      /** Parameters the view reads itself, carried as they came. */
      carry?: Readonly<Record<string, string>>;
    }
  | { to: "group"; area: SettingsArea }
  | { to: "today" };

type Query = Readonly<Record<string, string | undefined>>;

/**
 * Today's tools and pages a Chapter settings `?page=` opens that are a view
 * of the new page (`?view=`), by `tab:page`. Everything else is read from
 * the index.
 */
const TOOL_VIEWS: Readonly<Record<string, SettingHome>> = {
  // Chat admin: the channels and the report queue (a new report's link).
  "chat:chat-admin": { page: "chapter-chat", tab: "chat", view: "channels" },
  "chat:reports": { page: "chapter-chat", tab: "chat", view: "reports" },
  "points:points-ledger": {
    page: "points-and-hours",
    tab: "points",
    view: "ledger",
  },
  "points:goal-points": {
    page: "points-and-hours",
    tab: "points",
    view: "goal-points",
  },
  "hours:service-history": {
    page: "points-and-hours",
    tab: "service",
    view: "service-history",
  },
  "hours:goal-service": {
    page: "points-and-hours",
    tab: "service",
    view: "goal-service",
  },
  "hours:goal-study": {
    page: "points-and-hours",
    tab: "study",
    view: "goal-study",
  },
  "geofences:study-zones": {
    page: "points-and-hours",
    tab: "study",
    view: "study-zones",
  },
  "rush:interest-form": { page: "recruitment", view: "interest-form" },
};

/**
 * Today's tabs and phone screens whose page the index can't name by itself:
 * Semester's one entry is its Start a new semester, but the tab is the
 * whole page; the phone's Organization type screen holds a setting the
 * index opens from Chapter settings' row.
 */
const TAB_HOMES: Readonly<Record<string, SettingHome>> = {
  semester: { page: "semester" },
};
const PHONE_ROUTE_HOMES: Readonly<Record<string, SettingHome>> = {
  "/chapter-type": { page: "chapter-profile", view: "type" },
};

/** The report queue: where a new report's notification opens (`chat_reports`). */
export const CHAT_REPORTS_HOME: SettingHome = TOOL_VIEWS["chat:reports"]!;

/**
 * Chapter settings' parameters the new Settings reads. `from` rode on old
 * links (`?from=app`) and means nothing now. `checkout` is Stripe's return
 * (`billingReturnUrl`), which Plan and billing reads to wait out the
 * webhook (#860, #7713): it is carried there and to no other page. `zone`
 * is read on the Study zones page only (`studyZoneLink`, #7713), and New's
 * mark (`new`) is read and ignored (#7713). Any other parameter (a channel,
 * a tool, a ledger's member, Discord's return) names something only today's
 * page acts on.
 */
const READ_ON_SETTINGS = [
  "tab",
  "page",
  "tier",
  "role",
  "group",
  "groups",
  "class",
  "field",
  "setting",
  "module",
  "from",
  "checkout",
  "zone",
  // New's mark (#7713): nothing reads it on today's Chapter settings and
  // nothing mints it, so it opens the page the rest of the query names.
  "new",
] as const;

/**
 * Stripe's return (`/settings?tab=billing&checkout=…`) on Plan and billing,
 * carrying `checkout` for the page's wait. A `checkout` on any other page
 * stays on today's, which is the page that reads it there.
 */
function withCheckout(
  link: OldSettingsLink,
  checkout: string | undefined,
): OldSettingsLink {
  if (checkout === undefined) return link;
  if (link.to !== "page" || link.home.page !== "billing" || link.home.view) {
    return { to: "today" };
  }
  return { ...link, carry: { ...link.carry, checkout } };
}

/**
 * Discord import (3H step 5, #7697): today's `tool=discord-import` opens
 * Chat's Discord import view. It reads its own page (`page=issues`, what
 * didn't come over) and Discord's return: `discord`, the outcome's code,
 * and `handshake`, the one-time token the view spends and strips. `wizard`
 * rode on an older return and still marks one.
 */
const DISCORD_IMPORT_TOOL = "discord-import";
const DISCORD_IMPORT_HOME: SettingHome = {
  page: "chapter-chat",
  tab: "chat",
  view: "discord-import",
};
const DISCORD_IMPORT_CARRIES = ["page", "discord", "handshake", "wizard"];
const READ_ON_DISCORD_IMPORT = [
  "tab",
  "tool",
  "from",
  "setting",
  ...DISCORD_IMPORT_CARRIES,
];

function discordImportLink(query: Query): OldSettingsLink {
  if (!readsAll(query, READ_ON_DISCORD_IMPORT)) return { to: "today" };
  const carry = Object.fromEntries(
    DISCORD_IMPORT_CARRIES.flatMap((key) => {
      const value = query[key];
      return value === undefined ? [] : [[key, value]];
    }),
  );
  const link = onPage(DISCORD_IMPORT_HOME);
  return link.to === "page" && Object.keys(carry).length > 0
    ? { ...link, carry }
    : link;
}

/** Your own settings' parameters the new Settings reads. */
const READ_ON_PREFERENCES = ["section", "setting"] as const;

/**
 * Retired `?section=` addresses and where they open, as today's page reads
 * them (`personal-settings-sections.ts` in `apps/web`): a Discord or Google
 * Calendar sign-in started before a rename still returns to one.
 */
const SECTION_ALIASES: Readonly<Record<string, string>> = {
  discord: "apps",
  alerts: "notifications",
  appearance: "chat",
  calendar: "apps",
};

/** Lands an old link on a page only once that page is built. */
function onPage(home: SettingHome | undefined, item?: string): OldSettingsLink {
  if (!home) return { to: "today" };
  if (!BUILT_SETTINGS_PAGES.includes(home.page)) return { to: "today" };
  return item ? { to: "page", home, item } : { to: "page", home };
}

/**
 * A page of today's app as the index names it, `web.page` on web or the
 * phone's screen: the entry whose extra parameters all match the address
 * (the most of them first), else the page's own entry, one that opens no
 * list of its own before one that does.
 */
function homeFromEntries(
  entries: readonly SettingEntry[],
  params: (entry: SettingEntry) => Readonly<Record<string, string>> | undefined,
  query: Query,
): SettingHome | undefined {
  const specific = entries
    .map((entry) => ({ entry, wants: Object.entries(params(entry) ?? {}) }))
    .filter(
      ({ wants }) =>
        wants.length > 0 && wants.every(([key, value]) => query[key] === value),
    )
    .sort((a, b) => b.wants.length - a.wants.length)[0];
  if (specific) return specific.entry.home;
  const plain = entries.filter(
    (entry) => Object.keys(params(entry) ?? {}).length === 0,
  );
  const page = plain.find((entry) => !entry.home.view) ?? plain[0];
  return page?.home;
}

/** An entry a link names by `?setting=`, in this group. */
function namedSetting(
  id: string | undefined,
  area: SettingsArea,
): SettingHome | undefined {
  const entry = settingEntryById(id);
  return entry?.area === area ? entry.home : undefined;
}

/**
 * The item views of Roles and Members (`?view=&item=`) that today's
 * Chapter settings names by its own parameter.
 */
function itemView(query: Query): OldSettingsLink | undefined {
  const views: [string, SettingHome][] = [
    ["tier", { page: "roles", view: "tier" }],
    ["role", { page: "roles", view: "role" }],
    ["class", { page: "members", view: "classes" }],
    ["field", { page: "members", view: "fields" }],
  ];
  for (const [key, home] of views) {
    const item = query[key];
    if (item) return onPage(home, item);
  }
  // Groups are retired (#6290): an old group's link opens Roles' groups.
  if (query.group !== undefined || query.groups !== undefined) {
    return onPage({ page: "roles", view: "groups" });
  }
  return undefined;
}

/**
 * Today's study zone editor (`page=study-zones&zone=<id>`, `zone=new` for
 * a new one, #6049): the new Study zones view's map editor on that zone
 * (`item`, #7713). A `zone` on any other page names nothing it opens.
 */
function studyZoneLink(query: Query): OldSettingsLink {
  const home =
    namedSetting(query.setting, "chapter") ??
    (query.page ? TOOL_VIEWS[`${query.tab}:${query.page}`] : undefined);
  return home?.view === "study-zones" && query.zone
    ? onPage(home, query.zone)
    : { to: "today" };
}

/** Today's Chapter settings (`/settings?tab=…`) in the new Settings. */
function chapterLink(query: Query): OldSettingsLink {
  if (query.zone !== undefined) return studyZoneLink(query);
  const named = namedSetting(query.setting, "chapter");
  if (named) return onPage(named);
  const items = itemView(query);
  if (items) return items;
  const tab = query.tab;
  const moduleKey = query.module;
  if (!tab) {
    return moduleKey && MODULE_HOMES[moduleKey]
      ? onPage(MODULE_HOMES[moduleKey])
      : { to: "group", area: "chapter" };
  }
  const tool = query.page ? TOOL_VIEWS[`${tab}:${query.page}`] : TAB_HOMES[tab];
  if (tool) return onPage(tool);
  const home =
    homeFromEntries(
      SETTINGS_INDEX.filter(
        (entry) => entry.area === "chapter" && entry.web?.page === tab,
      ),
      (entry) => entry.web?.params,
      query,
    ) ?? MODULE_HOMES[tab];
  return home ? onPage(home) : { to: "group", area: "chapter" };
}

/** Today's own settings (`/preferences?section=…`) in the new Settings. */
function personalLink(query: Query): OldSettingsLink {
  const named = namedSetting(query.setting, "personal");
  if (named) return onPage(named);
  const raw = query.section;
  if (!raw) return { to: "group", area: "personal" };
  const section = Object.hasOwn(SECTION_ALIASES, raw)
    ? SECTION_ALIASES[raw]
    : raw;
  const home = homeFromEntries(
    SETTINGS_INDEX.filter(
      (entry) => entry.area === "personal" && entry.web?.page === section,
    ),
    () => undefined,
    query,
  );
  return home ? onPage(home) : { to: "group", area: "personal" };
}

/** Whether a query holds only the parameters the new Settings reads. */
function readsAll(query: Query, known: readonly string[]): boolean {
  return Object.keys(query).every((key) => known.includes(key));
}

/**
 * Where an old web address of Settings opens in the new one: today's
 * `/settings?tab=…` (Chapter settings, and every route that redirects to it:
 * `/chat-admin`, `/reports`, `/roles`, `/billing`) or `/preferences?section=`
 * (sent on to `/settings` with its query, `preview.js`). `null` for an
 * address naming nothing old, which opens the window as it is.
 */
export function oldSettingsWebLink(query: Query): OldSettingsLink | null {
  const keys = Object.keys(query);
  if (keys.length === 0) return null;
  if (query.section !== undefined) {
    return readsAll(query, READ_ON_PREFERENCES)
      ? personalLink(query)
      : { to: "today" };
  }
  if (!keys.some((key) => key !== "from")) return null;
  if (query.tool === DISCORD_IMPORT_TOOL) return discordImportLink(query);
  return readsAll(query, READ_ON_SETTINGS)
    ? withCheckout(chapterLink(query), query.checkout)
    : { to: "today" };
}

/**
 * Whether an old web link was to your own settings (`?section=`) or to
 * Chapter settings: where today's page is, for one that stays there.
 */
export function oldSettingsWebRoute(
  query: Query,
): "/preferences" | "/settings" {
  return query.section !== undefined ? "/preferences" : "/settings";
}

/** A page of the new Settings as its web address, with its tab, view and item. */
export function oldSettingsWebPath(
  link: Exclude<OldSettingsLink, { to: "today" }>,
): string {
  if (link.to === "group") {
    return link.area === "chapter" ? "/settings/chapter" : "/settings";
  }
  const params = new URLSearchParams();
  if (link.home.tab) params.set("tab", link.home.tab);
  if (link.home.view) params.set("view", link.home.view);
  if (link.item) params.set("item", link.item);
  for (const [key, value] of Object.entries(link.carry ?? {})) {
    params.set(key, value);
  }
  const path = settingsPagePath(settingsPageById(link.home.page));
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

/**
 * Where a whole old web address of Settings (`/settings?tab=billing`) opens
 * in the new one: its page's address, `/settings` for one naming nothing
 * old, or `null` for one the window still leaves on today's page. Read by
 * the flip map (`apps/web/frapp/flip-map.ts`) and the new tree's `/billing`
 * (#7918), so the two never disagree.
 */
export function oldSettingsAddressTarget(address: string): string | null {
  const query = Object.fromEntries(
    new URL(address, "https://frapp.invalid").searchParams,
  );
  const link = oldSettingsWebLink(query);
  if (link === null) return "/settings";
  return link.to === "today" ? null : oldSettingsWebPath(link);
}

/** The phone's routes of today's settings that open their page in the new Settings. */
export const OLD_PHONE_SETTINGS_ROUTES = [
  "/preferences",
  "/chapter-settings",
  "/chapter-mark",
  "/chapter-identity",
  "/chapter-type",
  "/chapter-vocabulary",
  "/chapter-roles",
  "/chapter-logs",
  "/chapter-privacy",
  "/chapter-ai",
  "/module-settings",
  "/channel-settings",
] as const;

export type OldPhoneSettingsRoute = (typeof OLD_PHONE_SETTINGS_ROUTES)[number];

/**
 * The params every old phone route may carry: a search's `setting`, and the
 * mark an arrival from outside carries (`from=link`, `lib/links` in
 * `apps/mobile`).
 */
const READ_ON_PHONE = ["setting", "from"] as const;
const PHONE_ROUTE_PARAMS: Partial<
  Record<OldPhoneSettingsRoute, readonly string[]>
> = {
  "/preferences": ["page"],
  "/module-settings": ["module", "page"],
};

/**
 * Where a phone route of today's settings opens in the new Settings, by its
 * route and params. One channel's settings (`/channel-settings`) is no page
 * of Settings, so it answers today's screen here; the phone's hand-off and
 * flip map open the channel's details for it instead
 * (`apps/mobile/lib/links/settings-handoff.tsx`, #6450).
 */
export function oldPhoneSettingsLink(
  route: OldPhoneSettingsRoute,
  query: Query,
): OldSettingsLink {
  if (route === "/channel-settings") return { to: "today" };
  // A param the new page doesn't read (a sign-in's return, say) is today's.
  if (
    !readsAll(query, [...READ_ON_PHONE, ...(PHONE_ROUTE_PARAMS[route] ?? [])])
  ) {
    return { to: "today" };
  }
  if (route === "/preferences") {
    const named = namedSetting(query.setting, "personal");
    if (named) return onPage(named);
    if (!query.page) return { to: "group", area: "personal" };
    const home = homeFromEntries(
      SETTINGS_INDEX.filter(
        (entry) =>
          entry.area === "personal" &&
          entry.phone?.screen === "/preferences" &&
          entry.phone.page === query.page,
      ),
      () => undefined,
      query,
    );
    return home ? onPage(home) : { to: "group", area: "personal" };
  }
  if (route === "/chapter-settings") {
    const named = namedSetting(query.setting, "chapter");
    return named ? onPage(named) : { to: "group", area: "chapter" };
  }
  if (route === "/module-settings") {
    const moduleKey = query.module ?? "";
    const tool = query.page
      ? TOOL_VIEWS[`${moduleKey}:${query.page}`]
      : undefined;
    if (tool) return onPage(tool);
    const home =
      homeFromEntries(
        SETTINGS_INDEX.filter(
          (entry) =>
            entry.phone?.screen === "/module-settings" &&
            entry.phone.params?.module === moduleKey,
        ),
        // The module is the route's; the rest pick a page of it.
        (entry) =>
          Object.fromEntries(
            Object.entries(entry.phone?.params ?? {}).filter(
              ([key]) => key !== "module",
            ),
          ),
        query,
      ) ?? MODULE_HOMES[moduleKey];
    return home ? onPage(home) : { to: "group", area: "chapter" };
  }
  const home =
    PHONE_ROUTE_HOMES[route] ??
    homeFromEntries(
      SETTINGS_INDEX.filter((entry) => entry.phone?.screen === route),
      () => undefined,
      query,
    );
  return home ? onPage(home) : { to: "group", area: "chapter" };
}
