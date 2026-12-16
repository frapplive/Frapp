import { describe, expect, it, vi } from "vitest";
import { size } from "@repo/theme/tokens";
import {
  NEW_ADDRESS_ROUTES,
  NEW_FRAPP_ROUTES,
  PREFERENCES_RETURNS,
} from "../preview.js";
import {
  NOTIFICATION_PLACE,
  type NotificationKind,
} from "@repo/hooks/notification-rows";
import { kindPage } from "./bell";
import { chapterMenuEntries } from "./chapter-button";
import { countLabel } from "./count";
import {
  SHELL_PLACE_NAMES,
  SHELL_PLACES,
  SHELL_WORDS,
  COUNCIL_CHAPTERS_COPY,
  hasCouncilChapters,
  hasShellPlace,
} from "@repo/validation";
import { COUNCIL_ONLY_ROUTES, COUNCIL_ROUTES } from "../routes";
import {
  CHAT_PATH,
  PAGE_PATHS,
  PLACE_PATHS,
  SHELL_PAGES,
  shellPage,
  shellPageFor,
} from "./pages";
import { windowFormFor } from "./use-window-form";

/** A menu's rows by their words, a row with a second list as [word, [...]]. */
function words(entries: ReturnType<typeof chapterMenuEntries>) {
  return entries.map((entry) =>
    entry === "separator"
      ? "separator"
      : entry.submenu
        ? [
            entry.label,
            entry.submenu.map((row) =>
              row === "separator" ? "separator" : row.label,
            ),
          ]
        : entry.label,
  );
}

const other = { id: "c2", name: "Westfield Council", university: null };

/**
 * R15Shell, "the chapter's name by who you are": what is behind the name
 * for each of the four people the board draws.
 */
describe("the chapter's menu, by who you are", () => {
  const press = { onOpenSettings: vi.fn(), onSwitch: vi.fn() };

  it("an officer in two chapters gets Chapter settings and Switch chapter", () => {
    expect(
      words(
        chapterMenuEntries({
          mayOpenSettings: true,
          others: [other],
          ...press,
        }),
      ),
    ).toEqual(["Chapter settings", ["Switch chapter", ["Westfield Council"]]]);
  });

  it("an officer in one chapter gets the one row that applies", () => {
    expect(
      words(
        chapterMenuEntries({ mayOpenSettings: true, others: [], ...press }),
      ),
    ).toEqual(["Chapter settings"]);
  });

  it("a member in two chapters gets Switch chapter only", () => {
    expect(
      words(
        chapterMenuEntries({
          mayOpenSettings: false,
          others: [other],
          ...press,
        }),
      ),
    ).toEqual([["Switch chapter", ["Westfield Council"]]]);
  });

  it("a member in one chapter has nothing behind the name, so it is a plain label", () => {
    expect(
      chapterMenuEntries({ mayOpenSettings: false, others: [], ...press }),
    ).toEqual([]);
  });

  it("switches to the chapter that was pressed", () => {
    const onSwitch = vi.fn();
    const [row] = chapterMenuEntries({
      mayOpenSettings: false,
      others: [other],
      onOpenSettings: vi.fn(),
      onSwitch,
    });
    if (!row || row === "separator" || !row.submenu) throw new Error("no list");
    const first = row.submenu[0];
    if (!first || first === "separator") throw new Error("no chapter");
    first.onSelect();
    expect(onSwitch).toHaveBeenCalledWith("c2");
  });
});

/** R15Shell's two folds, read from the tokens. */
describe("the window's form", () => {
  it("is wide at the boards' width, and down to the first fold", () => {
    expect(windowFormFor(1440)).toBe("wide");
    expect(windowFormFor(size.windowNarrow)).toBe("wide");
  });

  it("loses the third column under the first fold, keeping the sidebar", () => {
    expect(windowFormFor(size.windowNarrow - 1)).toBe("narrow");
    expect(windowFormFor(size.windowRail)).toBe("narrow");
  });

  it("folds the sidebar to its rail under the second", () => {
    expect(windowFormFor(size.windowRail - 1)).toBe("rail");
    expect(windowFormFor(320)).toBe("rail");
  });
});

