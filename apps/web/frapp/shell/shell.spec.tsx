import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { size } from "@repo/theme/tokens";
import { dashboardRoutes } from "@/frapp/shell/route-pages";
import {
  NOTIFICATION_PLACE,
  notificationLook,
  type NotificationKind,
} from "@repo/hooks/notification-rows";
import type { NotificationRow } from "@repo/hooks/use-notification-list";
import { settingsPageById, settingsPagePath } from "@repo/hooks/settings-pages";
import { openEntry } from "./bell";
import { chapterMenuEntries } from "./chapter-button";
import { countLabel } from "@repo/validation";
import {
  SHELL_PLACE_NAMES,
  SHELL_PLACES,
  SHELL_WORDS,
  COUNCIL_CHAPTERS_COPY,
  hasCouncilChapters,
  hasShellPlace,
  setupLinesFor,
  SUGGESTION_WORDS,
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
import { windowFormFor } from "@repo/ui/web/window-form";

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

const other = { id: "c2", name: "Westfield Council", detail: null };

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
    // The shell's own pages (`app/(frapp)/(shell)`), less those that are no
    // page of the app: the catch-all (#7693), the gallery (#6445),
    // `/billing`, which sends a viewer on by role (#7918), and the minutes
    // addresses, which replace themselves with where the minutes open
    // (#7290).
    const served = dashboardRoutes(
      path.resolve(__dirname, "../../app/(frapp)/(shell)"),
    ).filter(
      (route) =>
        !["/[...missing]", "/billing", "/gallery"].includes(route) &&
        !route.startsWith("/meetings/"),
    );
    expect(SHELL_PAGES.map((page) => page.path).sort()).toEqual(served.sort());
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
      // The board's own words, on both apps (#8869).
      SUGGESTION_WORDS.title,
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
    const served = dashboardRoutes();
    for (const route of [...COUNCIL_ROUTES, ...COUNCIL_ONLY_ROUTES]) {
      expect(served).toContain(route);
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

  it("opens a council's setup list, which its founder is offered (#8757)", () => {
    expect(
      setupLinesFor(["*"], {}, { kind: "council" }).length,
    ).toBeGreaterThan(0);
    expect(COUNCIL_ROUTES).toContain(PAGE_PATHS.setup);
    expect(COUNCIL_ONLY_ROUTES).not.toContain(PAGE_PATHS.setup);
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
  // The bell's own table before #6671, which every kind of then still lands
  // on, and where each kind since opens.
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
    // A vote on bids, and Recruitment's own (#7674).
    "bid-vote": "/rush?vote=vote-1",
    recruitment: "/rush",
    // An invite; a request opens the council's Chapters (#8916).
    council: "/settings/chapter/profile?view=type",
    // The role someone just got, where its email is (#6598).
    role: "/settings/chapter/roles?view=role&item=role-1",
    // Went nowhere until the reminders needed it (#8877).
    billing: settingsPagePath(settingsPageById("billing")),
    // A new report opens Settings' report queue since 3F10 (#7452).
    reports: "/settings/chapter/chat?tab=chat&view=reports",
    // Each names its own suggestion (#8869); one that didn't opens nothing.
    suggestions: null,
    import: null,
    other: null,
  };

  const entryAddress = (row: NotificationRow) => {
    const go = vi.fn<(address: string) => void>();
    openEntry(row, "open", go);
    return go.mock.lastCall?.[0] ?? null;
  };
  /** A notice of each kind that names nothing finer than its page. */
  const screen = (name: string) => ({ target: { screen: name } });
  const notices: Record<NotificationKind, Record<string, unknown>> = {
    mention: { ...screen("chat"), mentioned: true },
    channel: { ...screen("chat"), chatKind: "channel" },
    chat: screen("chat"),
    announcement: { ...screen("chat"), chatKind: "announcement" },
    dm: { ...screen("chat"), chatKind: "dm" },
    group: { ...screen("chat"), chatKind: "group" },
    join: screen("members"),
    tasks: screen("tasks"),
    events: screen("events"),
    service: screen("service"),
    points: screen("points"),
    recap: screen("activity"),
    "bid-vote": { target: { screen: "bid_vote", voteId: "vote-1" } },
    recruitment: screen("rush"),
    council: screen("council_link"),
    role: { target: { screen: "roles", roleId: "role-1" } },
    billing: screen("billing"),
    reports: screen("chat_reports"),
    suggestions: screen("suggestions"),
    import: screen("discord_import"),
    other: {},
  };

  it("opens every kind where it opened before", () => {
    const kinds = Object.keys(NOTIFICATION_PLACE) as NotificationKind[];
    expect(kinds.sort()).toEqual(Object.keys(before).sort());
    for (const kind of kinds) {
      const row = { id: "n", title: "", created_at: "", data: notices[kind] };
      expect(notificationLook(row).kind).toBe(kind);
      // Points and hours open their own tab of Profile (3D7, #7439).
      const [page] = (entryAddress(row) ?? "").split("?open=");
      expect([kind, page || null]).toEqual([kind, before[kind]]);
    }
  });

  it("opens Recruitment's settings at the card channel when its cards stopped (#8526)", () => {
    const row = {
      id: "n",
      title: "",
      created_at: "",
      data: { target: { screen: "rush_settings" } },
    };
    expect(notificationLook(row).kind).toBe("recruitment");
    expect(entryAddress(row)).toBe(
      "/settings/chapter/recruitment?setting=card-channel",
    );
  });

  it("opens a chapter's request on the council's Chapters (#8916)", () => {
    const row = {
      id: "n",
      title: "",
      created_at: "",
      data: { target: { screen: "council_chapters" } },
    };
    expect(notificationLook(row).kind).toBe("council");
    expect(entryAddress(row)).toBe(PAGE_PATHS.chapters);
  });
});
