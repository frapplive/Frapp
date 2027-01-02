import { describe, expect, it } from "vitest";
import {
  SETTINGS_CLUSTER_NAMES,
  SETTINGS_PAGES,
  chapterSettingsPages,
  hasSettingHome,
  searchSettingsPages,
  settingHomeHint,
  settingsMatchCount,
  settingsOnPage,
  settingsPageBySlug,
  settingsPageItem,
  settingsPageLocks,
  settingsPageView,
  isSettingsPageBuilt,
  isSettingsPath,
  settingsAddress,
  settingNewWebPath,
  settingsPagePath,
  settingsPagesFor,
  type SettingsPagesContext,
} from "./settings-pages";
import {
  SETTINGS_INDEX,
  SETTINGS_PAGE_VIEWS,
  canChangeSetting,
  searchSettings,
  settingEntryById,
} from "./settings-search";

const on = () => true;
// As the new Settings asks (`useSettingsPages`): Appearance and the
// settings only it has are listed.
const as = (permissions: string[]): SettingsPagesContext => ({
  permissions,
  aiAvailable: true,
  isModuleEnabled: on,
  newSettings: true,
});
const ids = (ctx: SettingsPagesContext) =>
  settingsPagesFor(ctx).map((page) => page.id);
const USER = [
  "notifications",
  "chat",
  "appearance",
  "linked-apps",
  "intelligence",
  "account",
  "devices",
];

