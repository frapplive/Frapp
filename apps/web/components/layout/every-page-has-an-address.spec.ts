import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WEB_ADDRESSES, webAddressRow } from "@repo/validation";
import { dashboardRoutes } from "@/components/layout/dashboard-routes";
import {
  LEGACY_ADDRESS_PARAMS,
  LEGACY_ADDRESS_VALUES,
  MEETING_ADDRESSES,
  NEW_ADDRESS_ROUTES,
  OPEN_ROUTES,
  PREVIEW_ONLY_ROUTES,
  PUBLIC_ROUTES,
  realPathFor,
} from "@/frapp/preview.js";

/**
 * Everything that draws its own back arrow or X has an address, and Back does
 * what that arrow does (rulebook § 8, Paul 2026-11-25, #6034). Walks every
 * route under `app/(dashboard)` against the address table in
 * `@repo/validation` (`web-addresses.ts`, which the phone maps links from),
 * and that table against the spec's § Addresses, so a new page fails here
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

describe("every dashboard page has an address", () => {
  it("finds the routes and the spec's table", () => {
    expect(ROUTES.length).toBeGreaterThan(10);
    expect(TABLE.size).toBeGreaterThan(10);
  });

  it.each(ROUTES)("%s has a row in the address table", (route) => {
    expect(webAddressRow(route)?.path).toBe(route);
  });

  it.each(WEB_ADDRESSES.map((row) => row.path))(
    "%s in the address table is a page",
    (row) => {
      expect(ROUTES).toContain(row);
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
 * The new tree's pages (`app/(frapp)`, the UI cutover) live under `/x` and are
 * served at their real address, so each is held to the same table by that
 * address: a new page with no row fails here.
 *
 * A row's parameters are another matter. While a new page can't open what an
 * address names, that address stays on today's page (`LEGACY_ADDRESS_PARAMS`
 * in `frapp/preview.js`), and the page is named here with what its stage owes.
 * The two lists are held together, so the line goes when the page learns its
 * parameters, and can't go before.
 */
const NEW_TREE_OWES: Readonly<Record<string, string>> = {
  // Built in Stage 2 (#6450), learning the row's parameters a step at a
  // time: each step moves what it learns to LEARNED_ADDRESS_PARAMS, and the
  // last one empties the LEGACY_ADDRESS_PARAMS entry and removes the line.
  // `/x/messages` opens every parameter of its row since step 2c (a
  // conversation, its thread, a message in it, a new message), so it has no
  // line.
  "/x/chat":
    "Built, served at /chat, and opens a channel, its thread and a message " +
    "in it. A new conversation (`new`) and the chapter wizard's return " +
    "(`setup`) stay on today's chat until a later step of #6450 learns the " +
    "first; the second is onboarding's (Stage 4).",
  // The shell's placeholders (Stage 1.4, #6447). Each is the bare page of
  // its address and opens none of the row's parameters, so a link or a
  // notification that names a thing still opens today's page. The stage
  // that builds the page makes it open them, empties its
  // LEGACY_ADDRESS_PARAMS entry and removes its line.
  "/x/events":
    "Calendar, served at /events, opens an event and its Ask to be excused " +
    "since 3A6 (#7005), lands on a day (`day`) since 3A3 (#7002), and opens " +
    "a task and the Tasks view since 3A5 and 3A8 (#7004, #7007), and New " +
    "event, New task and Edit since 3A9 (#7008). " +
    "Logging hours (`hours`) has no page in the new tree, and Google " +
    "Calendar's return (`gcal…`) is today's page's to spend " +
    "(RETURN_ADDRESS_PARAMS), so both stay on today's page (3A10, #7009).",
  "/x/documents":
    "Resources, served at /documents, opens a folder (`folder`) since 3C2 " +
    "(#7294), a file in its viewer (`document`) since 3C7 (#7299), Upload " +
    "(`panel`) and Who can see (`access`) since 3C6 and 3C9 (#7298, #7301), " +
    "its Backwork view (`view`) since 3C12 (#7304), and today's Minutes " +
    "view (`type=minutes`) and New's Upload (`new=1`) since 3C13 (#7305). " +
    "New minutes (`new=minutes`) stays on today's page until the new look " +
    "has a New minutes form.",
  "/x/rush":
    "Recruitment, served at /rush: it opens a prospect (3G3, #7474). Today's " +
    "All / Follow up view and a new prospect stay on today's page.",
  "/x/settings":
    "Settings' window at User, served at /settings since 3F1 (#6456). " +
    "Since 3F10 (#7452) an old link (`?tab=`, `?page=`, a role) opens its " +
    "page in the window; one naming a channel, a Discord import, a study " +
    "zone or a member (`?channel=`, `?tool=`, `?zone=`, `?member=`) stays " +
    "on today's page until the window's page reads it.",
};

