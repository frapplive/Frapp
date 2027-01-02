import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { routePages } from "@/frapp/shell/route-pages";
import { recordAt } from "@/frapp/shell/opens-as";
import { SHELL_PAGES } from "@/frapp/shell/pages";

/**
 * Every page has a way back and the sidebar says where you are (Paul
 * 2026-11-20: a meeting's minutes opened with no X, no back and nothing lit in
 * the sidebar). The app's pages (`app/(frapp)`, since the flip, #6460) are
 * walked against the shell's own table, `SHELL_PAGES` (`frapp/shell/pages.ts`,
 * Stage 1.4, #6447): the current shell's title table and nav config are not
 * theirs to lean on (`spec/ui/cutover.md` § The fence). Every new page is in
 * that table with its name and the sidebar row it lights, or opens over the
 * page that lights one (`opens-as.ts`), whose way back the shell draws; and
 * the page's file must draw through the table, so a page can't land unseen,
 * the way the meeting's minutes page did.
 *
 * A page that is not a page of the app is named here instead, with why.
 */
const NEW_TREE_OWES: Readonly<Record<string, string>> = {
  "/gallery":
    "Stage 1's component gallery (#6445), at /gallery. It is the design " +
    "system's workbench, kept past the flip, not a member's page: nothing " +
    "in the app leads to it, so it has no close to draw and lights no " +
    "sidebar row.",
  // The minutes addresses (#7290): records, which open over whatever page
  // they were pressed on (`opens-as.ts`) and close to it. They light no row
  // of their own, and draw their own way out.
  "/meetings/[id]": "Minutes, closed to what they were opened from.",
  "/meetings/[id]/notes": "An old link to the same minutes.",
  "/meetings/[id]/transcript": "Their transcript, which goes back to them.",
  // Recruitment's public pages (3G9, #7422): a prospect's, with no account,
  // so they sit outside the shell (`app/(frapp)/(public)/layout.tsx`) and
  // have no sidebar to light or app to close back to.
  "/f/[slug]":
    "A chapter's interest form, opened from a QR code with no account.",
  "/withdraw":
    "The withdraw link's page, opened from an email with no account.",
  "/bid": "Where an old bid link lands, opened from an email.",
  "/recruitment/confirm":
    "Where an old bid confirmation link lands, opened from an email.",
  // `/billing` (#7918): no page of its own. It reads the viewer's
  // permissions and replaces itself with Plan and billing or chat, drawing
  // a loading shape for that moment, as today's `/billing` does.
  "/billing":
    "Sends /billing on to Plan and billing or chat by role, then replaces itself.",
  // The new tree's catch-all (3H, #7693): it only calls `notFound()`, so the
  // shell draws `(shell)/not-found.tsx`, which has its own header and the one way
  // on to Messages; the sidebar beside it is the way anywhere else.
  "/[...missing]":
    "Any address no page answers: the not-found page, inside the shell.",
  // An AI app sends a member here to say yes or no (#8039); both go back to it.
  "/connect": "Connecting an AI app, with no shell around it.",
  // Starting a council (#8757): outside the shell, since a founder may have
  // no chapter yet. Back on its first step goes to Messages, or to joining
  // with no space.
  "/start-council":
    "Starting a council, before the app, with Back on each step until it opens.",
  // Joining (Cutover 4.2, #6560): before the app, outside the shell. The
  // invite's house goes forward by signing in, Open <chapter> or a pasted
  // link; with no chapter there is nowhere back to.
  "/join": "Joining from an invite, before the app, with no shell around it.",
  // The steps after a join: each goes forward to the chapter's channel.
  "/welcome": "The name step, which leads into the chapter.",
  // Founding a chapter (Cutover 4.4, #6562): before the app, outside the
  // shell. The
  // colour step goes Back to Find; once the chapter is open every step
  // leads into it.
  "/found":
    "Founding a chapter, before the app, with Back on each step until it opens.",
  // The Frapp team's check of a council (#8756), from its email: two answers
  // and nowhere to go back to.
  "/council-review": "The council review, with no shell around it.",
  // Where Frapp's team handles what's reported between chapters, from its
  // email: someone on the team may have no chapter to go back to.
  "/team/reports": "Frapp's own reports, with no shell around them.",
  // What a council shares with its school (#8827): one page for someone who
  // belongs to no space.
  "/school": "The school's page, with no shell around it.",
  // The big screen's code for a council event (#8909): a projector's page,
  // opened from a link on a slide by whoever is at the computer.
  "/event-code/[key]":
    "A council event's code for the room, with no shell around it.",
  // Sign-in (Cutover 4.6, #6564): before the app, outside the shell; it goes
  // forward by signing in, and the email code and password have their own
  // Back to the ways in.
  "/sign-in": "Sign-in, before the app, with no shell around it.",
  "/desktop-sign-in":
    "The desktop app's sign-in hand-off in the browser, with no shell around it.",
};

/** The places that light no row of `ShellRowId`'s, with why. */
const UNLIT: Readonly<Record<string, string>> = {
  "/chat": "Its channel is lit, in the sidebar's own list.",
  "/suggestions": "Opened from your own menu, beside the sidebar.",
  "/setup": "First steps' own row, which goes once they are done.",
};

const NEW_TREE = routePages();
const NEW_TREE_ROUTES = NEW_TREE.map((page) => page.route);
const NEW_TREE_PAGES = NEW_TREE_ROUTES.filter(
  (route) => !(route in NEW_TREE_OWES),
);

/** The source of a new-tree page's `page.tsx`. */
function newTreePageSource(route: string): string {
  const page = NEW_TREE.find((entry) => entry.route === route);
  return readFileSync(page!.file, "utf8");
}

describe("every new-tree page is in the new shell's table", () => {
  it("finds the new tree's pages", () => {
    expect(NEW_TREE_ROUTES.length).toBeGreaterThan(0);
  });

  it.each(NEW_TREE_PAGES)("%s has a name in the shell's table", (route) => {
    const page = SHELL_PAGES.find((entry) => entry.path === route);
    expect(
      page,
      `${route} is a new-tree page the shell's table doesn't name. Add it to ` +
        "SHELL_PAGES (frapp/shell/pages.ts) with its title and the sidebar " +
        "row it lights.",
    ).toBeDefined();
    expect(page?.title.trim()).not.toBe("");
  });

  it.each(NEW_TREE_PAGES)(
    "%s lights a sidebar row, or opens over the page that lights one",
    (route) => {
      const page = SHELL_PAGES.find((entry) => entry.path === route);
      expect(
        Boolean(page?.row) ||
          recordAt(route) !== null ||
          Object.hasOwn(UNLIT, route),
        `${route} lights nothing and opens over nothing, so a member sees no ` +
          "sign of where they are or how to leave.",
      ).toBe(true);
    },
  );

  it.each(NEW_TREE_PAGES)(
    "%s draws its header from the table, by its own address",
    (route) => {
      // The page's own header draws its title from the table, by its address:
      // the file names the address it is served at and reads the table.
      const source = newTreePageSource(route);
      expect(source).toContain(`"${route}"`);
      expect(source).toMatch(/shellPage\(/);
    },
  );

  it.each(SHELL_PAGES.map((page) => page.path))(
    "%s in the shell's table is a page",
    (address) => {
      expect(NEW_TREE_ROUTES).toContain(address);
    },
  );

  it.each(Object.keys(NEW_TREE_OWES))("%s is still a page", (route) => {
    expect(NEW_TREE_ROUTES).toContain(route);
  });
});