describe("the new Settings' pages", () => {
  it("are twenty-one: seven under User and fourteen under Chapter", () => {
    expect(SETTINGS_PAGES).toHaveLength(21);
    expect(
      SETTINGS_PAGES.filter((page) => page.area === "personal"),
    ).toHaveLength(7);
    expect(chapterSettingsPages(SETTINGS_PAGES)).toHaveLength(14);
  });

  it("each has its own address", () => {
    const paths = SETTINGS_PAGES.map(settingsPagePath);
    expect(new Set(paths).size).toBe(paths.length);
    expect(settingsPagePath(settingsPageBySlug("chapter", "points")!)).toBe(
      "/settings/chapter/points",
    );
    expect(settingsPageBySlug("personal", "points")).toBeUndefined();
  });

  it("gives a member only the seven under User (R12Member)", () => {
    expect(ids(as(["members:view"]))).toEqual(USER);
  });

  it("leaves your Frapp Intelligence page out where the server has no AI", () => {
    expect(
      ids({
        permissions: ["members:view"],
        aiAvailable: false,
        isModuleEnabled: on,
      }),
    ).not.toContain("intelligence");
  });

  it("gives a chair User and only their own area (R12Chair)", () => {
    const chair = ids(as(["members:view", "channels:manage"]));
    expect(chair).toEqual([...USER, "chapter-chat"]);
    expect(
      chapterSettingsPages(
        settingsPagesFor(as(["members:view", "channels:manage"])),
      ),
    ).toHaveLength(1);
  });

  it("gives a chair of two areas both, in the list's order", () => {
    expect(
      ids(as(["members:view", "reports:export", "channels:manage"])),
    ).toEqual([...USER, "chapter-chat", "reports"]);
  });

  it("gives a recruitment chair Recruitment, from rush:manage (3F9)", () => {
    const chair = {
      ...as(["members:view", "rush:view", "rush:manage"]),
      newSettings: true,
    };
    expect(ids(chair)).toEqual([...USER, "recruitment"]);
    // Today's search: no Recruitment page, no Appearance (3F10) and no
    // Signed-in devices (#6564).
    expect(ids({ ...chair, newSettings: false })).toEqual(
      USER.filter((id) => id !== "appearance" && id !== "devices"),
    );
    expect(ids(as(["members:view", "rush:view"]))).toEqual(USER);
  });

  it("gives a page to whoever can read it, or holds one of its tools (#7900)", () => {
    const fresh = (permissions: string[]) => ({
      ...as(permissions),
      newSettings: true,
    });
    // A treasurer with billing:view alone reads Plan and billing.
    expect(ids(fresh(["billing:view"]))).toEqual([...USER, "billing"]);
    // A points chair or a treasurer reaches Points and hours by a tool.
    expect(ids(fresh(["points:view_all"]))).toEqual([
      ...USER,
      "points-and-hours",
    ]);
    // Adjust points sits in the ledger, which takes `points:view_all`.
    expect(ids(fresh(["points:adjust"]))).toEqual(USER);
    expect(ids(fresh(["service:approve"]))).toContain("points-and-hours");
    // A config reader reads Roles and permissions and the AI switches.
    const reader = ids(fresh(["chapter-config:view", "members:view"]));
    expect(reader).toContain("roles");
    expect(reader).toContain("chapter-intelligence");
    // A member reads none of them.
    expect(ids(fresh(["members:view", "rush:view"]))).toEqual(USER);
  });

  it("can't change what it only reads (#7900)", () => {
    const plan = settingEntryById("plan")!;
    expect(canChangeSetting(plan, ["billing:view"])).toBe(false);
    expect(canChangeSetting(plan, ["billing:view", "billing:manage"])).toBe(
      true,
    );
    const ai = settingEntryById("chapter-ai")!;
    expect(canChangeSetting(ai, ["chapter-config:view"])).toBe(false);
    expect(canChangeSetting(ai, ["*"])).toBe(true);
    expect(canChangeSetting(plan, undefined)).toBe(false);
  });

  it("hides an area whose module is off", () => {
    expect(
      ids({
        permissions: ["members:view", "geofences:manage"],
        aiAvailable: true,
        isModuleEnabled: (key) => key !== "hours",
        newSettings: true,
      }),
    ).toEqual(USER);
  });

  it("gives an exec every page (R12You)", () => {
    expect(ids(as(["*"]))).toEqual(SETTINGS_PAGES.map((page) => page.id));
  });

  it("lists nothing under Chapter while the grants are unknown", () => {
    expect(ids(as([]))).toEqual(USER);
    expect(
      chapterSettingsPages(
        settingsPagesFor({ permissions: undefined, aiAvailable: true }),
      ),
    ).toEqual([]);
  });

  it("lists a page's settings the viewer can change", () => {
    const chat = settingsOnPage("chapter-chat", as(["channels:manage"]));
    expect(chat.map((entry) => entry.id)).toEqual(["channels"]);
  });

  it("tells a page a viewer has from a list in it they don't", () => {
    const fields = { page: "members", view: "fields" } as const;
    const classes = as(["members:view", "members:order"]);
    expect(hasSettingHome({ page: "members" }, classes)).toBe(true);
    expect(hasSettingHome(fields, classes)).toBe(false);
    expect(
      hasSettingHome(
        fields,
        as(["chapter-config:view", "chapter-config:manage"]),
      ),
    ).toBe(true);
    // A role has no setting of its own in the index: who has the page has it.
    const role = { page: "roles", view: "role" } as const;
    expect(hasSettingHome(role, classes)).toBe(false);
    expect(hasSettingHome(role, as(["*"]))).toBe(true);
  });

  it("names where a setting lives by its page and tab", () => {
    expect(settingHomeHint(settingEntryById("event-types")!)).toBe(
      "Calendar · Events",
    );
    // Its tab, Hours, is already in the page's name.
    expect(settingHomeHint(settingEntryById("service-rules")!)).toBe(
      "Points and hours",
    );
    expect(settingHomeHint(settingEntryById("quiet-hours")!)).toBe(
      "Notifications",
    );
  });

  it("splits search into User and Chapter, always in that order (R12Search)", () => {
    const found = searchSettingsPages("points", as(["*"]));
    // Fixed, so the groups never swap places between keystrokes.
    expect(found.map((group) => group.area)).toEqual(["personal", "chapter"]);
    expect(found[0]!.matches.map((match) => match.entry.id)).toContain(
      "chapter-alerts",
    );
    // The page it names comes before what's on it.
    expect(found[1]!.pages.map((page) => page.id)).toEqual([
      "points-and-hours",
    ]);
    expect(found[1]!.matches[0]?.entry.id).toBe("module-points");
    // A tab the page's name already says isn't said twice.
    expect(found[1]!.matches[0]?.hint).toBe("Points and hours");
    expect(settingsMatchCount(found)).toBe(
      found.reduce(
        (sum, group) => sum + group.pages.length + group.matches.length,
        0,
      ),
    );
    expect(
      searchSettingsPages("points", as(["members:view"])).map((g) => g.area),
    ).toEqual(["personal"]);
  });

  it("lists on web only what web can open", () => {
    const web = { ...as(["*"]), platform: "web" as const };
    const ids = settingsOnPage("notifications", web).map((entry) => entry.id);
    expect(ids).toContain("quiet-hours");
    expect(ids).not.toContain("push");
    expect(
      settingsOnPage("notifications", { ...web, platform: "phone" }).map(
        (entry) => entry.id,
      ),
    ).toContain("push");
  });

  it("gives a council no Chapter pages on the phone (#5933; web only, #7695)", () => {
    const council = { ...as(["*"]), council: true, platform: "phone" as const };
    expect(chapterSettingsPages(settingsPagesFor(council))).toEqual([]);
    expect(
      searchSettingsPages("points", council).map((group) => group.area),
    ).toEqual(["personal"]);
  });

  it("gives a council on web only what its routes serve (#7695)", () => {
    const council = { ...as(["*"]), council: true, platform: "web" as const };
    const pages = chapterSettingsPages(settingsPagesFor(council));
    expect(pages.map((page) => [page.id, page.title])).toEqual([
      ["chapter-profile", "Council profile"],
      ["billing", "Plan and billing"],
      ["roles", "Roles and permissions"],
      ["logs", "Logs"],
    ]);
    // Its profile holds the name, logo and accent, and nothing that reads
    // the chapter's config.
    expect(
      settingsOnPage("chapter-profile", council).map((entry) => entry.id),
    ).toEqual(["chapter-name", "logo", "accent"]);
    expect(
      searchSettingsPages("points", council).map((group) => group.area),
    ).toEqual(["personal"]);
    expect(
      searchSettingsPages("logo", council)
        .find((group) => group.area === "chapter")
        ?.matches.map((match) => match.entry.id),
    ).toEqual(["logo"]);
    // Named by the council's page, wherever search says where it lives.
    expect(
      searchSettingsPages("accent", council)
        .find((group) => group.area === "chapter")
        ?.matches.map((match) => match.hint),
    ).toEqual(["Council profile"]);
    // Chapter matches a council can't change never take its places.
    const its = new Set(
      chapterSettingsPages(settingsPagesFor(council)).flatMap((page) =>
        settingsOnPage(page.id, council).map((entry) => entry.id),
      ),
    );
    for (const query of ["a", "l", "lo", "role", "color"]) {
      const chapter = searchSettingsPages(query, council).find(
        (group) => group.area === "chapter",
      );
      for (const match of chapter?.matches ?? []) {
        expect(its).toContain(match.entry.id);
      }
    }
    expect(
      searchSettingsPages("a", council).flatMap((group) =>
        group.matches.map((match) => match.entry.id),
      ),
    ).toContain("accent");
    expect(
      searchSettingsPages("logs", council).flatMap((group) =>
        group.pages.map((page) => page.id),
      ),
    ).toContain("logs");
    // A delegate with no settings grants has no Chapter page at all.
    expect(
      chapterSettingsPages(
        settingsPagesFor({ ...council, permissions: ["members:view"] }),
      ),
    ).toEqual([]);
  });
});

