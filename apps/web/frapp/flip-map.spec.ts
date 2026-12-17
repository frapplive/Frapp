import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BILLING_SETTINGS_PATH } from "@repo/hooks/billing-paths";
import { studyZoneOutlineAddress } from "@repo/hooks/points-tools";
import {
  oldSettingsWebLink,
  oldSettingsWebPath,
} from "@repo/hooks/settings-old-links";
import {
  BUILT_SETTINGS_PAGES,
  settingsPageById,
  settingsPagePath,
} from "@repo/hooks/settings-pages";
import { dashboardRoutes } from "@/components/layout/dashboard-routes";
import { NEW_INTENT_PARAM } from "@/components/layout/new-intent-href";
import { STANDING_DOORS, standingHref } from "@/lib/standing/standing-doors";
import {
  CHAT_SETTINGS_PATH,
  REPORTS_SETTINGS_PATH,
  STUDY_ZONES_SETTINGS_PATH,
} from "@/lib/settings/settings-paths";
import { HOME_PATH, NO_ACCESS_PATH } from "./routes";
import {
  AUTH_FLIP_MAP,
  AUTH_STILL_BUILDING,
  EXTRA_ROUTES,
  SETTINGS_REDIRECTS,
  STILL_BUILDING,
  STILL_OWED,
  WEB_FLIP_MAP,
  type FlipEntry,
} from "./flip-map";
import { GOOGLE_CALENDAR_RETURN_PARAMS } from "@repo/hooks";
import {
  BACKWORK_PANELS,
  LEARNED_ADDRESS_PARAMS,
  LEGACY_ADDRESS_PARAMS,
  MEETING_ADDRESSES,
  MOVED_ADDRESS_PARAMS,
  NEW_ADDRESS_ROUTES,
  NEW_FRAPP_ROUTES,
  OPEN_ROUTES,
  SIGN_IN_ROUTES,
  fitsAddress,
} from "./preview.js";

/**
 * Every legacy member route on web has a home or a redirect for the flip
 * (cutover 3H step 6, #7698; #6458's acceptance). Walks every `page.tsx`
 * under `app/(dashboard)`, the pages that only redirect included (an old
 * link still reaches them after the flip), and `EXTRA_ROUTES`, against
 * `WEB_FLIP_MAP`.
 *
 * The flip PR (#6460) can land only when `STILL_BUILDING` and `STILL_OWED`
 * are empty: each entry there names the issue that gives it a home, and
 * that issue's PR changes its entry.
 */

const APP = path.resolve(__dirname, "../app");
const ROUTES = [...dashboardRoutes(undefined, "", true), ...EXTRA_ROUTES];
const ENTRIES = Object.entries(WEB_FLIP_MAP);
const BASE = "https://frapp.invalid";

/** The meeting addresses as the route walk writes them (`[id]`, not `:id`). */
const MEETING_ROUTES = MEETING_ADDRESSES.map((address) =>
  address.replace(/:(\w+)/g, "[$1]"),
);

/** The Settings window's addresses: its two lists and each built page. */
const WINDOW_PATHS = [
  "/settings",
  "/settings/chapter",
  ...BUILT_SETTINGS_PAGES.map((id) => settingsPagePath(settingsPageById(id))),
];

/**
 * What a page of the window reads from its address (`oldSettingsWebPath`):
 * its tab, view and item, and what Discord import's view reads itself (its
 * page, and Discord's return; `settings-old-links.ts`, #7697), Plan and
 * billing (a Stripe return's `checkout`) and Linked apps (Google
 * Calendar's return) (#7713).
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

/** Whether the new tree serves `route` at its own address. */
function servedByNewTree(route: string): boolean {
  if (MEETING_ROUTES.includes(route)) return true;
  if (isWindowAddress(route)) return true;
  return NEW_FRAPP_ROUTES.some(
    (served) => route === served || route.startsWith(`${served}/`),
  );
}

/** An address only the new tree has (`NEW_ADDRESS_ROUTES`). */
function isWindowAddress(route: string): boolean {
  return Object.keys(NEW_ADDRESS_ROUTES).some((pattern) =>
    fitsAddress(pattern, route),
  );
}

