import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import {
  matchHas,
  prepareDestination,
} from "next/dist/shared/lib/router/utils/prepare-destination";
import { GOOGLE_CALENDAR_RETURN_PARAMS } from "@repo/hooks";
import { FOUND_PATH } from "@repo/hooks/founding";
import {
  studyZoneOutlineAddress,
  studyZonesAddress,
} from "@repo/hooks/points-tools";
import {
  oldSettingsAddressTarget,
  oldSettingsWebLink,
  oldSettingsWebPath,
} from "@repo/hooks/settings-old-links";
import {
  BUILT_SETTINGS_PAGES,
  settingsPageById,
  settingsPagePath,
} from "@repo/hooks/settings-pages";
import { CHAT_DETAILS_PANE } from "@repo/validation/web-addresses";
import nextConfig from "../next.config.js";
import { CREATE_CHAPTER_PATH } from "@/lib/auth/join-visit";
import { rootTarget } from "@/lib/auth/root-redirect";
import { answeredHere } from "@/lib/release-ring.js";
import {
  CHAT_SETTINGS_PATH,
  REPORTS_SETTINGS_PATH,
  STUDY_ZONES_SETTINGS_PATH,
} from "@/lib/settings/settings-paths";
import { STANDING_DOORS, standingHref } from "@/lib/standing/standing-doors";
import {
  AUTH_FLIP_MAP,
  PREFERENCES_RETURNS,
  WEB_FLIP_MAP,
  flipRedirects,
  type FlipEntry,
} from "./flip-map.js";
import {
  BACKWORK_CLEANUP_PATH,
  BACKWORK_UPLOAD_PATH,
  BACKWORK_VIEW_PATH,
} from "./resources/backwork/backwork-paths";
import { MINUTES_PATH, NEW_MINUTES_PATH } from "./resources/resource-paths";
import { HOME_PATH, NO_ACCESS_PATH, SIGN_IN_PATH } from "./routes";
import { profilePath } from "./shell/pages";
import { NEW_TASK_INTENT, calendarPostingPath } from "./tasks/task-paths";

/**
 * The old web app's addresses since the flip (#6460): every one in the
 * inventory, `WEB_FLIP_MAP` and `AUTH_FLIP_MAP`, and every query rule
 * (`by`), lands on a page of the new tree that opens what it names (#6460's
 * acceptance: "Every old URL and deep link in the inventory lands somewhere
 * sensible (a test walks them)"). Walked through the redirects
 * `next.config.js` serves, as Next's own router matches them.
 */

const APP = path.resolve(__dirname, "../app");
const FRAPP = path.join(APP, "(frapp)");
const BASE = "https://frapp.invalid";

/** Each page under `dir`, as its route (route groups add no segment). */
function pagesUnder(dir: string, prefix = ""): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      const group = name.startsWith("(") && name.endsWith(")");
      return pagesUnder(full, group ? prefix : `${prefix}/${name}`);
    }
    return name === "page.tsx" ? [prefix || "/"] : [];
  });
}

/** The new tree's pages, the catch-all left out: it answers only a 404. */
const PAGES = pagesUnder(FRAPP).filter((route) => !route.includes("[..."));

/** Whether a page of the new tree answers `pathname`. */
function served(pathname: string): boolean {
  return PAGES.some((route) =>
    new RegExp(`^${route.replace(/\[\w+\]/g, "[^/]+")}$`).test(pathname),
  );
}

/** The Settings window's addresses: its two lists and each built page. */
const WINDOW_PATHS = [
  "/settings",
  "/settings/chapter",
  ...BUILT_SETTINGS_PAGES.map((id) => settingsPagePath(settingsPageById(id))),
];

/**
 * What a page of the window reads from its address (`oldSettingsWebPath`):
 * its tab, view and item, and what a view reads itself: Linked apps
 * (Discord's return), Plan and billing (a Stripe return's
 * `checkout`) and Linked apps (Google Calendar's return) (#7713).
 */