describe("addresses of a page's own views (3F4–3F6)", () => {
  it.each(SETTINGS_PAGE_VIEWS)("reads ?view=%s", (view) => {
    expect(settingsPageView(view)).toBe(view);
  });

  it("drops a view that isn't one, and reads ?item= as given", () => {
    expect(settingsPageView("nope")).toBeUndefined();
    expect(settingsPageView(["mark"])).toBeUndefined();
    expect(settingsPageItem("tier-1", "tier")).toBe("tier-1");
    expect(settingsPageItem(" ", "tier")).toBeUndefined();
    expect(settingsPageItem(["a", "b"], "tier")).toBeUndefined();
  });

  it.each(["study-zones", "goal-study"])(
    "opens Study hours from a kept ?view=%s, without what that view named",
    (gone) => {
      expect(
        settingsAddress(
          "/settings/chapter/points",
          `tab=study&view=${gone}&item=zone-1`,
        ),
      ).toMatchObject({ view: "study-hours", item: undefined });
    },
  );

  it.each(
    SETTINGS_INDEX.filter((entry) => entry.home.view).map(
      (entry) => [entry.id, entry] as const,
    ),
  )("%s lands on its view in the new window", (_id, entry) => {
    expect(settingNewWebPath(entry)).toMatch(
      new RegExp(`[?&]view=${entry.home.view}$`),
    );
    expect(settingsPageView(entry.home.view)).toBe(entry.home.view);
  });
});