/**
 * New-tree pages that are not part of the product: a workbench only an
 * account previewing the new app is served, which nothing in the app links
 * to and the phone never maps a link to. The address table is the product's
 * (`WEB_ADDRESSES`, which the phone reads, and the spec's § Addresses), so a
 * page here must stay out of it; it is named with why instead. A member's
 * page never belongs in this list: it gets its row.
 */
const NEW_TREE_PREVIEW_ONLY: Readonly<Record<string, string>> = {
  "/x/gallery":
    "Stage 1's component gallery (#6445): every component of the new tree " +
    "in every state, for the people building and reviewing it. It draws " +
    "nothing with a back arrow or an X and holds no view worth a link.",
};

/**
 * The new tree's public pages (3G9, #7422): a prospect's, opened with no
 * account from a QR code or an email, never from inside the app, so they
 * draw no back arrow and have no row in the member's address table, as
 * today's `(public)` pages have none. `PUBLIC_ROUTES` (`frapp/preview.js`)
 * serves them, and the two lists are held together.
 */
const NEW_TREE_PUBLIC: Readonly<Record<string, string>> = {
  "/x/f/[slug]": "A chapter's interest form, served at /f/<slug>.",
  "/x/withdraw": "The withdraw link's page, served at /withdraw.",
};

/**
 * The new tree's pages served to every browser, preview switch or not
 * (`OPEN_ROUTES` in `frapp/preview.js`): a page real people are already sent
 * to that today's app has no page for. A prospect's, opened from an email
 * or a code, so like the public pages they have no row in the member's
 * address table. The two lists are held together.
 */
const NEW_TREE_OPEN: Readonly<Record<string, string>> = {
  "/x/bid":
    "A bid (Cutover 4.3, #6561), served at /bid: opened from the bid email " +
    "or bid night's code, signed in or not, its token in the fragment.",
  "/x/recruitment/confirm":
    "The paper bid's confirm (#6561), served at /recruitment/confirm: " +
    "opened from the confirm email, its seat no longer waits on an invite " +
    "email today's page promises. Drawn in the public pages' frame.",
};

/**
 * The new tree's pages at an address today's app serves outside
 * `app/(dashboard)`, which the address table doesn't walk: Start a council
 * (#7695) and joining (#6560), today's `(auth)` pages, which have no row
 * there either, and founding (#6562), which today's app has no page for
 * (its chapter wizard opens over chat, where `FOUND_TODAY` sends the
 * address without the preview). The rest of onboarding's addresses are
 * Stage 4's (#6459).
 */
const NEW_TREE_OUTSIDE_DASHBOARD: Readonly<Record<string, string>> = {
  "/x/start-council":
    "Start a council, served at /start-council, today's (auth) page.",
  "/x/join": "Joining from an invite, served at /join, today's (auth) page.",
  "/x/welcome":
    "Your room and the front door after a join, served at /welcome, today's (auth) page.",
  "/x/found":
    "Founding a chapter, served at /found; today's app answers it with its chapter wizard over chat.",
};

/**
 * The new tree's catch-all (3H, #7693): an address under one it serves with
 * no page of its own draws the new not-found page inside the shell. It is
 * no member's page, so it has no address of its own.
 */