/** What a `home` keeps on today's page in `preview.js`, as `owes` names it. */
function keptOnToday(route: string): string[] {
  const keys: readonly string[] =
    (LEGACY_ADDRESS_PARAMS as Record<string, readonly string[]>)[route] ?? [];
  return [...keys].sort();
}

/** Fails unless `to` is a page the new tree serves that opens its query. */
function expectLands(from: string, to: string) {
  expect(to, `${from} has no target: make it building`).not.toBe("");
  const url = new URL(to, BASE);
  // No chains: the target is a home, not another redirect.
  expect(WEB_FLIP_MAP[url.pathname]?.kind ?? "home", `${to} chains`).toBe(
    "home",
  );
  if (isWindowAddress(url.pathname)) {
    expect(WINDOW_PATHS, `${to} is no built Settings page`).toContain(
      url.pathname,
    );
    for (const key of url.searchParams.keys()) {
      expect(WINDOW_PARAMS, `${to} reads no ?${key}=`).toContain(key);
    }
    return;
  }
  expect(servedByNewTree(url.pathname), `${to} isn't served`).toBe(true);
  const learned: readonly string[] =
    (LEARNED_ADDRESS_PARAMS as Record<string, readonly string[]>)[
      url.pathname
    ] ?? [];
  for (const key of url.searchParams.keys()) {
    expect(learned, `${url.pathname} doesn't open ?${key}=`).toContain(key);
  }
}

function only<K extends FlipEntry["kind"]>(kind: K) {
  return ENTRIES.filter(
    (pair): pair is [string, Extract<FlipEntry, { kind: K }>] =>
      pair[1].kind === kind,
  );
}

