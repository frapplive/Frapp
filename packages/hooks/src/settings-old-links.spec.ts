import { describe, expect, it, vi } from "vitest";

// As at the end of 3F (#6456): every page built but the three of User that
// 3F3 (#7445) builds, so the map is read against the built list, not a
// written-out one.
vi.mock("./settings-pages", async (importOriginal) => {
  const real = await importOriginal<typeof import("./settings-pages")>();
  const pending = ["linked-apps", "intelligence", "account"];
  return {
    ...real,
    BUILT_SETTINGS_PAGES: real.SETTINGS_PAGES.map((page) => page.id).filter(
      (id) => !pending.includes(id),
    ),
  };
});

import {
  CHAT_REPORTS_HOME,
  OLD_PHONE_SETTINGS_ROUTES,
  oldPhoneSettingsLink,
  oldSettingsWebLink,
  oldSettingsWebPath,
  oldSettingsWebRoute,
  type OldSettingsLink,
} from "./settings-old-links";
import { SETTINGS_INDEX, settingWebPath } from "./settings-search";

/** An old web address's query, as the page reads it. */
function web(search: string): string | "today" | null {
  const link = oldSettingsWebLink(
    Object.fromEntries(new URLSearchParams(search)),
  );
  if (!link) return null;
  return link.to === "today" ? "today" : oldSettingsWebPath(link);
}

function phone(
  route: (typeof OLD_PHONE_SETTINGS_ROUTES)[number],
  query: Record<string, string> = {},
): OldSettingsLink {
  return oldPhoneSettingsLink(route, query);
}