const WINDOW_PARAMS = [
  "tab",
  "view",
  "item",
  "page",
  "discord",
  "handshake",
  "wizard",
  "checkout",
  ...GOOGLE_CALENDAR_RETURN_PARAMS,
];

/**
 * The parameters each page of the new tree opens, for the ones a rule
 * names (written as the preview's `LEARNED_ADDRESS_PARAMS` before the flip).
 */
const OPENS: Readonly<Record<string, readonly string[]>> = {
  "/messages": ["channel", "thread", "message", "new"],
  "/chat": ["channel", "thread", "message", "pane"],
  "/events": [
    ...["event", "excuse", "day", "tab", "part", "minutes", "attend"],
    ...["task", "view", "whose", "new", "edit", "posting", "duplicate"],
    ...["who", "full", "meeting", "suggestion"],
  ],
  "/documents": [
    "folder",
    "document",
    "panel",
    "access",
    "view",
    "type",
    "new",
  ],
  "/rush": ["prospect", "view", "new"],
  "/members": ["tab", "member", "sort", "new"],
  "/profile": ["open", "new"],
  "/photos": ["album", "panel"],
};

/** Fails unless `to` is a page the new tree serves that opens its query. */
function expectServes(from: string, to: string) {
  const url = new URL(to, BASE);
  expect(served(url.pathname), `${from} lands on ${to}, no page`).toBe(true);
  const reads = WINDOW_PATHS.includes(url.pathname)
    ? WINDOW_PARAMS
    : (OPENS[url.pathname] ?? []);
  for (const key of url.searchParams.keys()) {
    expect(reads, `${url.pathname} doesn't open ?${key}= (${from})`).toContain(
      key,
    );
  }
}

type Condition = { type: string; key: string; value?: string };
type Rule = {
  source: string;
  has?: Condition[];
  missing?: Condition[];
  destination: string;
};
type RouteHas = NonNullable<Parameters<typeof matchHas>[2]>;

const RULES = (await nextConfig.redirects!()) as Rule[];

/** Where Next sends `address` (path and query), or `null` when it doesn't. */
function redirectedTo(address: string): string | null {
  const url = new URL(address, BASE);
  const query = Object.fromEntries(url.searchParams);
  const request = { headers: {} } as Parameters<typeof matchHas>[0];
  for (const rule of RULES) {
    const params = getPathMatch(rule.source, {
      strict: true,
      removeUnnamedParams: true,
    })(url.pathname);
    if (!params) continue;
    const matched = matchHas(
      request,
      query,
      rule.has as RouteHas | undefined,
      rule.missing as RouteHas | undefined,
    );
    if (!matched) continue;
    const { parsedDestination } = prepareDestination({
      appendParamsToQuery: false,
      destination: rule.destination,
      params: { ...params, ...matched },
      query,
    });
    const search = new URLSearchParams(
      parsedDestination.query as Record<string, string>,
    ).toString();
    return search
      ? `${parsedDestination.pathname}?${search}`
      : (parsedDestination.pathname ?? null);
  }
  return null;
}

/** A sample address for one `by` match, and its target with the value in. */
function sample(route: string, match: string, to: string) {
  const [key, value = "v1"] = match.split("=");
  return {
    address: `${route.replace(/\[(\w+)\]/g, "$1-1")}?${key}=${value}`,
    target: to.replace(`:${key}`, value),
  };
}

/** Whether `actual` is `target`, the address's own query riding along. */
function expectLandsAt(actual: string | null, target: string, from: string) {
  expect(actual, `${from} isn't redirected`).not.toBeNull();
  const got = new URL(actual!, BASE);
  const want = new URL(target, BASE);
  expect(got.pathname, from).toBe(want.pathname);
  for (const [key, value] of want.searchParams) {
    expect(got.searchParams.get(key), `${from} ?${key}=`).toBe(value);
  }
}

const MAPS = [
  ["WEB_FLIP_MAP", WEB_FLIP_MAP],
  ["AUTH_FLIP_MAP", AUTH_FLIP_MAP],
] as const;
const ENTRIES = MAPS.flatMap(([, map]) =>
  Object.entries(map as Readonly<Record<string, FlipEntry>>),
);