const NEW_TREE_SYSTEM: Readonly<Record<string, string>> = {
  "/x/[...missing]": "The not-found page, for any address no page answers.",
};

const NEW_TREE_ROUTES = dashboardRoutes(
  path.resolve(__dirname, "../../app/(frapp)"),
);
/**
 * A member's pages the new tree has at an address today's app has no page
 * at. The address table lists only pages that draw today (`WEB_ADDRESSES`
 * is held to today's routes above), so such a page can't have its row until
 * the flip moves the new routes out from under `/x`: it is named here with
 * what the flip owes it. `NEW_ADDRESS_ROUTES` (`frapp/preview.js`) is where
 * leaving the preview lands from each, and the two lists are held together.
 */
const NEW_TREE_NEW_ADDRESS: Readonly<Record<string, string>> = {
  "/x/settings/appearance":
    "Appearance (#6720), served at /settings/appearance: a member's own " +
    "corners and spacing, a page of the Settings window under User since " +
    "3F10 (#7452). Today's app has no page there. The flip PR adds its row " +
    "to WEB_ADDRESSES and the spec's § Addresses.",
  "/x/settings/[page]":
    "One of User's pages in the Settings window (3F, #6456), served at " +
    "/settings/<page>. Today's app keeps them at /preferences. The flip PR " +
    "adds its row to WEB_ADDRESSES and the spec's § Addresses.",
  "/x/settings/chapter":
    "The Settings window at Chapter (3F, #6456), as the chapter's name " +
    "opens it, served at /settings/chapter. Today's Chapter settings are " +
    "at /settings. The flip PR adds its row.",
  "/x/settings/chapter/[page]":
    "One of Chapter's pages in the Settings window (3F, #6456), served at " +
    "/settings/chapter/<page>. Today's are tabs of /settings. The flip PR " +
    "adds its row.",
  "/x/bid-night":
    "Bid night (Cutover 4.3, #6561), served at /bid-night: the projector " +
    "page a recruitment chair puts up, counts only. Today's app has no " +
    "page there; its nearest is Recruitment. The flip PR adds its row.",
};

/** A route's address as a redirect names it: `[page]` is `:page`. */
const asRedirectSource = (route: string) =>
  realPathFor(route).replace(/\[(\w+)\]/g, ":$1");

const NEW_TREE_PAGES = NEW_TREE_ROUTES.filter(
  (route) =>
    !(route in NEW_TREE_PREVIEW_ONLY) &&
    !(route in NEW_TREE_NEW_ADDRESS) &&
    !(route in NEW_TREE_PUBLIC) &&
    !(route in NEW_TREE_OPEN) &&
    !(route in NEW_TREE_OUTSIDE_DASHBOARD) &&
    !(route in NEW_TREE_SYSTEM),
);
const kept: Readonly<Record<string, readonly string[]>> = LEGACY_ADDRESS_PARAMS;
const keptValues: Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = LEGACY_ADDRESS_VALUES;