describe("every legacy web route has a home or a flip redirect", () => {
  it("finds today's routes, the redirect-only ones included", () => {
    expect(ROUTES.length).toBeGreaterThan(30);
    expect(ROUTES).toContain("/roles");
    expect(ROUTES).toContain("/meetings/[id]/notes");
  });

  it.each(EXTRA_ROUTES)("%s is a page outside (dashboard)", (route) => {
    const files = ["(auth)", "(public)", ""].map((group) =>
      path.join(APP, group, route, "page.tsx"),
    );
    expect(files.some((file) => existsSync(file))).toBe(true);
  });

  it.each(ROUTES)("%s has an entry in WEB_FLIP_MAP", (route) => {
    expect(WEB_FLIP_MAP[route], `no flip entry for ${route}`).toBeDefined();
  });

  it.each(Object.keys(WEB_FLIP_MAP))("%s in the map is a route", (route) => {
    expect(ROUTES).toContain(route);
  });

  it.each(only("home"))(
    "%s is served by the new tree, owing what it keeps on today's page",
    (route, entry) => {
      expect(servedByNewTree(route)).toBe(true);
      expect(Object.keys(entry.owes ?? {}).sort()).toEqual(keptOnToday(route));
      // What it sends elsewhere first is what `preview.js` moves (#7713).
      const moved: readonly string[] =
        (MOVED_ADDRESS_PARAMS as Record<string, readonly string[]>)[route] ??
        [];
      for (const [match, to] of Object.entries(entry.by ?? {})) {
        expect(moved, `${route}?${match} isn't moved`).toContain(
          match.split("=")[0],
        );
        expectLands(`${route}?${match}`, to);
      }
    },
  );

  it.each(only("redirect"))(
    "%s redirects to a page that opens what it names",
    (route, entry) => {
      expectLands(route, entry.to);
      for (const [match, to] of Object.entries(entry.by ?? {})) {
        expectLands(`${route}?${match}`, to);
      }
    },
  );

  // #7713: what today's Activity and Backwork kept now has a home, as the
  // switch sends it.
  it("sends a posting and Backwork's panels where the switch sends them", () => {
    const by = (route: string) => {
      const entry = WEB_FLIP_MAP[route];
      return entry?.kind === "redirect" ? (entry.by ?? {}) : {};
    };
    for (const route of ["/activity", "/tasks"]) {
      const posting = new URL(by(route).posting!, BASE);
      expect(posting.pathname).toBe("/events");
      expect(posting.searchParams.get("whose")).toBe("chapter");
      expect(posting.searchParams.get("posting")).toBe(":posting");
    }
    for (const [panel, to] of Object.entries(BACKWORK_PANELS)) {
      expect(by("/backwork")[`panel=${panel}`]).toBe(to);
    }
    expect(by("/geofences").zone).toMatch(/[?&]item=:zone$/);
    // As the window opens today's link to a zone's editor.
    const link = oldSettingsWebLink({
      tab: "geofences",
      page: "study-zones",
      zone: "z1",
    });
    expect(link && link.to !== "today" ? oldSettingsWebPath(link) : null).toBe(
      studyZoneOutlineAddress("z1"),
    );
  });

  it("owes nothing to #7713 any more", () => {
    for (const issue of Object.values(STILL_OWED)) {
      expect(issue).not.toBe(7713);
    }
  });

  // Discord's default return (#7697): the one-time token rides to the
  // view, which hands it to the connect step to spend.
  it("carries Discord's return to the import's view, the handshake with it", () => {
    const entry = WEB_FLIP_MAP["/discord-import"];
    expect(entry?.kind).toBe("redirect");
    if (entry?.kind !== "redirect") return;
    const view = "/settings/chapter/chat?tab=chat&view=discord-import";
    expect(entry.to).toBe(view);
    const sent = new URL(entry.by!.handshake!, BASE);
    expect(sent.searchParams.get("handshake")).toBe(":handshake");
    expect(sent.searchParams.get("discord")).toBe("pending");
    expect(sent.searchParams.get("wizard")).toBe("bot");
    expect(entry.by!.discord).toBe(`${view}&discord=:discord`);
    expect(entry.by!["page=issues"]).toBe(`${view}&page=issues`);
  });

  // School and council (#7712) is Chapter profile's page of that name.
  it("sends School and council to Chapter profile's page of that name", () => {
    expect(WEB_FLIP_MAP["/affiliations"]).toEqual({
      kind: "redirect",
      to: "/settings/chapter/profile?view=type",
    });
  });

  it.each(Object.entries(SETTINGS_REDIRECTS))(
    "%s goes where today's page sends it (%s)",
    (route, address) => {
      const today: Record<string, string> = {
        "/billing": BILLING_SETTINGS_PATH,
        "/chat-admin": CHAT_SETTINGS_PATH,
        "/geofences": STUDY_ZONES_SETTINGS_PATH,
        "/reports": REPORTS_SETTINGS_PATH,
      };
      const sends =
        today[route] ??
        /redirect\("([^"]+)"\)/.exec(
          readFileSync(
            path.join(APP, "(dashboard)", route, "page.tsx"),
            "utf8",
          ),
        )?.[1];
      expect(sends).toBe(address);
    },
  );

  // Today's `/points`, `/service` and `/study` send to today's Profile
  // panels; the flip sends them to the same `?open=`, which the new Profile
  // opens as a tab (3D7, #7439), and `/service` keeps New's Log hours.
  it.each(STANDING_DOORS.map((door) => [`/${door}`, door] as const))(
    "%s goes where today's page sends it",
    (route, door) => {
      const entry = WEB_FLIP_MAP[route];
      expect(entry?.kind).toBe("redirect");
      if (entry?.kind !== "redirect") return;
      expect(entry.to).toBe(standingHref(door));
      if (door === "service") {
        expect(entry.by?.[NEW_INTENT_PARAM]).toBe(
          `${standingHref(door)}&${NEW_INTENT_PARAM}=:${NEW_INTENT_PARAM}`,
        );
      }
    },
  );

  it("leaves nothing of the Directory's or Profile's old links owed", () => {
    for (const key of Object.keys(STILL_OWED)) {
      expect(key).not.toMatch(/^\/(members|profile)\?/);
    }
    for (const route of ["/points", "/service", "/study"]) {
      expect(STILL_BUILDING).not.toContain(route);
    }
  });

  it.each(only("building"))(
    "%s names the issue building its home",
    (_route, entry) => {
      expect(entry.issue).toBeGreaterThan(0);
      expect(entry.waits.length).toBeGreaterThan(10);
      if (entry.then) expectLands(_route, entry.then);
    },
  );

  it.each(Object.entries(STILL_OWED))("%s is owed by #%i", (_key, issue) => {
    expect(issue).toBeGreaterThan(0);
  });

  it("STILL_BUILDING names routes of the map", () => {
    for (const route of STILL_BUILDING) expect(ROUTES).toContain(route);
  });
});

