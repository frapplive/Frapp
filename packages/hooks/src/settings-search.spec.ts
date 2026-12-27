import {
  notificationCategoryRows,
  notificationGroups,
} from "./settings-notifications";
import { describe, expect, it } from "vitest";
import {
  SETTINGS_INDEX,
  isSettingListed,
  searchSettings,
  settingEntryById,
  settingWebPath,
  type SettingsSearchContext,
  settingPhoneTarget,
} from "./settings-search";
import { buildFindResults, settingFound } from "./find-results";
import { PERSONAL_SETTINGS_PAGES } from "@repo/validation";

const PRESIDENT: SettingsSearchContext = {
  permissions: ["*"],
  platform: "web",
  aiAvailable: true,
  isModuleEnabled: () => true,
};
const MEMBER: SettingsSearchContext = {
  permissions: ["members:view"],
  platform: "web",
  aiAvailable: true,
  isModuleEnabled: () => true,
};
const ids = (query: string, ctx: SettingsSearchContext) =>
  searchSettings(query, ctx).map((match) => match.entry.id);

describe("settings search", () => {
  it("has unique ids", () => {
    const all = SETTINGS_INDEX.map((entry) => entry.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it("finds a field inside a page by a synonym", () => {
    expect(ids("donate", PRESIDENT)[0]).toBe("donation-link");
    expect(ids("rush", PRESIDENT)).toContain("module-rush");
    expect(ids("dnd", MEMBER)[0]).toBe("quiet-hours");
    expect(ids("logout", MEMBER)[0]).toBe("sign-out");
  });

  it("puts the setting's own name first", () => {
    expect(ids("roles", PRESIDENT)[0]).toBe("roles");
    expect(ids("accent", PRESIDENT)[0]).toBe("accent");
  });

  it("needs every word to match, and forgives a typo", () => {
    expect(ids("quiet hours", MEMBER)[0]).toBe("quiet-hours");
    expect(ids("quiet zebra", MEMBER)).toEqual([]);
    expect(ids("notifcations", MEMBER)).toContain("chapter-alerts");
  });

  it("lists only what the viewer can change or read", () => {
    expect(ids("roles", MEMBER)).not.toContain("roles");
    expect(ids("donation", MEMBER)).toEqual([]);
    const officer: SettingsSearchContext = {
      ...MEMBER,
      permissions: ["chapter-config:view", "chapter-config:manage"],
    };
    // In the new Settings an officer reads the chapter's AI switches; only
    // the president changes them (#7900, today's AI tab). Today's frozen
    // search still lists only what the viewer can change.
    expect(ids("ai", { ...officer, newSettings: true })).toContain(
      "chapter-ai",
    );
    expect(ids("ai", officer)).not.toContain("chapter-ai");
    expect(
      ids("ai", { ...MEMBER, permissions: ["members:view"] }),
    ).not.toContain("chapter-ai");
    expect(ids("ai", PRESIDENT)).toContain("chapter-ai");
    expect(ids("president", officer)).not.toContain("transfer-presidency");
  });

  it("lists a reader the page, never its actions (#7900)", () => {
    const reader: SettingsSearchContext = {
      ...MEMBER,
      newSettings: true,
      permissions: ["members:view", "chapter-config:view", "billing:view"],
    };
    expect(ids("roles", reader)).toContain("roles");
    expect(ids("new role", reader)).not.toContain("new-role");
    expect(ids("plan", reader)).toContain("plan");
    expect(ids("cancel", reader)).not.toContain("cancel-chapter");
    expect(ids("free months", reader)).toContain("bring-in-chapter");
  });

  it("finds Points and hours' tools by their own keys (#7900)", () => {
    const as = (permissions: string[]): SettingsSearchContext => ({
      ...MEMBER,
      newSettings: true,
      permissions,
    });
    expect(ids("ledger", as(["points:view_all"]))).toContain("points-ledger");
    expect(ids("service history", as(["service:approve"]))).toContain(
      "service-history",
    );
    // Pending hours are reviewed where the history is (#7897).
    expect(ids("approve", as(["service:approve"]))).toContain("service-review");
    expect(ids("approve", as(["members:view"]))).not.toContain(
      "service-review",
    );
    // Adjust points is in the ledger, which takes `points:view_all`.
    expect(ids("adjust", as(["points:adjust"]))).not.toContain("adjust-points");
    expect(ids("adjust", as(["points:view_all", "points:adjust"]))).toContain(
      "adjust-points",
    );
  });

  it("finds each notification switch by the name its row has", () => {
    const member = { ...MEMBER, newSettings: true };
    expect(ids("reactions", member)[0]).toBe("reaction-notifications");
    expect(ids("messages", member)[0]).toBe("chat-notifications");
    expect(ids("chat messages", member)[0]).toBe("chat-notifications");
    const { chapter } = notificationGroups(notificationCategoryRows(["*"]));
    for (const row of chapter) {
      // Dues has no front end, so search never says the word.
      if (row.key === "billing") continue;
      expect(ids(row.label, member), row.label).toContain("chapter-alerts");
    }
  });

  it("finds the five rows of Voting on bids by the card's own name", () => {
    const chair: SettingsSearchContext = {
      ...MEMBER,
      newSettings: true,
      permissions: ["members:view", "rush:view", "rush:manage"],
    };
    for (const query of ["voting", "bids", "voting on bids"]) {
      expect(ids(query, chair), query).toEqual(
        expect.arrayContaining([
          "bid-vote-voters",
          "bid-vote-quorum",
          "bid-vote-pass",
          "bid-vote-abstain",
          "bid-vote-names",
        ]),
      );
    }
    const percent = ids("percent", chair);
    expect(percent).toEqual(
      expect.arrayContaining(["bid-vote-quorum", "bid-vote-pass"]),
    );
    expect(percent).not.toContain("bid-vote-abstain");
  });

  it("finds the settings each page draws, for whoever changes them (#7900)", () => {
    const fresh = (permissions: string[]): SettingsSearchContext => ({
      ...MEMBER,
      newSettings: true,
      permissions,
    });
    const chair = fresh(["members:view", "rush:view", "rush:manage"]);
    for (const [query, id] of [
      ["interest form", "interest-form"],
      ["who votes", "bid-vote-voters"],
      ["quorum", "bid-vote-quorum"],
      ["yes votes", "bid-vote-pass"],
      ["abstain", "bid-vote-abstain"],
      ["who can see who voted", "bid-vote-names"],
      ["anonymous", "bid-vote-names"],
      ["follow up", "follow-up-days"],
      ["new member role", "joining-role"],
      ["recruitment contacts", "signup-contacts"],
      ["card channel", "card-channel"],
    ] as const) {
      expect(ids(query, chair), query).toContain(id);
      // Every member holds members:view and rush:view: none of them.
      expect(
        ids(query, fresh(["members:view", "rush:view"])),
        query,
      ).not.toContain(id);
    }
    expect(
      ids("event types", fresh(["members:view", "events:update"])),
    ).toContain("event-types");
    expect(ids("event types", fresh(["members:view"]))).not.toContain(
      "event-types",
    );
    expect(ids("google drive", fresh(["chapter_docs:manage"]))).toContain(
      "drive-folder",
    );
    expect(ids("google drive", fresh(["members:view"]))).not.toContain(
      "drive-folder",
    );
  });

  it("lists nothing chapter-side while the grants are unknown", () => {
    const loading = { ...PRESIDENT, permissions: undefined };
    expect(
      SETTINGS_INDEX.filter(
        (entry) => entry.area === "chapter" && isSettingListed(entry, loading),
      ),
    ).toEqual([]);
  });

  it("leaves out AI without AI, and a tool while its module is off", () => {
    expect(ids("ai", { ...PRESIDENT, aiAvailable: false })).toEqual([]);
    // Who owes study hours, in the new Settings only (#8758).
    const all = { ...PRESIDENT, newSettings: true };
    const hoursOff = {
      ...all,
      isModuleEnabled: (key: string) => key !== "hours",
    };
    expect(ids("study hours", all)).toContain("study-hours");
    expect(ids("study hours", hoursOff)).not.toContain("study-hours");
    expect(ids("study hours", hoursOff)).toContain("module-hours");
  });

  it("lists only what web opens on web, and everything on the phone", () => {
    // The push switch lives only on the phone.
    expect(ids("push notifications", MEMBER)).not.toContain("push");
    expect(
      ids("push notifications", { ...MEMBER, platform: "phone" }),
    ).toContain("push");
    // A module's goal opens its phone screen since #6030.
    const goal = searchSettings("points goal", {
      ...PRESIDENT,
      platform: "phone",
    }).find((m) => m.entry.id === "points-goal");
    expect(goal?.opensHere).toBe(true);
    const quiet = searchSettings("quiet hours", {
      ...MEMBER,
      platform: "phone",
    });
    expect(quiet[0]?.opensHere).toBe(true);
  });

  it("has no dues or invoice entry: dues has no front end (#7928)", () => {
    for (const id of [
      "module-dues",
      "dues-amounts",
      "chapter-invoices",
      "my-invoices",
    ]) {
      expect(settingEntryById(id)).toBeUndefined();
    }
    expect(ids("dues", PRESIDENT)).toEqual([]);
  });

  it("offers no switch for an always-on module", () => {
    expect(settingEntryById("module-chat")?.web?.anchor).toBeUndefined();
    expect(ids("disable chat", PRESIDENT)).not.toContain("module-chat");
    expect(settingEntryById("module-events")?.web?.anchor).toBe(
      "settings-module-events-switch",
    );
  });

  it("asks for the grants the page and the API both check", () => {
    const manageOnly = { ...MEMBER, permissions: ["billing:manage"] };
    expect(ids("upgrade", manageOnly)).not.toContain("plan");
    const rolloverOnly = { ...MEMBER, permissions: ["semester:rollover"] };
    expect(ids("rollover", rolloverOnly)).not.toContain("new-semester");
    const meetingsOff = {
      ...PRESIDENT,
      isModuleEnabled: (key: string) => key !== "meetings",
    };
    expect(ids("agenda", meetingsOff)).not.toContain("minutes-sections");
    // The template's routes take `members:view` as well (#5634).
    const configOnly = {
      ...MEMBER,
      permissions: ["chapter-config:view", "chapter-config:manage"],
    };
    expect(ids("agenda", configOnly)).not.toContain("minutes-sections");
  });

  it("builds the web address that opens and lights it", () => {
    expect(settingWebPath(settingEntryById("donation-link")!)).toBe(
      "/settings?tab=org&setting=donation-link",
    );
    expect(settingWebPath(settingEntryById("quiet-hours")!)).toBe(
      "/preferences?section=notifications&setting=quiet-hours",
    );
    expect(settingWebPath(settingEntryById("push")!)).toBeNull();
  });

  it("is the Settings group of Find, after Channels", () => {
    const rows = buildFindResults({
      query: "accent",
      filter: "All",
      channels: [{ id: "c1", name: "accent-chat" }],
      payload: {},
      settings: searchSettings("accent", PRESIDENT).map(settingFound),
    });
    expect(rows.map((row) => row.group)).toEqual(["Channels", "Settings"]);
    expect(rows[1]).toMatchObject({
      label: "Accent color",
      hint: "Chapter settings · Chapter",
      target: { type: "setting", settingId: "accent" },
    });
  });
});

describe("the phone's Chapter tab targets (#6027)", () => {
  const officer = ["chapter-config:view", "chapter-config:manage"];

  it("opens the Chapter tab's fields on the phone for a chapter", () => {
    const [match] = searchSettings("founded", {
      permissions: officer,
      platform: "phone",
    });
    expect(match?.entry.id).toBe("founded-year");
    expect(match?.opensHere).toBe(true);
    expect(settingPhoneTarget(match!.entry)).toEqual({
      screen: "/chapter-identity",
      anchor: "founded-year",
      chapterOnly: true,
    });
  });

  // A council's config read is refused (#5933): these open on the web.
  it("sends a council to the web dashboard for them", () => {
    const [match] = searchSettings("founded", {
      permissions: officer,
      platform: "phone",
      chapterFeatures: false,
    });
    expect(match?.opensHere).toBe(false);
    expect(
      settingPhoneTarget(settingEntryById("vocab-pledge")!, {
        chapterFeatures: false,
      }),
    ).toBeUndefined();
    // A setting a council has on the phone keeps its target.
    expect(
      settingPhoneTarget(settingEntryById("accent")!, {
        chapterFeatures: false,
      }),
    ).toBeDefined();
  });
});

// #6029: the People pages' routes refuse a council (ChapterGuard), and a
// match lists only for whoever the Chapter settings row shows to.
describe("the phone's People pages (#6029)", () => {
  it("sends a council to the web dashboard for Member fields", () => {
    for (const id of ["member-fields"]) {
      const entry = settingEntryById(id)!;
      expect(settingPhoneTarget(entry), id).toBeDefined();
      expect(
        settingPhoneTarget(entry, { chapterFeatures: false }),
        id,
      ).toBeUndefined();
    }
  });

  it("lists Pledge class only with members:order and members:view (#6529)", () => {
    const entry = settingEntryById("pledge-class")!;
    const phone = (permissions: string[]): SettingsSearchContext => ({
      permissions,
      platform: "phone",
      newSettings: true,
    });
    expect(isSettingListed(entry, phone(["members:order"]))).toBe(false);
    expect(isSettingListed(entry, phone(["members:view"]))).toBe(false);
    expect(
      isSettingListed(entry, phone(["roles:manage", "members:view"])),
    ).toBe(false);
    expect(
      isSettingListed(entry, phone(["members:order", "members:view"])),
    ).toBe(true);
  });

  // #6529: today's Pledge class pages are deleted, so only the new Settings
  // lists it, and the phone has no old screen to push.
  it("lists Pledge class only in the new Settings, with no phone screen (#6529)", () => {
    const entry = settingEntryById("pledge-class")!;
    const ctx = { permissions: ["*"], platform: "phone" } as const;
    expect(isSettingListed(entry, ctx)).toBe(false);
    expect(isSettingListed(entry, { ...ctx, newSettings: true })).toBe(true);
    expect(settingPhoneTarget(entry)).toBeUndefined();
  });
});

/**
 * Personal Settings' pages (#6032): every entry opens a page both apps have,
 * so a mistyped or retired address can't send a search to the wrong page.
 */
describe("personal settings search addresses", () => {
  const pages = new Set<string>(PERSONAL_SETTINGS_PAGES.map((p) => p.value));
  const personal = SETTINGS_INDEX.filter((entry) => entry.area === "personal");

  it("opens a page web's rail lists", () => {
    for (const entry of personal) {
      if (entry.web) expect(pages, entry.id).toContain(entry.web.page);
    }
  });

  it("opens a page the phone pushes, or its first page", () => {
    for (const entry of personal) {
      const page = entry.phone?.page;
      if (page === undefined) continue;
      expect(pages, entry.id).toContain(page);
      expect(["blocked", "invoices"], entry.id).not.toContain(page);
    }
  });

  it("puts each entry on the same page on both apps", () => {
    for (const entry of personal) {
      if (entry.web && entry.phone?.page) {
        expect(entry.phone.page, entry.id).toBe(entry.web.page);
      }
    }
  });
});