describe("every old web address lands on a page of the new tree", () => {
  it("names the old app's pages", () => {
    expect(Object.keys(WEB_FLIP_MAP).length).toBeGreaterThan(30);
    for (const route of ["/activity", "/meetings/[id]/notes", "/check-in"]) {
      expect(WEB_FLIP_MAP).toHaveProperty([route]);
    }
    for (const route of ["/sign-in", "/sign-up", "/join", "/no-access"]) {
      expect(AUTH_FLIP_MAP).toHaveProperty([route]);
    }
  });

  // Every page the old app had on the day of the flip (#6460), frozen here
  // because its files are gone: each is a map entry or a page of the new
  // tree at the same address, so dropping an entry from either map fails
  // rather than sending its bookmarks to the not-found page.
  const OLD_APP_PAGES = [
    "/",
    "/activity",
    "/affiliations",
    "/alumni",
    "/ask",
    "/backwork",
    "/backwork/upload",
    "/billing",
    "/chapters",
    "/chat",
    "/chat-admin",
    "/check-in",
    "/desktop-sign-in",
    "/discord-import",
    "/documents",
    "/events",
    "/f/[slug]",
    "/geofences",
    "/join",
    "/meetings",
    "/meetings/[id]",
    "/meetings/[id]/notes",
    "/meetings/[id]/transcript",
    "/members",
    "/messages",
    "/no-access",
    "/photos",
    "/points",
    "/preferences",
    "/profile",
    "/recruitment/confirm",
    "/reports",
    "/roles",
    "/rush",
    "/service",
    "/settings",
    "/sign-in",
    "/sign-up",
    "/start-council",
    "/study",
    "/tasks",
    "/welcome",
    "/whats-new",
    "/withdraw",
  ];
  it("keeps every page the old app had (frozen at the flip)", () => {
    expect(OLD_APP_PAGES).toHaveLength(44);
    const mapped = new Set(ENTRIES.map(([route]) => route));
    for (const route of OLD_APP_PAGES) {
      if (route === "/") continue; // the proxy's own (`rootTarget`)
      expect(
        mapped.has(route) || served(route.replace(/\[(\w+)\]/g, "$1-1")),
        `${route} has no map entry and no page of the new tree`,
      ).toBe(true);
    }
  });

  // Two pages can't answer one address, so the old app's are gone.
  it("leaves no page of the old app's groups", () => {
    for (const group of ["(dashboard)", "(auth)", "(public)"]) {
      expect(existsSync(path.join(APP, group)), group).toBe(false);
    }
  });

  it.each(ENTRIES.filter(([, entry]) => entry.kind === "home"))(
    "%s is served by the new tree at its own address",
    (route) => {
      expect(served(route.replace(/\[(\w+)\]/g, "$1-1")), route).toBe(true);
      if (route !== "/") {
        expect(redirectedTo(route.replace(/\[(\w+)\]/g, "$1-1"))).toBeNull();
      }
    },
  );

  it.each(
    ENTRIES.filter(
      (pair): pair is [string, Extract<FlipEntry, { kind: "redirect" }>] =>
        pair[1].kind === "redirect" && pair[0] !== "/",
    ),
  )("%s redirects to a page that opens what it names", (route, entry) => {
    // A redirect would hide a page at its own address.
    expect(served(route), `${route} has a page too`).toBe(false);
    const landed = redirectedTo(route);
    expectLandsAt(landed, entry.to, route);
    expectServes(route, entry.to);
    expect(redirectedTo(landed!), `${landed} chains`).toBeNull();
  });

  it.each(
    ENTRIES.flatMap(([route, entry]) =>
      Object.entries(entry.by ?? {}).map(
        ([match, to]) => [`${route}?${match}`, route, match, to] as const,
      ),
    ),
  )("%s lands where its rule says", (_name, route, match, to) => {
    // Next hands a key taken with any value to the target by its letters.
    if (!match.includes("=")) expect(match).toMatch(/^[A-Za-z]+$/);
    const { address, target } = sample(route, match, to);
    const landed = redirectedTo(address);
    expectLandsAt(landed, target, address);
    expectServes(address, to);
    expect(redirectedTo(landed!), `${landed} chains`).toBeNull();
  });

  // The proxy answers `/` (signed out to sign-in, a sign-in link to its
  // callback), so the redirects leave it; signed in it goes where the map
  // says, the app's first page.
  it("sends / to the app's first page signed in, by the proxy's rule", () => {
    expect(redirectedTo("/")).toBeNull();
    const root = WEB_FLIP_MAP["/"];
    expect(root).toEqual({ kind: "redirect", to: HOME_PATH });
    expect(rootTarget(new URLSearchParams(), true)).toBe(HOME_PATH);
    expect(served(HOME_PATH)).toBe(true);
  });

  // What the walks above can't see: an address carrying more than one key,
  // and the deep links people actually hold.
  it.each([
    ["/activity", "/events?view=tasks"],
    ["/tasks?task=x", "/events?task=x"],
    ["/activity?review=r1", "/events?task=r1&review=r1"],
    ["/activity?posting=p1", "/events?view=tasks&whose=chapter&posting=p1"],
    ["/check-in?event=e1", "/events?event=e1"],
    ["/check-in?event=e1&code=c", "/events?event=e1&code=c"],
    ["/check-in", "/events"],
    [
      "/sign-up?redirectTo=%2Fjoin%3Ftoken%3Dt",
      "/sign-in?redirectTo=%2Fjoin%3Ftoken%3Dt",
    ],
    ["/no-access", "/messages"],
    ["/meetings", "/documents?type=minutes"],
    ["/meetings?new=1", "/documents?type=minutes&new=minutes"],
    ["/events?hours=2026-12-06", "/events?day=2026-12-06&hours=2026-12-06"],
    [
      "/events?gcal=confirm&gcal_code=c&gcal_state=s",
      "/settings/linked-apps?gcal=confirm&gcal_code=c&gcal_state=s",
    ],
    [
      "/preferences?section=apps&discord=pending&handshake=h",
      "/settings/linked-apps?section=apps&discord=pending&handshake=h",
    ],
    [
      "/preferences?section=calendar&gcal=confirm&gcal_code=c&gcal_state=s",
      "/settings/linked-apps?section=calendar&gcal=confirm&gcal_code=c&gcal_state=s",
    ],
    [
      "/preferences?section=account&linking=google",
      "/settings/account?section=account&linking=google",
    ],
    ["/preferences?section=notifications", "/settings?section=notifications"],
    ["/chat?new=1", "/messages?new=1"],
    ["/chat?setup=chapter", "/found?setup=chapter"],
    ["/settings?channel=c1", "/chat?channel=c1&pane=details"],
    ["/chat-admin?channel=c1", "/chat?channel=c1&pane=details"],
    ["/settings?member=m1", "/members?member=m1"],
    ["/backwork?panel=upload", "/backwork/upload?panel=upload"],
    ["/service?new=1", "/profile?open=service&new=1"],
    [
      "/discord-import?discord=pending&handshake=h",
      "/settings/chapter/chat?tab=chat&discord=pending&handshake=h",
    ],
  ])("%s goes to %s", (address, location) => {
    const landed = redirectedTo(address)!;
    const got = new URL(landed, BASE);
    const want = new URL(location, BASE);
    expect(got.pathname).toBe(want.pathname);
    expect(Object.fromEntries(got.searchParams)).toEqual(
      Object.fromEntries(want.searchParams),
    );
    expect(redirectedTo(landed), `${landed} chains`).toBeNull();
  });

  it.each(["/messages?channel=c1", "/events?event=e1", "/settings?tab=roles"])(
    "leaves %s, a page of the new tree, alone",
    (address) => {
      expect(redirectedTo(address)).toBeNull();
    },
  );

  it.each([
    ["/x/events?event=e1", "/events?event=e1"],
    ["/x/settings/chapter/roles", "/settings/chapter/roles"],
    ["/x/sign-in", "/sign-in"],
  ])("opens %s, a preview address, at its real address", (address, target) => {
    expectLandsAt(redirectedTo(address), target, address);
  });

  it("serves next.config.js the map's own redirects", () => {
    expect(RULES).toEqual(answeredHere(flipRedirects()));
  });
});