/** Each page under `dir`, as its address (route groups add no segment). */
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

/**
 * Today's `app/(auth)` pages (Cutover 4.6, #6564): each has a home in the
 * new tree or a flip redirect to one, or names the issue building it.
 */
describe("every legacy web auth page has a home or a flip redirect", () => {
  const AUTH_PAGES = pagesUnder(path.join(APP, "(auth)")).filter(
    (route) => !(EXTRA_ROUTES as readonly string[]).includes(route),
  );
  const servedAtItsAddress = (route: string) =>
    route in SIGN_IN_ROUTES ||
    [...NEW_FRAPP_ROUTES, ...OPEN_ROUTES].some(
      (served) => route === served || route.startsWith(`${served}/`),
    );

  it("finds sign-in, sign-up and joining", () => {
    expect(AUTH_PAGES).toEqual(
      expect.arrayContaining(["/sign-in", "/sign-up", "/join", "/welcome"]),
    );
  });

  it.each(AUTH_PAGES)("%s has an entry in AUTH_FLIP_MAP", (route) => {
    expect(AUTH_FLIP_MAP[route], `no flip entry for ${route}`).toBeDefined();
  });

  it.each(Object.keys(AUTH_FLIP_MAP))("%s in the map is a page", (route) => {
    expect(AUTH_PAGES).toContain(route);
  });

  it.each(Object.entries(AUTH_FLIP_MAP))(
    "%s lands on a page the new tree serves",
    (route, entry) => {
      if (entry.kind === "building") {
        expect(entry.issue).toBeGreaterThan(0);
        expect(entry.waits.length).toBeGreaterThan(10);
        return;
      }
      const to = entry.kind === "redirect" ? entry.to : route;
      expect(servedAtItsAddress(to), `${to} isn't served`).toBe(true);
      if (entry.kind === "redirect") {
        // A signed-out page's, or a member's page (`/no-access`, #6459).
        expect(
          (AUTH_FLIP_MAP[to] ?? WEB_FLIP_MAP[to])?.kind,
          `${to} chains`,
        ).toBe("home");
      }
    },
  );

  // The gate draws No access yet in place (#6459): the old address goes to
  // the app's first page, as the switch sends it today.
  it("sends /no-access to the app's first page, where the gate draws it", () => {
    expect(AUTH_FLIP_MAP[NO_ACCESS_PATH]).toEqual(
      expect.objectContaining({ kind: "redirect", to: HOME_PATH }),
    );
    expect(NO_ACCESS_PATH).toBe("/no-access");
    expect(AUTH_STILL_BUILDING).not.toContain("/no-access");
  });

  it("serves sign-in from the new tree; sign-up goes to it", () => {
    expect(SIGN_IN_ROUTES).toEqual({
      "/sign-in": "/sign-in",
      "/desktop-sign-in": "/desktop-sign-in",
    });
    for (const page of Object.values(SIGN_IN_ROUTES)) {
      expect(
        ["(standalone)", "(handoff)"].some((group) =>
          existsSync(path.join(APP, `(frapp)/${group}/x${page}/page.tsx`)),
        ),
      ).toBe(true);
      expect(AUTH_STILL_BUILDING).not.toContain(page);
    }
    // Paul dropped password sign-up (2026-12-17, #6460).
    expect(AUTH_FLIP_MAP["/sign-up"]).toEqual(
      expect.objectContaining({ kind: "redirect", to: "/sign-in" }),
    );
    expect(AUTH_STILL_BUILDING).toEqual([]);
  });
});