describe("old Chapter settings links on web (/settings?tab=)", () => {
  it.each([
    // Today's rail, tab by tab.
    ["tab=org", "/settings/chapter/profile"],
    ["tab=org&page=mark", "/settings/chapter/profile?view=mark"],
    ["tab=org&page=vocabulary", "/settings/chapter/profile?view=vocabulary"],
    ["tab=semester", "/settings/chapter/semester"],
    ["tab=billing", "/settings/chapter/billing"],
    // Dues has no page since its front end was taken out (#7928).
    ["tab=dues", "/settings/chapter"],
    ["tab=billing&page=invoices", "/settings/chapter/billing"],
    [
      "tab=billing&page=invoices&checkout=success",
      "/settings/chapter/billing?checkout=success",
    ],
    ["tab=roles", "/settings/chapter/roles"],
    ["tab=classes", "/settings/chapter/members?view=classes"],
    ["tab=fields", "/settings/chapter/members?view=fields"],
    ["tab=logs", "/settings/chapter/logs"],
    ["tab=privacy", "/settings/chapter/reports"],
    ["tab=ai", "/settings/chapter/intelligence"],
    // Module pages, on their feature page's tab.
    ["tab=chat", "/settings/chapter/chat?tab=chat"],
    ["tab=announcements", "/settings/chapter/chat?tab=announcements"],
    ["tab=polls", "/settings/chapter/chat?tab=polls"],
    ["tab=events", "/settings/chapter/calendar?tab=events"],
    ["tab=tasks", "/settings/chapter/calendar?tab=tasks"],
    ["tab=points", "/settings/chapter/points?tab=points"],
    ["tab=hours", "/settings/chapter/points?tab=service"],
    ["tab=geofences", "/settings/chapter/points?tab=study"],
    ["tab=meetings", "/settings/chapter/meetings"],
    ["tab=documents", "/settings/chapter/resources?tab=documents"],
    ["tab=backwork", "/settings/chapter/resources?tab=backwork"],
    ["tab=rush", "/settings/chapter/recruitment"],
    ["tab=reports", "/settings/chapter/reports"],
    // A page a row opens (`&page=`), and a tool.
    [
      "tab=chat&page=chat-admin",
      "/settings/chapter/chat?tab=chat&view=channels",
    ],
    ["tab=chat&page=reports", "/settings/chapter/chat?tab=chat&view=reports"],
    ["tab=chat&page=background", "/settings/chapter/profile?view=background"],
    ["tab=reports&page=reports", "/settings/chapter/reports"],
    [
      "tab=points&page=points-ledger",
      "/settings/chapter/points?tab=points&view=ledger",
    ],
    [
      "tab=hours&page=service-history",
      "/settings/chapter/points?tab=service&view=service-history",
    ],
    [
      "tab=geofences&page=study-zones",
      "/settings/chapter/points?tab=study&view=study-zones",
    ],
    [
      "tab=hours&page=goal-study",
      "/settings/chapter/points?tab=study&view=goal-study",
    ],
    ["tab=meetings&page=sections", "/settings/chapter/meetings?view=sections"],
    ["tab=rush&page=stages", "/settings/chapter/recruitment?view=stages"],
    // A page today's row opens that the new page doesn't: its page.
    ["tab=points&page=can-points", "/settings/chapter/points?tab=points"],
    // Roles' and Members' items.
    ["tab=roles&tier=t1", "/settings/chapter/roles?view=tier&item=t1"],
    ["tab=roles&role=r1", "/settings/chapter/roles?view=role&item=r1"],
    ["tab=roles&groups=1", "/settings/chapter/roles?view=groups"],
    ["tab=classes&class=c1", "/settings/chapter/members?view=classes&item=c1"],
    ["tab=fields&field=f1", "/settings/chapter/members?view=fields&item=f1"],
    // A search's own link, and an old module jump.
    ["tab=org&setting=accent", "/settings/chapter/profile?view=accent"],
    ["module=points", "/settings/chapter/points?tab=points"],
    // A tab no page holds lands on Chapter.
    ["tab=gone", "/settings/chapter"],
    ["tab=gone&from=app", "/settings/chapter"],
  ])("/settings?%s opens %s", (search, path) => {
    expect(web(search)).toBe(path);
  });

  // Discord import (3H step 5, #7697) opens Chat's view, carrying its page
  // and Discord's return for the view to read.
  it.each([
    [
      "tab=chat&tool=discord-import",
      "/settings/chapter/chat?tab=chat&view=discord-import",
    ],
    [
      "tab=chat&tool=discord-import&page=issues",
      "/settings/chapter/chat?tab=chat&view=discord-import&page=issues",
    ],
    [
      "tab=chat&tool=discord-import&discord=pending&handshake=h1&wizard=bot",
      "/settings/chapter/chat?tab=chat&view=discord-import&discord=pending&handshake=h1&wizard=bot",
    ],
  ])("/settings?%s opens %s", (search, path) => {
    expect(web(search)).toBe(path);
  });

  // Stripe's return (#7713) opens Plan and billing, carrying `checkout`
  // for its wait on the webhook.
  it.each([
    [
      "tab=billing&checkout=success",
      "/settings/chapter/billing?checkout=success",
    ],
    [
      "tab=billing&checkout=cancelled",
      "/settings/chapter/billing?checkout=cancelled",
    ],
    [
      "tab=billing&checkout=returned",
      "/settings/chapter/billing?checkout=returned",
    ],
  ])("/settings?%s opens %s", (search, path) => {
    expect(web(search)).toBe(path);
  });

  // #7713: New's mark is retired, so the rest of the query decides.
  it("opens the page the rest of the query names when it carries New's mark", () => {
    expect(web("tab=roles&new=1")).toBe(web("tab=roles"));
    expect(web("tab=roles&new=1")).not.toBe("today");
  });

  it.each([
    // Only today's page opens one channel's settings, and the ledger on one
    // member (which the switch sends to the Directory first, #7713).
    "tab=chat&page=chat-admin&channel=c1",
    // A tool address carrying anything the view doesn't read.
    "tab=chat&tool=discord-import&channel=c1",
    // A zone on a page other than Study zones.
    "tab=chat&page=chat-admin&zone=z1",
    "tab=points&page=points-ledger&member=m1",
    // Stripe's return names Plan and billing's wait, and no other page's.
    "tab=roles&checkout=success",
  ])("keeps /settings?%s on today's page", (search) => {
    expect(web(search)).toBe("today");
    expect(
      oldSettingsWebRoute(Object.fromEntries(new URLSearchParams(search))),
    ).toBe("/settings");
  });

  // A study zone's map editor opens the new one (#7713), as today's search
  // link (`setting=study-zones`) and `/geofences?zone=` (sent on to
  // `/settings` with every parameter but `tab`) name it.
  it.each([
    [
      "tab=geofences&page=study-zones&zone=z1",
      "/settings/chapter/points?tab=study&view=study-zones&item=z1",
    ],
    [
      "tab=geofences&page=study-zones&zone=new",
      "/settings/chapter/points?tab=study&view=study-zones&item=new",
    ],
    [
      "tab=geofences&page=study-zones&setting=study-zones&zone=z1",
      "/settings/chapter/points?tab=study&view=study-zones&item=z1",
    ],
    [
      "tab=geofences&page=study-zones&zone=z1&from=app",
      "/settings/chapter/points?tab=study&view=study-zones&item=z1",
    ],
  ])("/settings?%s opens %s", (search, path) => {
    expect(web(search)).toBe(path);
  });

  it("leaves the window's own address alone", () => {
    expect(web("")).toBeNull();
    expect(web("from=app")).toBeNull();
  });

  it("opens a new report's link on the report queue", () => {
    expect(oldSettingsWebPath({ to: "page", home: CHAT_REPORTS_HOME })).toBe(
      "/settings/chapter/chat?tab=chat&view=reports",
    );
  });
});

