import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DASHBOARD_NAV_ITEMS } from "@/components/layout/nav-config";
import { currentFor } from "@/components/layout/sidebar";
import { resolvePageTitle } from "@/components/layout/page-title";
import { dashboardRoutes } from "@/components/layout/dashboard-routes";
import { realPathFor } from "@/frapp/preview.js";
import { CHAT_PATH, SHELL_PAGES } from "@/frapp/shell/pages";

/**
 * Every page has a way back and the sidebar says where you are (rulebook § 8,
 * Paul 2026-11-20: a meeting's minutes opened with no X, no back and nothing
 * lit in the sidebar). Walks every route under `app/(dashboard)`, so a new
 * page fails here until it has both, instead of reaching Paul first.
 *
 * - Title: the page header draws its title and its close (`ToolPageHeader`)
 *   from `resolvePageTitle`; a route it can't name opens untitled.
 * - Sidebar: a nav row is current on the route or a route under it (a page
 *   still under More lights More, `sidebar.tsx`), or the route is one of the
 *   doors outside the nav listed below.
 */

/**
 * The conversation is the shell's own page, with no tool page to close:
 * alone on `/chat`, and beside its list on Messages, which lights its row.
 */
const NOT_A_TOOL_PAGE = new Set(["/", "/chat", "/messages"]);

/**
 * Pages outside the sidebar, and the door each opens from. A page here still
 * needs a title (so its header has a close); it just has no row to light.
 */
const OFF_NAV_DOORS: Readonly<Record<string, string>> = {
  "/profile": "the member's menu at the sidebar's foot",
  "/preferences": "the member's menu at the sidebar's foot",
  "/settings": "the member's menu at the sidebar's foot",
  "/affiliations": "the member's menu at the sidebar's foot",
  "/whats-new": "the member's menu at the sidebar's foot",
  // New's own row, which lights on it (`sidebar.tsx`).
  "/ask": "the New row",
};

// A dynamic segment gets a sample value.
const ALL = dashboardRoutes()
  .map((r) => r.replace(/\[[^\]]+\]/g, "sample-id"))
  .filter((r) => !NOT_A_TOOL_PAGE.has(r));

describe("every dashboard page has a way back and a place in the sidebar", () => {
  it("finds the routes", () => {
    expect(ALL.length).toBeGreaterThan(10);
  });

  it.each(ALL)("%s has a title, so its header draws a close", (route) => {
    expect(resolvePageTitle(route)).not.toBeNull();
  });

  it.each(ALL)("%s lights a sidebar row or is a listed door", (route) => {
    const lit = DASHBOARD_NAV_ITEMS.some(
      (item) => currentFor(item, route) !== undefined,
    );
    expect(lit || route in OFF_NAV_DOORS).toBe(true);
  });
});

/**
 * The new tree's pages (`app/(frapp)`, the UI cutover) are walked against
 * the new shell's own table, `SHELL_PAGES` (`frapp/shell/pages.ts`, Stage
 * 1.4, #6447): the current shell's title table and nav config are not
 * theirs to lean on (`spec/ui/cutover.md` § The fence). Every new page is
 * in that table with its name, the sidebar row it lights and whether it
 * closes, and the page's file must draw through the table, so a page can't
 * land unseen, the way the meeting's minutes page did.
 *
 * A page that is not a page of the app is named here instead, with why.
 */
