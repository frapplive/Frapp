import { describe, expect, it, vi } from "vitest";

// The hand-off itself (`useLinkHandoff`) is Calendar's and has its own
// spec; this holds where each old settings route goes.
vi.mock("./link-handoff", () => ({ useLinkHandoff: () => false }));

import { BUILT_SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import {
  PLACE_PATHS,
  SHELL_PATHS,
  channelDetailsPath,
  settingsPageRoute,
} from "@/frapp/shell/places";
import { resolveNotificationTarget } from "@/lib/notifications/targets";
import {
  HANDED_OFF_PATHNAMES,
  markLinkArrival,
  markTargetArrival,
} from "./link-arrival";
import { notificationsHandoff, settingsHandoff } from "./settings-handoff";

/** A page's route once built, else today's screen (`null`). */
const built = (id: string, route: string) =>
  (BUILT_SETTINGS_PAGES as readonly string[]).includes(id) ? route : null;

/** Old settings routes on the phone (3F10, #7452). */
describe("today's settings routes in the new Settings", () => {
  it.each<
    [
      Parameters<typeof settingsHandoff>[0],
      Record<string, string>,
      () => string | null,
    ]
  >([
    ["/preferences", {}, () => SHELL_PATHS.settings],
    [
      "/preferences",
      { page: "notifications" },
      () => settingsPageRoute({ id: "notifications" }),
    ],
    ["/preferences", { page: "chat" }, () => settingsPageRoute({ id: "chat" })],
    [
      "/preferences",
      { page: "apps" },
      () => settingsPageRoute({ id: "linked-apps" }),
    ],
    // A sign-in's return carries what only today's screen reads.
    ["/preferences", { page: "apps", discord: "pending" }, () => null],
    ["/chapter-settings", {}, () => PLACE_PATHS.chapterSettings],
    [
      "/chapter-mark",
      {},
      () => settingsPageRoute({ id: "chapter-profile" }, { view: "mark" }),
    ],
    [
      "/chapter-type",
      {},
      () => settingsPageRoute({ id: "chapter-profile" }, { view: "type" }),
    ],
    [
      "/chapter-roles",
      { from: "link" },
      () => settingsPageRoute({ id: "roles" }),
    ],
    [
      "/chapter-logs",
      {},
      () => built("logs", settingsPageRoute({ id: "logs" })),
    ],
    [
      "/chapter-privacy",
      {},
      () => built("reports", settingsPageRoute({ id: "reports" })),
    ],
    [
      "/module-settings",
      { module: "chat" },
      () => settingsPageRoute({ id: "chapter-chat" }, { tab: "chat" }),
    ],
    [
      "/module-settings",
      { module: "meetings", page: "sections" },
      () => settingsPageRoute({ id: "meetings" }, { view: "sections" }),
    ],
    // One channel's settings opens its details (#6450), and today's
    // one-shot Description focus is dropped.
    ["/channel-settings", { channelId: "c1" }, () => channelDetailsPath("c1")],
    [
      "/channel-settings",
      { channelId: "c1", focus: "description", from: "link" },
      () => channelDetailsPath("c1"),
    ],
    ["/channel-settings", {}, () => null],
  ])("%s %j hands off to %s", (route, params, path) => {
    const expected = path();
    expect(settingsHandoff(route, params)).toEqual(
      expected ? { path: expected, subject: null } : null,
    );
  });

  it("marks an arrival at each old settings route", () => {
    expect(markLinkArrival("frapp://chapter-roles")).toBe(
      "frapp://chapter-roles?from=link",
    );
    expect(markLinkArrival("/preferences?page=chat")).toBe(
      "/preferences?page=chat&from=link",
    );
    expect(markLinkArrival("/channel-settings?channelId=c1")).toBe(
      "/channel-settings?channelId=c1&from=link",
    );
    expect(HANDED_OFF_PATHNAMES).toContain("/module-settings");
  });
});

describe("a new report's push (chat_reports)", () => {
  it("opens the report queue with the new Frapp on, and today's list without", () => {
    const target = markTargetArrival(
      resolveNotificationTarget({ target: { screen: "chat_reports" } }),
    );
    expect(target.pathname).toBe("/notifications");
    expect(target.params?.from).toBe("link");
    expect(notificationsHandoff(target.params ?? {})).toEqual({
      path: settingsPageRoute(
        { id: "chapter-chat" },
        { tab: "chat", view: "reports" },
      ),
      subject: null,
    });
  });

  it("keeps any other push on today's list", () => {
    const target = markTargetArrival(
      resolveNotificationTarget({ target: { screen: "nope" } }),
    );
    expect(notificationsHandoff(target.params ?? {})).toBeNull();
  });

  it("leaves a push it can't place unmarked, so tapping it moves no one", () => {
    // The push runtime navigates to the bare fallback only when it carries
    // params (`use-push-runtime.ts`), so a mark here would stack the list.
    const target = markTargetArrival(
      resolveNotificationTarget({ target: { screen: "nope" } }),
    );
    expect(target).toEqual({ pathname: "/notifications" });
  });
});