describe("old personal settings links on web (/preferences?section=)", () => {
  it.each([
    ["section=notifications", "/settings/notifications"],
    ["section=chat", "/settings/chat"],
    ["section=blocked", "/settings/chat?view=blocked"],
    ["section=alerts", "/settings/notifications"],
    // Today's alias: Appearance folded into Chat (#6032).
    ["section=appearance", "/settings/chat"],
    ["section=gone", "/settings"],
    ["section=chat&setting=read-receipts", "/settings/chat"],
    // My invoices went with dues's front end (#7928).
    ["section=invoices", "/settings"],
  ])("/preferences?%s opens %s", (search, path) => {
    expect(web(search)).toBe(path);
  });

  it.each([
    // Pages not built yet (3F3, #7445) keep today's.
    "section=apps",
    "section=calendar",
    "section=discord",
    "section=ai",
    "section=account",
    // A sign-in's return only today's page spends.
    "section=chat&linked=google",
  ])("keeps /preferences?%s on today's page", (search) => {
    expect(web(search)).toBe("today");
    expect(
      oldSettingsWebRoute(Object.fromEntries(new URLSearchParams(search))),
    ).toBe("/preferences");
  });
});

describe("every setting's old address opens its own page", () => {
  it.each(
    SETTINGS_INDEX.filter((entry) => entry.web).map(
      (entry) => [entry.id, entry] as const,
    ),
  )("%s", (_id, entry) => {
    const old = new URL(settingWebPath(entry)!, "https://frapp.test");
    const link = oldSettingsWebLink(Object.fromEntries(old.searchParams));
    // Not built yet (3F3, #7445).
    if (["linked-apps", "intelligence", "account"].includes(entry.home.page)) {
      expect(link).toEqual({ to: "today" });
      return;
    }
    expect(link).toMatchObject({ to: "page", home: entry.home });
  });
});

describe("old settings routes on the phone", () => {
  it.each<[string, Record<string, string>, OldSettingsLink]>([
    ["/preferences", {}, { to: "group", area: "personal" }],
    [
      "/preferences",
      { page: "notifications" },
      { to: "page", home: { page: "notifications" } },
    ],
    ["/preferences", { page: "chat" }, { to: "page", home: { page: "chat" } }],
    ["/preferences", { page: "apps" }, { to: "today" }],
    ["/preferences", { page: "account" }, { to: "today" }],
    ["/chapter-settings", {}, { to: "group", area: "chapter" }],
    [
      "/chapter-settings",
      { setting: "accent" },
      { to: "page", home: { page: "chapter-profile", view: "accent" } },
    ],
    [
      "/chapter-mark",
      {},
      { to: "page", home: { page: "chapter-profile", view: "mark" } },
    ],
    [
      "/chapter-identity",
      {},
      { to: "page", home: { page: "chapter-profile", view: "identity" } },
    ],
    [
      "/chapter-type",
      {},
      { to: "page", home: { page: "chapter-profile", view: "type" } },
    ],
    [
      "/chapter-vocabulary",
      {},
      { to: "page", home: { page: "chapter-profile", view: "vocabulary" } },
    ],
    ["/chapter-roles", {}, { to: "page", home: { page: "roles" } }],
    ["/chapter-logs", {}, { to: "page", home: { page: "logs" } }],
    ["/chapter-privacy", {}, { to: "page", home: { page: "reports" } }],
    ["/chapter-ai", {}, { to: "page", home: { page: "chapter-intelligence" } }],
    [
      "/module-settings",
      { module: "points" },
      { to: "page", home: { page: "points-and-hours", tab: "points" } },
    ],
    [
      "/module-settings",
      { module: "hours", page: "goal-service" },
      {
        to: "page",
        home: {
          page: "points-and-hours",
          tab: "service",
          view: "goal-service",
        },
      },
    ],
    [
      "/module-settings",
      { module: "rush", page: "stages" },
      { to: "page", home: { page: "recruitment", view: "stages" } },
    ],
    [
      "/module-settings",
      { module: "meetings", page: "sections" },
      { to: "page", home: { page: "meetings", view: "sections" } },
    ],
    [
      "/module-settings",
      { module: "chat" },
      { to: "page", home: { page: "chapter-chat", tab: "chat" } },
    ],
    ["/module-settings", { module: "gone" }, { to: "group", area: "chapter" }],
    ["/channel-settings", { channelId: "c1" }, { to: "today" }],
    [
      "/chapter-roles",
      { from: "link" },
      { to: "page", home: { page: "roles" } },
    ],
    ["/preferences", { page: "chat", code: "x" }, { to: "today" }],
  ])("%s %j opens %j", (route, query, link) => {
    expect(
      phone(route as (typeof OLD_PHONE_SETTINGS_ROUTES)[number], query),
    ).toEqual(link);
  });
});