const NEW_TREE_OWES: Readonly<Record<string, string>> = {
  "/x/gallery":
    "Stage 1's component gallery (#6445), served at /gallery to an account " +
    "previewing the new app and to nobody else. It is the design system's " +
    "workbench, not a member's page: nothing in the app leads to it, so it " +
    "has no close to draw and lights no sidebar row. The flip PR decides " +
    "whether it stays as an internal page or goes, and removes this line " +
    "either way.",
  // Today's minutes addresses (3B12, #7290), rewritten for a previewer by
  // `MEETING_ADDRESSES` in `frapp/preview.js`: each reads the minutes and
  // replaces itself with their meeting's page in Calendar (which lights its
  // row and closes), the editor for a draft, or today's page. It draws a
  // skeleton for that moment and is never a page a member stays on.
  "/x/meetings/[id]":
    "Resolves /meetings/<id> to the minutes' event page, then replaces itself.",
  "/x/meetings/[id]/notes":
    "Resolves /meetings/<id>/notes to the event page, then replaces itself.",
  "/x/meetings/[id]/transcript":
    "Resolves /meetings/<id>/transcript to the transcript's page, then replaces itself.",
  // Recruitment's public pages (3G9, #7422): a prospect's, with no account,
  // so they sit outside the shell (`app/(frapp)/(public)/x/layout.tsx`) and
  // have no sidebar to light or app to close back to. `PUBLIC_ROUTES` in
  // `frapp/preview.js` serves them.
  "/x/f/[slug]":
    "A chapter's interest form, opened from a QR code with no account.",
  "/x/withdraw":
    "The withdraw link's page, opened from an email with no account.",
  "/x/recruitment/confirm":
    "The bid confirmation, opened from an email with no account.",
  // `/billing` (#7918): no page of its own. It reads the viewer's
  // permissions and replaces itself with Plan and billing or chat, drawing
  // a loading shape for that moment, as today's `/billing` does.
  "/x/billing":
    "Sends /billing on to Plan and billing or chat by role, then replaces itself.",
  // The new tree's catch-all (3H, #7693): it only calls `notFound()`, so the
  // shell draws `x/not-found.tsx`, which has its own header and the one way
  // on to Messages; the sidebar beside it is the way anywhere else.
  "/x/[...missing]":
    "Any address no page answers: the not-found page, inside the shell.",
  // Start a council (3H step 3, #7695): outside the shell, since a founder
  // may have no chapter yet (`app/(frapp)/(standalone)/x/layout.tsx`). Its
  // own pane's X goes back to Messages, or to joining with no space.
  "/x/start-council":
    "Start a council, a short form outside the shell with its own close.",
  // Joining (Cutover 4.2, #6560): before the app, outside the shell. The
  // invite's house goes forward by signing in, Open <chapter> or a pasted
  // link; with no chapter there is nowhere back to.
  "/x/join": "Joining from an invite, before the app, with no shell around it.",
  // The steps after a join: each goes forward to the chapter's channel.
  "/x/welcome": "Your room and the front door, which lead into the chapter.",
  // Founding a chapter (Cutover 4.4, #6562): before the app, outside the
  // shell. Find your chapter goes back to joining (Paste a link); the
  // colour step goes Back to Find; once the chapter is open every step
  // leads into it.
  "/x/found":
    "Founding a chapter, before the app, with Back on each step until it opens.",
  // A bid (Cutover 4.3, #6561): a prospect's, before the app, served to
  // every browser (`OPEN_ROUTES`, `app/(frapp)/(open)/x/layout.tsx`); it goes
  // forward by signing in, the yes or Say no, then the welcome's steps.
  "/x/bid": "A bid, before the app, with no shell around it.",
  // Bid night: the projector page, full screen, with nothing to go back to.
  "/x/bid-night": "Bid night on the projector, full screen with no chrome.",
  // Sign-in (Cutover 4.6, #6564): before the app, outside the shell; it goes
  // forward by signing in, and the email code and password have their own
  // Back to the ways in.
  "/x/sign-in": "Sign-in, before the app, with no shell around it.",
  "/x/desktop-sign-in":
    "The desktop app's sign-in hand-off in the browser, with no shell around it.",
};

const NEW_TREE_DIR = path.resolve(__dirname, "../../app/(frapp)");
const NEW_TREE_ROUTES = dashboardRoutes(NEW_TREE_DIR);
const NEW_TREE_PAGES = NEW_TREE_ROUTES.filter(
  (route) => !(route in NEW_TREE_OWES),
);

/** The source of a new-tree page's `page.tsx`. */
function newTreePageSource(route: string): string {
  return readFileSync(path.join(NEW_TREE_DIR, route, "page.tsx"), "utf8");
}

describe("every new-tree page is in the new shell's table", () => {
  it("finds the new tree's pages", () => {
    expect(NEW_TREE_ROUTES.length).toBeGreaterThan(0);
  });

  it.each(NEW_TREE_PAGES)("%s has a name in the shell's table", (route) => {
    const page = SHELL_PAGES.find((entry) => entry.path === realPathFor(route));
    expect(
      page,
      `${route} is a new-tree page the shell's table doesn't name. Add it to ` +
        "SHELL_PAGES (frapp/shell/pages.ts) with its title, the sidebar row " +
        "it lights and whether it closes.",
    ).toBeDefined();
    expect(page?.title.trim()).not.toBe("");
  });

  it.each(NEW_TREE_PAGES)(
    "%s closes, lights a sidebar row, or is the shell's own first page",
    (route) => {
      const page = SHELL_PAGES.find(
        (entry) => entry.path === realPathFor(route),
      );
      // A page a member can't close and that lights nothing gives no sign
      // of where they are or how to leave. Chat is the one exception: it is
      // what every close goes back to, and its own channel is lit.
      expect(
        Boolean(page?.closes) || Boolean(page?.row) || page?.path === CHAT_PATH,
      ).toBe(true);
    },
  );

  it.each(NEW_TREE_PAGES)(
    "%s draws its header from the table, by its own address",
    (route) => {
      // The header (the title, and the close where the page closes) is
      // drawn from the table by the page's own header, by its address: the
      // file names the address it is served at and reads the table.
      const source = newTreePageSource(route);
      expect(source).toContain(`"${realPathFor(route)}"`);
      expect(source).toMatch(/shellPage\(/);
    },
  );

  it.each(SHELL_PAGES.map((page) => page.path))(
    "%s in the shell's table is a page",
    (address) => {
      expect(NEW_TREE_ROUTES).toContain(`/x${address}`);
    },
  );

  it.each(Object.keys(NEW_TREE_OWES))("%s is still a page", (route) => {
    expect(NEW_TREE_ROUTES).toContain(route);
  });
});