describe("a setting on a feature page's tab (3F7–3F9)", () => {
  it.each(
    SETTINGS_INDEX.filter(
      (entry) => entry.home.tab && isSettingsPageBuilt(entry.home.page),
    ).map((entry) => [entry.id, entry] as const),
  )("%s opens on its tab", (_id, entry) => {
    expect(settingNewWebPath(entry)).toMatch(
      new RegExp(`\\?tab=${entry.home.tab}(&view=[a-z-]+)?$`),
    );
  });

  it("opens a later tab's rules and goal on that tab", () => {
    expect(settingNewWebPath(settingEntryById("service-rules")!)).toBe(
      "/settings/chapter/points?tab=hours",
    );
    expect(settingNewWebPath(settingEntryById("service-goals")!)).toBe(
      "/settings/chapter/points?tab=hours&view=goal-service",
    );
  });

  it("opens who owes study hours for whoever manages them, and nobody else (#8758)", () => {
    const entry = settingEntryById("study-hours")!;
    expect(settingNewWebPath(entry)).toBe(
      "/settings/chapter/points?tab=hours&view=study-hours",
    );
    const listed = (permission: string) =>
      settingsOnPage("points-and-hours", as([permission])).map(({ id }) => id);
    expect(listed("geofences:manage")).toContain("study-hours");
    // What the page's other settings ask for doesn't open it.
    expect(listed("chapter-config:manage")).not.toContain("study-hours");
  });
});

describe("settings only the new Settings has (#6531)", () => {
  const all = { permissions: ["*"], aiAvailable: true, isModuleEnabled: on };
  const found = (ctx: Parameters<typeof searchSettings>[1]) =>
    searchSettings("points term", ctx).map((match) => match.entry.id);

  it("lists the Points term in the new Settings only", () => {
    expect(found({ ...all, newSettings: true })).toContain("vocab-points");
    expect(found(all)).not.toContain("vocab-points");
    expect(
      settingsOnPage("chapter-profile", { ...all, newSettings: true }).map(
        (entry) => entry.id,
      ),
    ).toContain("vocab-points");
  });
});

// #7573: Paul couldn't tell "Chat" under User from "Chat" under Chapter, nor
// the two Frapp Intelligence rows, and the Chapter group's clusters were
// split by bare rules.
describe("a chat only chapter's pages (#8877)", () => {
  it("opens on Read only wherever the settings are outside chat", () => {
    expect(
      SETTINGS_PAGES.filter((page) => settingsPageLocks(page.id)).map(
        (page) => page.id,
      ),
    ).toEqual([
      "chapter-profile",
      "semester",
      "calendar",
      "points-and-hours",
      "meetings",
      "resources",
      "recruitment",
    ]);
    expect(settingsPageLocks("members", "fields")).toBe(true);
    expect(settingsPageLocks("members", "classes")).toBe(true);
  });
});

describe("the list's names", () => {
  it("gives no two pages the same title", () => {
    const titles = SETTINGS_PAGES.map((page) => page.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("names every Chapter cluster", () => {
    for (const page of chapterSettingsPages(SETTINGS_PAGES)) {
      expect(SETTINGS_CLUSTER_NAMES[page.cluster], page.id).toBeTruthy();
    }
  });
});

// #7605: the window moves between its pages with the History API, so it
// reads where it is from the address, not from the server page's props.
describe("settingsAddress", () => {
  it("reads the group and the page as the five routes do", () => {
    expect(settingsAddress("/settings")).toEqual({ area: "personal" });
    expect(settingsAddress("/settings/chat")).toMatchObject({
      area: "personal",
      slug: "chat",
    });
    expect(settingsAddress("/settings/appearance")).toMatchObject({
      area: "personal",
      slug: "appearance",
    });
    expect(settingsAddress("/settings/chapter")).toEqual({ area: "chapter" });
    expect(settingsAddress("/settings/chapter/roles")).toMatchObject({
      area: "chapter",
      slug: "roles",
    });
  });

  it("reads no other address", () => {
    expect(settingsAddress("/x/settings/chapter/roles")).toBeUndefined();
  });

  it("keeps a known view, and an item only on a Chapter page", () => {
    const chapter = settingsAddress(
      "/settings/chapter/profile",
      "view=accent&item=r1",
    );
    expect(chapter?.view).toBe("accent");
    expect(chapter?.item).toBe("r1");
    expect(
      settingsAddress("/settings/chat", new URLSearchParams("item=r1"))?.item,
    ).toBeUndefined();
    expect(
      settingsAddress("/settings/chat", "view=not-a-view")?.view,
    ).toBeUndefined();
  });

  it("leaves every other address alone", () => {
    for (const path of [
      "/chat",
      "/settingsx",
      "/settings/chat/more",
      "/settings/chapter/roles/more",
      "/events/settings",
    ]) {
      expect(settingsAddress(path), path).toBeUndefined();
      expect(isSettingsPath(path), path).toBe(false);
    }
    expect(isSettingsPath("/settings/chapter/members")).toBe(true);
  });

  it("round-trips every page's own address", () => {
    for (const page of SETTINGS_PAGES) {
      expect(settingsAddress(settingsPagePath(page)), page.id).toMatchObject({
        area: page.area,
        slug: page.slug,
      });
    }
  });
});
