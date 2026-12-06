import { describe, expect, it, vi } from "vitest";
import { size } from "@repo/theme/tokens";
import { NEW_FRAPP_ROUTES } from "../preview.js";
import {
  NOTIFICATION_PLACE,
  splitNotificationsByDay,
  type NotificationKind,
} from "@repo/hooks/notification-rows";
import { kindPage } from "./bell";
import { chapterMenuEntries } from "./chapter-button";
import { countLabel } from "./count";
import {
  SHELL_PLACE_NAMES,
  SHELL_PLACES,
  SHELL_WORDS,
  askAboutLabel,
  hasShellPlace,
  moreUnreadLabel,
  showAllLabel,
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
    expect(SHELL_PAGES.map((page) => page.path).sort()).toEqual(
      NEW_FRAPP_ROUTES.filter((route) => route !== "/gallery").sort(),
    );
  });

  it("finds a page by its address and by an address under it", () => {
    expect(shellPageFor("/events")?.title).toBe("Calendar");
    expect(shellPageFor("/events/anything")?.title).toBe("Calendar");
    expect(shellPageFor("/eventsx")).toBeNull();
    expect(shellPageFor("/nowhere")).toBeNull();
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

  it("titles each page with the shared word the phone shows for it (#6671)", () => {
    expect(
      Object.fromEntries(SHELL_PAGES.map((page) => [page.path, page.title])),
    ).toEqual({
      [CHAT_PATH]: SHELL_WORDS.chat,
      [PLACE_PATHS.messages]: SHELL_PLACE_NAMES.messages,
      [PLACE_PATHS.calendar]: SHELL_PLACE_NAMES.calendar,
      [PLACE_PATHS.resources]: SHELL_PLACE_NAMES.resources,
      [PLACE_PATHS.directory]: SHELL_PLACE_NAMES.directory,
      [PLACE_PATHS.recruitment]: SHELL_PLACE_NAMES.recruitment,
      [PAGE_PATHS.ask]: SHELL_WORDS.ask,
      [PAGE_PATHS.profile]: SHELL_WORDS.profile,
      [PAGE_PATHS.settings]: SHELL_WORDS.settings,
      [PAGE_PATHS.whatsNew]: SHELL_WORDS.whatsNew,
    });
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
    for (const place of drawn) {
      expect(COUNCIL_ROUTES).toContain(PLACE_PATHS[place]);
    }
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

  it("says what is unread further down, and how to see everything again", () => {
    expect(moreUnreadLabel(1)).toBe("1 more unread");
    expect(showAllLabel(61)).toBe("Show all 61");
  });

  it("hands the typed words to Frapp Intelligence", () => {
    expect(askAboutLabel(" banquet ")).toBe(
      'Ask Frapp Intelligence about "banquet"',
    );
  });
});

describe("the notifications panel's days", () => {
  const entry = (createdAt: string) => ({
    key: createdAt,
    lead: { id: createdAt, created_at: createdAt },
    rows: [],
    messageCount: 0,
    bundled: false,
    unreadIds: [],
  });

  it("puts today's first under Today and the rest under Earlier, in the order given", () => {
    const now = new Date(2026, 11, 2, 20, 0);
    const morning = new Date(2026, 11, 2, 8, 5).toISOString();
    const yesterday = new Date(2026, 11, 1, 23, 0).toISOString();
    const lastWeek = new Date(2026, 10, 25, 12, 0).toISOString();
    const { today, earlier } = splitNotificationsByDay(
      [entry(morning), entry(yesterday), entry(lastWeek)],
      now,
    );
    expect(today.map((row) => row.key)).toEqual([morning]);
    expect(earlier.map((row) => row.key)).toEqual([yesterday, lastWeek]);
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
    reports: null,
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
