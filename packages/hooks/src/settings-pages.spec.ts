import { describe, expect, it } from "vitest";
import {
  SETTINGS_PAGES,
  chapterSettingsPages,
  searchSettingsPages,
  settingHomeHint,
  settingsOnPage,
  settingsPageBySlug,
  settingsPagePath,
  settingsPagesFor,
  type SettingsPagesContext,
} from "./settings-pages";
import { settingEntryById } from "./settings-search";

const on = () => true;
const as = (permissions: string[]): SettingsPagesContext => ({
  permissions,
  aiAvailable: true,
  isModuleEnabled: on,
});
const ids = (ctx: SettingsPagesContext) =>
  settingsPagesFor(ctx).map((page) => page.id);
const USER = [
  "notifications",
  "chat",
  "linked-apps",
  "intelligence",
  "account",
];

describe("the new Settings' pages", () => {
  it("are nineteen: five under User and fourteen under Chapter", () => {
    expect(SETTINGS_PAGES).toHaveLength(19);
    expect(
      SETTINGS_PAGES.filter((page) => page.area === "personal"),
    ).toHaveLength(5);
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

  it("gives a member only the five under User (R12Member)", () => {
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

  it("hides an area whose module is off", () => {
    expect(
      ids({
        permissions: ["members:view", "geofences:manage"],
        aiAvailable: true,
        isModuleEnabled: (key) => key !== "geofences",
      }),
    ).toEqual(USER);
  });

  it("gives an exec all nineteen (R12You)", () => {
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
    expect(chat.map((entry) => entry.id)).toEqual([
      "channels",
      "discord-import",
    ]);
  });

  it("names where a setting lives by its page and tab", () => {
    expect(settingHomeHint(settingEntryById("service-rules")!)).toBe(
      "Points and hours · Service hours",
    );
    expect(settingHomeHint(settingEntryById("quiet-hours")!)).toBe(
      "Notifications",
    );
  });

  it("splits search into User and Chapter (R12Search)", () => {
    const found = searchSettingsPages("points", as(["*"]));
    expect(found.personal.map((match) => match.entry.id)).toContain(
      "chapter-alerts",
    );
    expect(found.chapter[0]?.entry.id).toBe("module-points");
    expect(found.chapter[0]?.hint).toBe("Points and hours · Points");
    expect(searchSettingsPages("points", as(["members:view"])).chapter).toEqual(
      [],
    );
  });
});
