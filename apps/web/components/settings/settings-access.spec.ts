import { describe, expect, it } from "vitest";
import { MODULE_TOOLS_ON_WEB } from "@repo/validation";
import {
  SETTINGS_TOOLS,
  hasSettingsDestination,
  isSettingsTabVisible,
  visibleSettingsTools,
} from "./settings-access";

/**
 * Who Settings is for (#2946). The chapter menu's link, the rail and the empty
 * state all answer from this module, so these pin its answers per seeded role
 * (`apps/api/src/domain/constants/permissions.ts`).
 */

const TREASURER = [
  "billing:view",
  "billing:manage",
  "points:adjust",
  "points:view_all",
  "polls:view_all",
  "members:view",
  "reports:export",
  "events:create",
  "events:update",
];
const MEMBER = [
  "members:view",
  "backwork:upload",
  "service:log",
  "polls:create",
];

describe("isSettingsTabVisible", () => {
  it("shows Logs only with both grants the audit-log route takes", () => {
    expect(
      isSettingsTabVisible("logs", ["chapter-config:view", "members:view"]),
    ).toBe(true);
    expect(isSettingsTabVisible("logs", ["chapter-config:view"])).toBe(false);
    expect(isSettingsTabVisible("logs", ["members:view"])).toBe(false);
    expect(isSettingsTabVisible("logs", ["*"])).toBe(true);
  });

  // Groups are gone (#6290), so `groups:manage` no longer opens Roles.
  it("keeps Roles from a groups:manage holder with nothing else", () => {
    expect(isSettingsTabVisible("roles", ["groups:manage"])).toBe(false);
    expect(isSettingsTabVisible("roles", ["roles:manage"])).toBe(true);
    expect(isSettingsTabVisible("roles", ["*"])).toBe(true);
  });

  it("shows every tab to the President's wildcard", () => {
    for (const tab of ["org", "theme", "roles", "billing"]) {
      expect(isSettingsTabVisible(tab, ["*"])).toBe(true);
    }
  });

  it("gives a roles:manage holder the Roles tab without chapter config", () => {
    expect(isSettingsTabVisible("roles", ["roles:manage"])).toBe(true);
    expect(isSettingsTabVisible("org", ["roles:manage"])).toBe(false);
  });

  it("gives the pledge class tab to a members:order holder and not to a config viewer", () => {
    expect(isSettingsTabVisible("classes", ["members:order"])).toBe(true);
    // #6529: the class writes moved off roles:manage.
    expect(isSettingsTabVisible("classes", ["roles:manage"])).toBe(false);
    expect(isSettingsTabVisible("classes", ["*"])).toBe(true);
    expect(isSettingsTabVisible("classes", ["chapter-config:view"])).toBe(
      false,
    );
  });

  it("gives a treasurer no config tabs, since each would fail to load", () => {
    expect(isSettingsTabVisible("org", TREASURER)).toBe(false);
    expect(isSettingsTabVisible("roles", TREASURER)).toBe(false);
  });

  it("keeps every tab for a chapter-config:view holder, as before #2946", () => {
    expect(isSettingsTabVisible("modules", ["chapter-config:view"])).toBe(true);
    expect(isSettingsTabVisible("roles", ["chapter-config:view"])).toBe(true);
  });

  it("gives Plan and billing to billing:view holders, the sidebar row's gate (#3827)", () => {
    expect(isSettingsTabVisible("billing", TREASURER)).toBe(true);
    expect(isSettingsTabVisible("billing", ["billing:view"])).toBe(true);
    // Chapter config is not a way in: the section reads billing, not config.
    expect(isSettingsTabVisible("billing", ["chapter-config:view"])).toBe(
      false,
    );
    expect(isSettingsTabVisible("billing", MEMBER)).toBe(false);
  });

  it("gives chapter-config:manage alone nothing, since the config read needs view", () => {
    // ChapterConfigController guards the whole class on chapter-config:view,
    // so without it even the PATCH is refused.
    expect(isSettingsTabVisible("org", ["chapter-config:manage"])).toBe(false);
    expect(isSettingsTabVisible("modules", ["chapter-config:manage"])).toBe(
      false,
    );
  });

  it("gives a rollover holder the Semester tab and no other", () => {
    // The rollover card is the only web surface for a rollover, and the
    // rollover takes members:view as well (#5634).
    const rollover = ["members:view", "semester:rollover"];
    expect(isSettingsTabVisible("semester", rollover)).toBe(true);
    expect(isSettingsTabVisible("org", rollover)).toBe(false);
  });

  it("gives semester:rollover alone no Semester tab: its card would 403 (#5634)", () => {
    expect(isSettingsTabVisible("semester", ["semester:rollover"])).toBe(false);
    expect(isSettingsTabVisible("semester", ["members:view"])).toBe(false);
  });

  it("shows no tab while permissions are unresolved, like the nav (#3854)", () => {
    expect(isSettingsTabVisible("org", undefined)).toBe(false);
    expect(isSettingsTabVisible("org", null)).toBe(false);
  });
});