describe("every new-tree page has an address", () => {
  it("finds the new tree's pages", () => {
    expect(NEW_TREE_ROUTES.length).toBeGreaterThan(0);
  });

  it.each(NEW_TREE_PAGES)(
    "%s is served at an address the table has",
    (route) => {
      const address = realPathFor(route);
      expect(webAddressRow(address)?.path).toBe(address);
    },
  );

  it.each(NEW_TREE_PAGES)(
    "%s opens its address's parameters, or is named with what its stage owes",
    (route) => {
      const address = realPathFor(route);
      const stillOnTodaysPage =
        (kept[address] ?? []).length > 0 ||
        Object.keys(keptValues[address] ?? {}).length > 0;
      expect(route in NEW_TREE_OWES).toBe(stillOnTodaysPage);
    },
  );

  it.each(Object.keys(NEW_TREE_OWES))("%s is still a page", (route) => {
    expect(NEW_TREE_ROUTES).toContain(route);
  });

  it.each(Object.keys(NEW_TREE_SYSTEM))("%s is still a page", (route) => {
    expect(NEW_TREE_ROUTES).toContain(route);
  });

  it("names public pages only the routing serves as public", () => {
    // Both ways: a public route left with no page would have its rewrite
    // send a previewer to a 404 in place of today's working page.
    for (const prefix of PUBLIC_ROUTES) {
      expect(
        Object.keys(NEW_TREE_PUBLIC).some((route) => {
          const address = realPathFor(route);
          return address === prefix || address.startsWith(`${prefix}/`);
        }),
        prefix,
      ).toBe(true);
    }
    for (const route of Object.keys(NEW_TREE_PUBLIC)) {
      expect(NEW_TREE_ROUTES).toContain(route);
      const address = realPathFor(route);
      expect(
        PUBLIC_ROUTES.some(
          (prefix) => address === prefix || address.startsWith(`${prefix}/`),
        ),
        address,
      ).toBe(true);
    }
  });

  it("names pages served to every browser only the routing serves so", () => {
    // Both ways, as the public pages are held: an open route with no page
    // would answer every prospect's bid link with a 404.
    const open = (address: string) =>
      OPEN_ROUTES.some(
        (prefix) => address === prefix || address.startsWith(`${prefix}/`),
      );
    for (const prefix of OPEN_ROUTES) {
      expect(
        Object.keys(NEW_TREE_OPEN).some((route) => open(realPathFor(route))),
        prefix,
      ).toBe(true);
    }
    for (const route of Object.keys(NEW_TREE_OPEN)) {
      expect(NEW_TREE_ROUTES).toContain(route);
      expect(open(realPathFor(route)), route).toBe(true);
    }
  });

  it("serves today's minutes addresses from the new tree's resolver pages (3B12, #7290)", () => {
    // Not `NEW_FRAPP_ROUTES`: each of the three is rewritten on its own, and
    // each has its page, which hands the address on to Calendar.
    const resolvers = NEW_TREE_ROUTES.filter((route) =>
      route.startsWith("/x/meetings/"),
    );
    expect(resolvers.map(asRedirectSource).sort()).toEqual(
      [...MEETING_ADDRESSES].sort(),
    );
  });

  it("names the same preview-only pages the routing does", () => {
    // `PREVIEW_ONLY_ROUTES` is what sends someone leaving the preview from
    // one of these to today's front door, since today's app has no such page.
    expect(Object.keys(NEW_TREE_PREVIEW_ONLY).map(realPathFor).sort()).toEqual(
      [...PREVIEW_ONLY_ROUTES].sort(),
    );
  });

  it("names the same new addresses the routing does", () => {
    expect(
      Object.keys(NEW_TREE_NEW_ADDRESS).map(asRedirectSource).sort(),
    ).toEqual(Object.keys(NEW_ADDRESS_ROUTES).sort());
  });

  it.each(Object.keys(NEW_TREE_NEW_ADDRESS))(
    "%s is a page only the new tree has an address for",
    (route) => {
      expect(NEW_TREE_ROUTES).toContain(route);
      const address = realPathFor(route);
      // No row yet: today's app has no such page, and the table is held to
      // today's routes. It names nothing by a parameter either.
      expect(webAddressRow(address)).toBeNull();
      expect(route in NEW_TREE_OWES).toBe(false);
      expect(kept[address] ?? []).toEqual([]);
    },
  );

  it.each(Object.keys(NEW_TREE_PREVIEW_ONLY))(
    "%s is a preview-only page, kept out of the product's address table",
    (route) => {
      expect(NEW_TREE_ROUTES).toContain(route);
      const address = realPathFor(route);
      expect(webAddressRow(address)).toBeNull();
      expect(TABLE.has(address)).toBe(false);
      // It holds nothing an address names, so it owes no parameters either.
      expect(route in NEW_TREE_OWES).toBe(false);
      expect(kept[address] ?? []).toEqual([]);
    },
  );
});
