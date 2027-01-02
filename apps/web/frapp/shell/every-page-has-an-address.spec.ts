import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WEB_ADDRESSES, webAddressRow } from "@repo/validation";
import { dashboardRoutes } from "@/frapp/shell/route-pages";
import { WEB_FLIP_MAP } from "@/frapp/flip-map.js";

/**
 * Everything that draws its own back arrow or X has an address, and Back does
 * what that arrow does (Paul 2026-11-25, #6034). Walks every
 * page of the app (`app/(frapp)` since the flip, #6460) against the address
 * table in `@repo/validation` (`web-addresses.ts`, which the phone maps
 * links from), and that table against the spec's § Addresses, so a new page fails here
 * until both name it, and a parameter the table lists fails until the
 * spec's Address cell names it. It doesn't read page code: a family's PR
 * lists the parameters its pages read in the table.
 */

const SPEC = readFileSync(
  path.resolve(__dirname, "../../../../spec/ui/web-dashboard/README.md"),
  "utf8",
);

/** The spec's § Addresses table: each row's paths and its Address cell. */
function specTable(): Map<string, string> {
  const start = SPEC.indexOf("\n## Addresses\n");
  const end = SPEC.indexOf("\n## ", start + 1);
  const rows = new Map<string, string>();
  for (const line of SPEC.slice(start, end).split("\n")) {
    // The first cell's paths: `/events?day=&…`, or several in one row.
    const cell = /^\| (`\/[^|]*)\|/.exec(line)?.[1] ?? "";
    for (const match of cell.matchAll(/`(\/[^`?]*)/g)) {
      rows.set((match[1] ?? "").replace(/<(\w+)>/g, "[$1]"), cell);
    }
  }
  return rows;
}

const ROUTES = dashboardRoutes();
const TABLE = specTable();

describe("the address table names pages and old addresses", () => {
  it("finds the pages and the spec's table", () => {
    expect(ROUTES.length).toBeGreaterThan(10);
    expect(TABLE.size).toBeGreaterThan(10);
  });

  // A row is a page of the app, or an old address a link may still carry,
  // which the flip map sends to the page that does its job (#6460).
  it.each(WEB_ADDRESSES.map((row) => row.path))(
    "%s in the address table is a page, or an old address the flip sends on",
    (row) => {
      expect(
        ROUTES.includes(row) || WEB_FLIP_MAP[row]?.kind === "redirect",
      ).toBe(true);
    },
  );

  it.each(WEB_ADDRESSES.map((row) => [row.path, row.params] as const))(
    "%s is in the spec's § Addresses with each of its parameters",
    (route, params) => {
      const cell = TABLE.get(route);
      expect(cell, `no row for ${route}`).toBeDefined();
      for (const name of params) {
        expect(cell, `${route} ${name}`).toMatch(new RegExp(`[?&]${name}=`));
      }
    },
  );
});

/**
 * Pages that are not part of the product: a workbench nothing in the app
 * links to and the phone never maps a link to. The address table is the
 * product's (`WEB_ADDRESSES`, which the phone reads, and the spec's
 * § Addresses), so a page here must stay out of it; it is named with why
 * instead. A member's page never belongs in this list: it gets its row.
 */
const WORKBENCH: Readonly<Record<string, string>> = {
  "/gallery":
    "Stage 1's component gallery (#6445): every component of the new tree " +
    "in every state, for the people building and reviewing it. It draws " +
    "nothing with a back arrow or an X and holds no view worth a link.",
};

/**
 * The public pages (3G9, #7422): a prospect's, opened with no account from
 * a QR code or an email, never from inside the app, so they draw no back
 * arrow and have no row in the member's address table.
 */
const PUBLIC: Readonly<Record<string, string>> = {
  "/f/[slug]": "A chapter's interest form.",
  "/withdraw": "The withdraw link's page.",
  "/bid": "Where an old bid link lands.",
  "/recruitment/confirm": "Where an old bid confirmation link lands.",
  "/council-review":
    "The Frapp team's check of a council (#8756), opened from its email, its " +
    "token in the fragment.",
  "/school":
    "What councils share with someone at the school (#8827), opened from its " +
    "email; the page asks for the sign-in.",
  "/event-code/[key]":
    "The code a council event's people scan (#8909), full screen for the room.",
};

/**
 * The pages outside the shell before the app (Start a council, joining,
 * founding, sign-in), which the old app's `(auth)` pages were too, with no
 * row in the table either.
 */
const OUTSIDE_THE_APP: Readonly<Record<string, string>> = {
  "/start-council": "Start a council (#7695).",
  "/connect": "Connecting an AI app, opened by that app (#8039).",
  "/join": "Joining from an invite (#6560).",
  "/welcome": "The name step after a join (#6560).",
  "/found": "Founding a chapter (#6562).",
  "/sign-in": "Sign-in (#6564); /sign-up goes there since the flip.",
  "/desktop-sign-in": "The desktop app's browser hand-off (#4841).",
  "/team/reports":
    "Where Frapp's team handles what's reported between chapters, opened " +
    "from its email.",
};

/**
 * The catch-all (3H, #7693): an address no page answers draws the
 * not-found page inside the shell. It is no member's page, so it has no
 * address of its own. So is `/billing`, which only sends a viewer on.
 */
const SYSTEM: Readonly<Record<string, string>> = {
  "/[...missing]": "The not-found page, for any address no page answers.",
  "/billing":
    "/billing (#7918): no page, it sends a viewer to Plan and billing or chat by role.",
};

/**
 * A member's pages at an address the old app had no page at, so the table
 * (written from the old app's routes) has no row for them yet. Each is
 * owed its row in `WEB_ADDRESSES` (`packages/validation`) and the spec's
 * § Addresses (#6460): once a row lands, its line here fails and goes.
 */
const OWED_A_ROW: Readonly<Record<string, string>> = {
  "/service-review":
    "The service hours waiting for an approver, beside the page they were " +
    "pressed on.",
  "/channel-reports": "A channel's reports, beside its conversation.",
  "/settings/appearance":
    "Appearance (#6720): a member's own density, a page of the Settings " +
    "window under User since 3F10 (#7452).",
  "/settings/[page]":
    "One of User's pages in the Settings window (3F, #6456). The old app " +
    "kept them at /preferences, which goes to /settings.",
  "/settings/chapter":
    "The Settings window at Chapter (3F, #6456), as the chapter's name opens it.",
  "/settings/chapter/[page]":
    "One of Chapter's pages in the Settings window (3F, #6456). The old " +
    "app's were tabs of /settings.",
};

const NAMED = { ...WORKBENCH, ...PUBLIC, ...OUTSIDE_THE_APP, ...SYSTEM };
const PAGES = ROUTES.filter(
  (route) => !(route in NAMED) && !(route in OWED_A_ROW),
);

describe("every page has an address", () => {
  it.each(PAGES)("%s has a row in the address table", (route) => {
    expect(webAddressRow(route)?.path).toBe(route);
  });

  it.each(Object.keys(NAMED))("%s is still a page", (route) => {
    expect(ROUTES).toContain(route);
  });

  it("serves the minutes addresses from the resolver pages (3B12, #7290)", () => {
    const resolvers = ROUTES.filter((route) => route.startsWith("/meetings/"));
    expect(resolvers.sort()).toEqual(
      Object.keys(WEB_FLIP_MAP)
        .filter((route) => route.startsWith("/meetings/"))
        .sort(),
    );
  });

  it.each(Object.keys(OWED_A_ROW))(
    "%s is a page still owed its row",
    (route) => {
      expect(ROUTES).toContain(route);
      expect(webAddressRow(route)).toBeNull();
    },
  );

  it.each(Object.keys(WORKBENCH))(
    "%s is a workbench, kept out of the product's address table",
    (route) => {
      expect(webAddressRow(route)).toBeNull();
      expect(TABLE.has(route)).toBe(false);
    },
  );
});
