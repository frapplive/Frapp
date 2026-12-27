import { describe, expect, it } from "vitest";
import { NOTIFICATION_CATEGORIES } from "@repo/validation";
import {
  blockedMembersValue,
  conversationsChangedSummary,
  conversationsYouChanged,
  notificationCategoryRows,
  notificationGroups,
  quietHoursValue,
  restoredQuietWindow,
} from "./settings-notifications";
import {
  BUILT_SETTINGS_PAGES,
  settingNewWebPath,
  settingsPageView,
} from "./settings-pages";
import { settingEntryById } from "./settings-search";

describe("quietHoursValue", () => {
  it("reads a window as a clock writes it", () => {
    expect(quietHoursValue("23:00", "08:00")).toBe("11:00 PM to 8:00 AM");
    expect(quietHoursValue("22:30:00", "07:15:00")).toBe("10:30 PM to 7:15 AM");
  });

  it("reads Off with no window", () => {
    expect(quietHoursValue(null, "08:00")).toBe("Off");
    expect(quietHoursValue(undefined, undefined)).toBe("Off");
  });
});

describe("notificationCategoryRows", () => {
  it("names every category in the catalog", () => {
    const rows = notificationCategoryRows(["*"]);
    for (const row of rows) expect(row.label).toBeTruthy();
    expect(rows.length).toBeLessThanOrEqual(NOTIFICATION_CATEGORIES.length);
  });

  // A catalog key missing from the row order draws no switch in the new look
  // at all, as "Reactions to your messages" nearly didn't (#7559). Billing is
  // the one row hidden while dues is beta-off.
  it("draws a row for every catalog key an officer can switch", () => {
    const keys = new Set(notificationCategoryRows(["*"]).map((row) => row.key));
    const missing = NOTIFICATION_CATEGORIES.map((category) => category.key)
      .filter((key) => key !== "billing")
      .filter((key) => !keys.has(key));
    expect(missing).toEqual([]);
  });

  it("keeps the board's order and words", () => {
    const labels = notificationCategoryRows(["*"]).map((row) => row.label);
    expect(labels.slice(0, 4)).toEqual([
      "Events",
      "Tasks",
      "Points",
      "Service hours",
    ]);
    expect(notificationCategoryRows(["*"]).at(-1)).toEqual({
      key: "recap",
      label: "Weekly recap",
      note: "Sunday morning",
    });
  });

  it("puts reactions with chat's settings and the rest with the chapter's", () => {
    const rows = notificationCategoryRows(["*"]);
    const { chat, chapter } = notificationGroups(rows);
    expect(chat.map((row) => row.key)).toEqual(["reactions"]);
    expect(chat.length + chapter.length).toBe(rows.length);
  });

  it("leaves out an audience-gated switch for a member", () => {
    const member = notificationCategoryRows([]).map((row) => row.key);
    const exec = notificationCategoryRows(["*"]).map((row) => row.key);
    expect(exec).toContain("members");
    expect(member).not.toContain("members");
  });

  it("narrows to what a tenant has", () => {
    expect(
      notificationCategoryRows(["*"], { only: new Set(["members"]) }).map(
        (row) => row.key,
      ),
    ).toEqual(["members"]);
  });
});

describe("conversationsYouChanged", () => {
  const channels = [
    { id: "a", name: "house", type: "PUBLIC" },
    { id: "b", name: "cabinet", type: "PUBLIC" },
    { id: "c", name: "dm", type: "DM" },
    { id: "d", name: "brotherhood", type: "PUBLIC" },
  ];
  const titleOf = (channel: { name: string }) => channel.name;

  it("lists only the levels set on a conversation, by name", () => {
    const changed = conversationsYouChanged(
      [
        { channel_id: "a", level: "off", set_on_channel: true },
        { channel_id: "b", level: "mentions", set_on_channel: true },
        {
          channel_id: "c",
          level: "all",
          from_chapter_level: true,
          set_on_channel: false,
        },
        // An older server that doesn't say where a level came from.
        { channel_id: "d", level: "off" },
      ],
      channels,
      titleOf,
    );
    expect(changed).toEqual([
      { channelId: "b", title: "cabinet", level: "mentions" },
      { channelId: "a", title: "house", level: "off" },
    ]);
  });

  it("leaves out a conversation the list no longer has", () => {
    expect(
      conversationsYouChanged(
        [{ channel_id: "gone", level: "off", set_on_channel: true }],
        channels,
        titleOf,
      ),
    ).toEqual([]);
  });

  it("is empty until both reads answer", () => {
    expect(conversationsYouChanged(undefined, channels, titleOf)).toEqual([]);
    expect(conversationsYouChanged([], undefined, titleOf)).toEqual([]);
  });
});

describe("conversationsChangedSummary", () => {
  const row = (level: "all" | "mentions" | "off") => ({
    channelId: level,
    title: level,
    level,
  });

  it("counts the quietest first", () => {
    expect(
      conversationsChangedSummary([row("mentions"), row("off"), row("off")]),
    ).toBe("2 muted, 1 only @mentions");
    expect(conversationsChangedSummary([row("all")])).toBe("1 every message");
  });

  it("says None with nothing changed", () => {
    expect(conversationsChangedSummary([])).toBe("None");
  });
});

describe("blockedMembersValue", () => {
  it("counts members", () => {
    expect(blockedMembersValue(0)).toBe("None");
    expect(blockedMembersValue(1)).toBe("1 member");
    expect(blockedMembersValue(3)).toBe("3 members");
  });
});

describe("settingNewWebPath", () => {
  it("opens a built page's setting on its new page", () => {
    expect(BUILT_SETTINGS_PAGES).toContain("notifications");
    expect(settingNewWebPath(settingEntryById("quiet-hours")!)).toBe(
      "/settings/notifications",
    );
    expect(settingNewWebPath(settingEntryById("read-receipts")!)).toBe(
      "/settings/chat",
    );
  });

  it("opens a setting that is a page's list on the list", () => {
    expect(settingNewWebPath(settingEntryById("blocked-members")!)).toBe(
      "/settings/chat?view=blocked",
    );
  });

  it("opens a Chapter page's setting on its new page once built (3F10)", () => {
    expect(settingNewWebPath(settingEntryById("logs")!)).toMatch(
      /^\/settings\/chapter\/logs/,
    );
  });
});

describe("restoredQuietWindow", () => {
  it("brings back the last window and its zone", () => {
    expect(
      restoredQuietWindow({ start: "23:00", end: "07:00", tz: "UTC" }, "X"),
    ).toEqual({ start: "23:00", end: "07:00", tz: "UTC" });
  });

  it("gives a member with none 10 PM to 8 AM in this device's zone", () => {
    expect(restoredQuietWindow(null, "America/Chicago")).toEqual({
      start: "22:00",
      end: "08:00",
      tz: "America/Chicago",
    });
  });
});

describe("settingsPageView", () => {
  it("reads only the lists a page has", () => {
    expect(settingsPageView("blocked")).toBe("blocked");
    expect(settingsPageView("conversations")).toBe("conversations");
    expect(settingsPageView("other")).toBeUndefined();
    expect(settingsPageView(["blocked"])).toBeUndefined();
  });
});