/**
 * The map is plain JavaScript, so the addresses other modules spell are
 * written out in it; each is held to its constant here.
 */
describe("the map's addresses match the modules that spell them", () => {
  const to = (route: string) => {
    const entry = WEB_FLIP_MAP[route];
    return entry?.kind === "redirect" ? entry.to : undefined;
  };
  const by = (route: string) => WEB_FLIP_MAP[route]?.by ?? {};

  // Each opens where the window opens the old address it went to, so the
  // map and the window never disagree.
  it.each([
    ["/affiliations", "/settings?tab=org&page=type"],
    ["/chat-admin", CHAT_SETTINGS_PATH],
    ["/discord-import", "/settings?tab=chat&tool=discord-import"],
    ["/geofences", STUDY_ZONES_SETTINGS_PATH],
    ["/reports", REPORTS_SETTINGS_PATH],
    ["/roles", "/settings?tab=roles"],
  ])("%s goes where the window opens %s", (route, address) => {
    expect(to(route)).toBe(oldSettingsAddressTarget(address));
  });

  it("opens a study zone's editor as the window opens the old link", () => {
    expect(to("/geofences")).toBe(studyZonesAddress());
    expect(by("/geofences").zone).toBe(`${studyZonesAddress()}&item=:zone`);
    const link = oldSettingsWebLink({
      tab: "geofences",
      page: "study-zones",
      zone: "z1",
    });
    expect(link && link.to !== "today" ? oldSettingsWebPath(link) : null).toBe(
      studyZoneOutlineAddress("z1"),
    );
  });

  // The old `/points`, `/service` and `/study` opened the same `?open=`.
  it.each(STANDING_DOORS)("/%s opens Profile's tab", (door) => {
    expect(to(`/${door}`)).toBe(profilePath(door));
    expect(to(`/${door}`)).toBe(standingHref(door));
  });

  it("writes Calendar's, Backwork's and Resources' addresses as they do", () => {
    expect(by("/activity").new).toBe(`/events?new=${NEW_TASK_INTENT}`);
    expect(by("/tasks")).toEqual(by("/activity"));
    expect(by("/activity").posting!.replace(":posting", "p1")).toBe(
      calendarPostingPath("p1"),
    );
    expect(to("/backwork")).toBe(BACKWORK_VIEW_PATH);
    expect(by("/backwork")).toEqual({
      "panel=upload": BACKWORK_UPLOAD_PATH,
      "panel=cleanup": BACKWORK_CLEANUP_PATH,
    });
    expect(to("/meetings")).toBe(MINUTES_PATH);
    expect(by("/meetings")["new=1"]).toBe(NEW_MINUTES_PATH);
  });

  it("writes Chat's moves as their constants spell them", () => {
    const chat = by("/chat");
    expect(`/chat?${Object.keys(chat)[1]}`).toBe(CREATE_CHAPTER_PATH);
    expect(chat["setup=chapter"]).toBe(FOUND_PATH);
    expect(by("/settings").channel).toBe(
      `/chat?channel=:channel&pane=${CHAT_DETAILS_PANE}`,
    );
    expect(by("/chat-admin").channel).toBe(by("/settings").channel);
  });

  it("returns an outside sign-in to the Settings pages that finish it", () => {
    expect(PREFERENCES_RETURNS).toEqual({
      apps: settingsPagePath(settingsPageById("linked-apps")),
      account: settingsPagePath(settingsPageById("account")),
    });
  });

  it("sends sign-up to sign-in, and No access to the app's first page", () => {
    expect(AUTH_FLIP_MAP["/sign-up"]).toEqual(
      expect.objectContaining({ kind: "redirect", to: SIGN_IN_PATH }),
    );
    expect(AUTH_FLIP_MAP[NO_ACCESS_PATH]).toEqual(
      expect.objectContaining({ kind: "redirect", to: HOME_PATH }),
    );
  });
});