describe("the shell's pages", () => {
  it("serves every page it names, and names every page it serves", () => {
    // The gallery is the one new route that is not a page of the app.
    // A page at an address today's app has no page at (Appearance, the
    // Settings window's pages) is reached by the rewrite of the route above
    // it, so it has no entry of its own in the routing's list; it is named
    // in NEW_ADDRESS_ROUTES instead, `[page]` written `:page`.
    const own = Object.keys(NEW_ADDRESS_ROUTES);
    const under = (path: string) =>
      own.includes(path.replace(/\[(\w+)\]/g, ":$1"));
    expect(
      SHELL_PAGES.map((page) => page.path)
        .filter((path) => !under(path))
        .sort(),
    ).toEqual(
      NEW_FRAPP_ROUTES.filter(
        // Start a council stands outside the shell (#7695): its own pane,
        // with no sidebar row and no shell header. So do joining and the
        // steps after it (#6560) and founding a chapter (#6562), which come
        // before the app, and bid night (#6561), the projector's full screen.
        // `/billing` is no page: it sends a viewer on by role (#7918).
        (route) =>
          ![
            "/billing",
            "/gallery",
            "/start-council",
            "/join",
            "/welcome",
            "/bid-night",
            "/found",
          ].includes(route),
      ).sort(),
    );
  });

  it("finds a page by its address and by an address under it", () => {
    expect(shellPageFor("/events")?.title).toBe("Calendar");
    expect(shellPageFor("/events/anything")?.title).toBe("Calendar");
    expect(shellPageFor("/eventsx")).toBeNull();
    expect(shellPageFor("/nowhere")).toBeNull();
    // The nearer page wins, whatever order the table lists them in.
    expect(shellPageFor("/settings")?.title).toBe("Settings");
    expect(shellPageFor("/settings/appearance")?.title).toBe("Appearance");
    expect(shellPageFor("/settings/appearance/x")?.title).toBe("Appearance");
    expect(shellPageFor("/settings/other")?.title).toBe("Settings");
  });

  it("lights the row a page lives under: More for what More holds", () => {
    expect(shellPage("/messages").row).toBe("messages");
    expect(shellPage("/events").row).toBe("calendar");
    expect(shellPage("/documents").row).toBe("resources");
    expect(shellPage("/members").row).toBe("more");
    expect(shellPage("/rush").row).toBe("more");
  });

  it("closes every page but the shell's own two, back to chat", () => {
    const stays = SHELL_PAGES.filter((page) => !page.closes).map(
      (page) => page.path,
    );
    expect(stays.sort()).toEqual([CHAT_PATH, "/messages"].sort());
    expect(() => shellPage("/nowhere")).toThrow();
  });

  it("titles every page with a shared word the phone shows too (#6671)", () => {
    const shared = new Set<string>([
      ...Object.values(SHELL_WORDS),
      ...Object.values(SHELL_PLACE_NAMES),
      // A council's Chapters (#7695): web only in the new look, named by the
      // word today's council pages on both apps read.
      COUNCIL_CHAPTERS_COPY.title,
    ]);
    for (const page of SHELL_PAGES) {
      expect([page.path, shared.has(page.title)]).toEqual([page.path, true]);
    }
  });
});

/**
 * The gate's council list names real pages of the new tree, and every place
 * the shell draws for a council opens one of them: a row that leads to a
 * page the gate refuses would bounce the member home.
 */
describe("a council's space", () => {
  it("lists only pages the new tree serves", () => {
    for (const route of [...COUNCIL_ROUTES, ...COUNCIL_ONLY_ROUTES]) {
      // `/preferences` is served only where a sign-in comes back to the
      // new Settings (`PREFERENCES_RETURNS`, 3F3 #7445).
      if (route === "/preferences") {
        expect(Object.keys(PREFERENCES_RETURNS).length).toBeGreaterThan(0);
        continue;
      }
      expect(NEW_FRAPP_ROUTES).toContain(route);
    }
  });

  it("serves every place the shell draws for a council", () => {
    const access = {
      permissions: [
        "members:view",
        "rush:view",
        "chapter-config:view",
        "roles:manage",
      ],
      enabledModules: {},
      kind: "council" as const,
    };
    const drawn = SHELL_PLACES.filter((place) => hasShellPlace(place, access));
    expect(drawn.length).toBeGreaterThan(0);
    // The gate lets a council through to a route and everything under it.
    for (const place of drawn) {
      const path = PLACE_PATHS[place];
      expect(
        COUNCIL_ROUTES.some(
          (route) => path === route || path.startsWith(`${route}/`),
        ),
        path,
      ).toBe(true);
    }
  });

  it("opens a council's Chapters, which the gate serves a council only (#7695)", () => {
    const access = {
      permissions: ["members:view"],
      enabledModules: {},
      kind: "council" as const,
    };
    expect(hasCouncilChapters(access)).toBe(true);
    expect(hasCouncilChapters({ ...access, kind: "chapter" })).toBe(false);
    expect(hasCouncilChapters({ ...access, permissions: [] })).toBe(false);
    expect(COUNCIL_ROUTES).toContain(PAGE_PATHS.chapters);
    expect(COUNCIL_ONLY_ROUTES).toContain(PAGE_PATHS.chapters);
    expect(shellPage(PAGE_PATHS.chapters).row).toBe("chapters");
  });

  it("serves the places every member has, in a chapter, at the shell's pages", () => {
    for (const path of Object.values(PLACE_PATHS)) {
      expect(SHELL_PAGES.map((page) => page.path)).toContain(path);
    }
  });
});

describe("the shell's small words", () => {
  it("stops a count at 99+", () => {
    expect(countLabel(3)).toBe("3");
    expect(countLabel(99)).toBe("99");
    expect(countLabel(100)).toBe("99+");
  });
});

/**
 * Where each kind of notice opens, read from the shared rule
 * (`NOTIFICATION_PLACE`) since #6671: the same pages the bell's own table
 * named before it.
 */
describe("the notifications panel's pages, by kind", () => {
  // The bell's own table before #6671, which every kind still lands on.
  const before: Record<NotificationKind, string | null> = {
    mention: "/chat",
    channel: "/chat",
    chat: "/chat",
    announcement: "/chat",
    dm: "/messages",
    group: "/messages",
    join: "/members",
    tasks: "/events",
    events: "/events",
    service: "/profile",
    points: "/profile",
    recap: "/chat",
    billing: null,
    // A new report opens Settings' report queue since 3F10 (#7452).
    reports: "/settings/chapter/chat?tab=chat&view=reports",
    import: null,
    other: null,
  };

  it("opens every kind where it opened before", () => {
    const kinds = Object.keys(NOTIFICATION_PLACE) as NotificationKind[];
    expect(kinds.sort()).toEqual(Object.keys(before).sort());
    for (const kind of kinds)
      expect([kind, kindPage(kind)]).toEqual([kind, before[kind]]);
  });
});