describe("visibleSettingsTools", () => {
  const ids = (tools: { id: string }[]) => tools.map((tool) => tool.id);

  it("gives a treasurer the points ledger and Reports, and nothing else", () => {
    expect(ids(visibleSettingsTools(TREASURER))).toEqual([
      "points-ledger",
      "reports",
    ]);
  });

  it("gives an ordinary member nothing", () => {
    expect(visibleSettingsTools(MEMBER)).toEqual([]);
  });

  it("gives the wildcard every tool, in rail order", () => {
    expect(ids(visibleSettingsTools(["*"]))).toEqual([
      "chat-admin",
      "discord-import",
      "points-ledger",
      "service-history",
      "study-zones",
      "reports",
    ]);
  });

  it("hides a tool whose module the chapter switched off", () => {
    expect(
      ids(visibleSettingsTools(["*"], (key) => key !== "reports")),
    ).not.toContain("reports");
  });

  it("does not module-gate before the chapter read resolves", () => {
    expect(ids(visibleSettingsTools(["*"], undefined))).toContain("reports");
    // Unresolved permissions show no tool at all (#3854).
    expect(visibleSettingsTools(undefined, () => true)).toEqual([]);
    expect(visibleSettingsTools(null, () => true)).toEqual([]);
  });
});

describe("hasSettingsDestination", () => {
  it("is true for any viewer with a tab", () => {
    expect(hasSettingsDestination(["chapter-config:view"], () => false)).toBe(
      true,
    );
    expect(hasSettingsDestination(["roles:manage"])).toBe(true);
    expect(hasSettingsDestination(["members:view", "semester:rollover"])).toBe(
      true,
    );
  });

  it("is false for half of an all-of way in (#5634)", () => {
    expect(hasSettingsDestination(["semester:rollover"])).toBe(false);
    expect(hasSettingsDestination(["members:view"])).toBe(false);
  });

  it("follows a tools-only viewer's tool modules", () => {
    const reportsOnly = ["members:view", "reports:export"];
    expect(hasSettingsDestination(reportsOnly, () => true)).toBe(true);
    // Reports off: this viewer's Settings would open onto nothing.
    expect(
      hasSettingsDestination(reportsOnly, (key) => key !== "reports"),
    ).toBe(false);
  });

  it("keeps a treasurer's door while billing:view is Plan and billing (#3827)", () => {
    expect(hasSettingsDestination(TREASURER, (key) => key !== "reports")).toBe(
      true,
    );
  });

  it("is false for an ordinary member", () => {
    expect(hasSettingsDestination(MEMBER, () => true)).toBe(false);
  });

  it("is false while permissions are unresolved, like the nav (#3854)", () => {
    expect(hasSettingsDestination(undefined, () => true)).toBe(false);
  });

  it("is true when the offline dashboard can't ask (null)", () => {
    expect(hasSettingsDestination(null, () => true)).toBe(true);
  });
});

describe("the phone's officer-tool line (#6030)", () => {
  it("names the modules and gates web's tools have, so it reaches the same holders", () => {
    const pages = new Set(SETTINGS_TOOLS.map((tool) => tool.page));
    expect(new Set(Object.keys(MODULE_TOOLS_ON_WEB))).toEqual(pages);
    for (const tool of SETTINGS_TOOLS) {
      expect(MODULE_TOOLS_ON_WEB[tool.page]?.permission, tool.id).toBe(
        tool.permission,
      );
    }
  });
});
