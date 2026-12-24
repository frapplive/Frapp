import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { BUILT_SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import { OLD_PHONE_SETTINGS_ROUTES } from "@repo/hooks/settings-old-links";
import { resolveNotificationTarget } from "@/lib/notifications/targets";
import {
  AUTH_FLIP_MAP,
  LEGACY_AUTH_ROUTES,
  LEGACY_PHONE_ROUTES,
  PHONE_FLIP_MAP,
  arrivalOf,
  minutesIdOf,
  type OldRoute,
  type ReadMinutes,
} from "./flip-map";
import { SHELL_PATHS } from "./shell/places";

vi.mock("@/lib/onboarding/chapter-wizard/invite-link", () => ({
  webAppOrigin: () => "https://app.frapp.live",
}));

const { systemLinkPath } = await import("@/lib/links/system-link");

/**
 * Every address today's app answered before the flip (#6460) still lands
 * on a screen: each route in the frozen inventory (`LEGACY_PHONE_ROUTES`,
 * `LEGACY_AUTH_ROUTES`), with the parameters it read, every push target
 * `resolveNotificationTarget` can name, and the old links the system opens
 * the app with (an `.ics` file's `frapp://event-details`, a check-in
 * code's `https://…/check-in`). "Lands" is held to the files: the path
 * opened is a screen file under `app/(app)` or `app/(auth)`, and a page of
 * the new Settings is one that is built.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, "../app");

/** Each screen file's route under `dir`: groups add no segment, `index` none. */
function screensUnder(dir: string, prefix = ""): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      const group = name.startsWith("(") && name.endsWith(")");
      return screensUnder(full, group ? prefix : `${prefix}/${name}`);
    }
    if (
      !name.endsWith(".tsx") ||
      name.startsWith("_") ||
      name.startsWith("+") ||
      name.startsWith("[")
    ) {
      return [];
    }
    const base = name.slice(0, -".tsx".length);
    return [base === "index" ? prefix || "/" : `${prefix}/${base}`];
  });
}

const SCREENS = [
  ...screensUnder(path.join(APP, "(app)")),
  ...screensUnder(path.join(APP, "(auth)")),
];

/** Whether `target` opens a screen file (and, in Settings, a built page). */
function landsOnScreen(target: string): boolean {
  const url = new URL(target, "https://frapp.invalid");
  if (!SCREENS.includes(url.pathname)) return false;
  if (url.pathname !== SHELL_PATHS.settingsPage) return true;
  const page = url.searchParams.get("page") ?? "";
  return (BUILT_SETTINGS_PAGES as readonly string[]).includes(page);
}

/** Where an old route opens: the table's arrival, else its own screen. */
function landing(route: OldRoute, minutes?: ReadMinutes) {
  const query = new URLSearchParams(route.params).toString();
  return (
    arrivalOf(route, minutes) ?? {
      path: query ? `${route.pathname}?${query}` : route.pathname,
    }
  );
}

function expectLands(route: OldRoute, minutes?: ReadMinutes) {
  const arrival = landing(route, minutes);
  expect(landsOnScreen(arrival.path), `${arrival.path} is no screen`).toBe(
    true,
  );
  if (arrival.under) expect(landsOnScreen(arrival.under)).toBe(true);
  return arrival;
}

/** The parameters each old route read, as a push or a link names them. */
const SAMPLES: Readonly<Record<string, Record<string, string>[]>> = {
  "/activity": [
    { posting: "p-1" },
    { task: "t-1" },
    { review: "t-1" },
    { extension: "t-1" },
    { new: "1" },
    { item: "i-1" },
  ],
  "/tasks": [{ task: "t-1" }],
  "/calendar-day": [{ day: "2026-12-17" }, { day: "soon" }],
  "/channel-settings": [{ channelId: "c-1", focus: "description" }],
  "/chat-thread": [
    { channelId: "c-1" },
    { channelId: "c-1", focusMessageId: "m-1" },
    { channelId: "c-1", threadRootId: "r-1" },
  ],
  "/chat": [{ channel: "c-1" }, { channel: "c-1", message: "m-1" }],
  "/check-in": [
    { event: "e-1", t: "tok" },
    { eventId: "e-1" },
    { council: "e-1", t: "tok" },
  ],
  "/host-check-in": [{ eventId: "e-1" }],
  "/directory": [{ sort: "points" }, { list: "invited" }],
  "/documents": [{ type: "minutes" }, { type: "files" }],
  "/event-details": [{ id: "e-1" }, { id: "e-1", excuse: "1" }],
  "/events": [{ view: "tasks" }],
  "/join-another": [{ token: "tok" }],
  "/member": [{ userId: "u-1" }, { id: "u-1" }],
  "/minutes-details": [{ id: "m-1" }],
  "/minutes-transcript": [{ id: "m-1" }],
  "/minutes": [{ id: "m-1" }],
  "/module-settings": [{ module: "hours" }, { module: "hours", page: "x" }],
  "/notifications": [
    { screen: "chat_reports" },
    { screen: "council_link" },
    { screen: "council_chapters" },
    { screen: "rush_settings" },
  ],
  "/photo-album": [{ id: "a-1" }, { id: "a-1", add: "1" }],
  "/preferences": [{ page: "account" }, { page: "account", from: "link" }],
  "/role-tier": [{ tierId: "tier-1" }],
  "/role": [{ roleId: "role-1" }],
  "/rush-prospect": [{ candidateId: "cand-1" }],
  "/search": [{ q: "dues" }],
  "/suggested-tasks": [{ meetingId: "m-1" }],
  "/task-details": [{ id: "t-1" }, { posting: "p-1" }],
};

describe("the inventory of today's routes", () => {
  it("lists every route today's app answered, once", () => {
    expect(LEGACY_PHONE_ROUTES).toHaveLength(51);
    expect(LEGACY_AUTH_ROUTES).toHaveLength(7);
    const all = [...LEGACY_PHONE_ROUTES, ...LEGACY_AUTH_ROUTES];
    expect(new Set(all).size).toBe(all.length);
  });

  it("keeps no route the inventory doesn't list", () => {
    for (const route of Object.keys(PHONE_FLIP_MAP)) {
      expect(LEGACY_PHONE_ROUTES).toContain(route);
    }
    for (const route of Object.keys(AUTH_FLIP_MAP)) {
      expect(LEGACY_AUTH_ROUTES).toContain(route);
    }
  });

  it("finds the screen files", () => {
    expect(SCREENS).toEqual(
      expect.arrayContaining(["/chat", "/event", "/sign-in", "/join"]),
    );
    expect(SCREENS.some((route) => route.startsWith("/x"))).toBe(false);
  });

  it.each(LEGACY_PHONE_ROUTES)(
    "%s: a route the new tree didn't take is in the map",
    (route) => {
      if (!SCREENS.includes(route)) {
        expect(PHONE_FLIP_MAP[route], `no entry for ${route}`).toBeDefined();
      }
    },
  );

  it.each(LEGACY_AUTH_ROUTES)(
    "%s: a sign-in route the new tree didn't take is in the map",
    (route) => {
      if (!SCREENS.includes(route)) {
        expect(AUTH_FLIP_MAP[route], `no entry for ${route}`).toBeDefined();
      }
    },
  );
});

describe("every old route lands on a screen", () => {
  it.each([...LEGACY_PHONE_ROUTES, ...LEGACY_AUTH_ROUTES])(
    "%s, bare and with what it read",
    (pathname) => {
      expectLands({ pathname });
      for (const params of SAMPLES[pathname] ?? []) {
        expectLands({ pathname, params });
      }
    },
  );

  it.each(OLD_PHONE_SETTINGS_ROUTES)(
    "%s opens a built Settings page",
    (route) => {
      expect(landing({ pathname: route }).path).not.toBe("");
    },
  );

  it("opens each old address on the screen that does its job", () => {
    const at = (pathname: string, params?: Record<string, string>) =>
      landing({ pathname, params }).path;
    expect(at("/")).toBe("/chat");
    expect(at("/you")).toBe("/profile");
    expect(at("/event-details", { id: "e-1" })).toBe("/event?id=e-1");
    expect(at("/event-details", { id: "e-1", excuse: "1" })).toMatch(
      /^\/event\?id=e-1&.+=1$/,
    );
    expect(at("/task-details", { id: "t-1" })).toMatch(/^\/task\?.*t-1/);
    expect(at("/activity", { review: "t-1" })).toBe(
      at("/task-details", { id: "t-1" }),
    );
    expect(at("/member", { userId: "u-1" })).toBe("/directory?member=u-1");
    // The phone's old member page opens their card on the Directory.
    expect(at("/member", { member: "u-1" })).toBe("/directory?member=u-1");
    expect(at("/directory")).toBe("/directory");
    expect(at("/invite")).toBe("/directory?list=invited");
    expect(at("/check-in", { event: "e-1", t: "tok" })).toBe("/event?id=e-1");
    // A council event's code checks its scanner in (#8909).
    expect(at("/check-in", { council: "e-1", t: "tok" })).toBe(
      "/council-check-in?council=e-1&t=tok",
    );
    expect(at("/chat", { channel: "c-1" })).toMatch(/^\/channel\?.*c-1/);
    expect(at("/chat")).toBe("/chat");
    expect(at("/join-another", { token: "tok" })).toMatch(/^\/join\b.*tok/);
  });

  it("opens a thread over its channel", () => {
    const arrival = landing({
      pathname: "/chat-thread",
      params: { channelId: "c-1", threadRootId: "r-1" },
    });
    expect(arrival.path).toMatch(/^\/thread\?/);
    expect(arrival.under).toMatch(/^\/channel\?.*c-1/);
  });

  it("leaves a new screen's own address as it came", () => {
    expect(arrivalOf({ pathname: "/event", params: { id: "e-1" } })).toBeNull();
    expect(
      landing({ pathname: "/directory", params: { member: "u-1" } }).path,
    ).toBe("/directory?member=u-1");
  });
});

describe("minutes open where they live, read or not", () => {
  const route = { pathname: "/minutes-details", params: { id: "m-1" } };
  const transcript = { pathname: "/minutes-transcript", params: { id: "m-1" } };

  it("names the minutes to read first", () => {
    expect(minutesIdOf(route)).toBe("m-1");
    expect(minutesIdOf(transcript)).toBe("m-1");
    expect(
      minutesIdOf({
        pathname: "/suggested-tasks",
        params: { meetingId: "m-2" },
      }),
    ).toBe("m-2");
    expect(minutesIdOf({ pathname: "/event-details" })).toBeNull();
  });

  it.each<[string, ReadMinutes | undefined]>([
    ["unread", undefined],
    ["a draft", { status: "draft", event_id: null }],
    ["posted, on an event", { status: "posted", event_id: "e-1" }],
    ["posted, with no event", { status: "posted", event_id: null }],
  ])("%s", (_label, minutes) => {
    expectLands(route, minutes);
    expectLands(transcript, minutes);
    expectLands(
      { pathname: "/suggested-tasks", params: { meetingId: "m-1" } },
      minutes,
    );
  });

  it("opens a draft in the editor and posted minutes on their event", () => {
    expect(
      landing(route, { status: "draft", event_id: null } as ReadMinutes).path,
    ).toBe("/minutes?id=m-1");
    expect(
      landing(route, { status: "posted", event_id: "e-1" } as ReadMinutes).path,
    ).toBe("/event?id=e-1");
  });
});

describe("every push lands on a screen", () => {
  const PUSHES: [string, unknown][] = [
    ["a channel", { target: { screen: "chat", channelId: "c-1" } }],
    [
      "a message",
      { target: { screen: "chat", channelId: "c-1" }, messageId: "m-1" },
    ],
    [
      "a thread reply",
      { target: { screen: "chat", channelId: "c-1", threadRootId: "r-1" } },
    ],
    ["an event", { target: { screen: "events", eventId: "e-1" } }],
    ["events", { target: { screen: "events" } }],
    [
      "minutes posted",
      { target: { screen: "events", eventId: "e-1", meetingId: "m-1" } },
    ],
    ["a task", { target: { screen: "tasks", taskId: "t-1" } }],
    [
      "a task to review",
      { target: { screen: "tasks", taskId: "t-1", view: "review" } },
    ],
    [
      "a request for time",
      { target: { screen: "tasks", taskId: "t-1", view: "extension" } },
    ],
    ["tasks", { target: { screen: "tasks" } }],
    ["points", { target: { screen: "points" } }],
    ["billing", { target: { screen: "billing" } }],
    ["service hours", { target: { screen: "service" } }],
    ["members", { target: { screen: "members" } }],
    ["suggestions", { target: { screen: "ai_suggestions" } }],
    [
      "suggestions from minutes",
      {
        target: {
          screen: "ai_suggestions",
          sourceType: "meeting",
          sourceId: "m-1",
        },
      },
    ],
    ["the weekly recap", { target: { screen: "activity" } }],
    ["a prospect", { target: { screen: "rush", candidateId: "cand-1" } }],
    ["a vote on bids", { target: { screen: "bid_vote", voteId: "v-1" } }],
    ["a chat report", { target: { screen: "chat_reports" } }],
    ["a council's invite", { target: { screen: "council_link" } }],
    ["a chapter's request", { target: { screen: "council_chapters" } }],
    ["stopped sign-up cards", { target: { screen: "rush_settings" } }],
    ["one this build doesn't know", { target: { screen: "nope" } }],
    ["no target", {}],
  ];

  it.each(PUSHES)("%s", (_label, data) => {
    const target = resolveNotificationTarget(data);
    const arrival = expectLands(target);
    expect(arrival.path).not.toMatch(/^\/x\//);
  });

  it("opens the stopped cards' push at the card channel's setting (#8526)", () => {
    const arrival = landing(
      resolveNotificationTarget({ target: { screen: "rush_settings" } }),
    );
    expect(arrival.path).toBe(
      "/settings-page?page=recruitment&setting=card-channel",
    );
  });

  it("opens a thread reply over its channel", () => {
    const arrival = landing(
      resolveNotificationTarget({
        target: { screen: "chat", channelId: "c-1", threadRootId: "r-1" },
      }),
    );
    expect(arrival.path).toMatch(/^\/thread\?/);
    expect(arrival.under).toMatch(/^\/channel\?/);
  });

  it("opens a thread reply's push at that reply (#8577)", () => {
    const arrival = landing(
      resolveNotificationTarget({
        target: { screen: "chat", channelId: "c-1", threadRootId: "r-1" },
        messageId: "m-9",
      }),
    );
    expect(arrival.path).toMatch(/^\/thread\?.*thread=r-1.*message=m-9/);
    expect(arrival.under).toMatch(/^\/channel\?/);
  });

  it("opens an event push on the event", () => {
    expect(
      landing(
        resolveNotificationTarget({
          target: { screen: "events", eventId: "e-1" },
        }),
      ).path,
    ).toBe("/event?id=e-1");
  });
});

describe("old links the system opens the app with", () => {
  it.each([
    ["an .ics file's event", "frapp://event-details?id=e-1", "/event?id=e-1"],
    [
      "the staging app's scheme",
      "frapp-staging://event-details?id=e-1",
      "/event?id=e-1",
    ],
    [
      "Expo Go's",
      "exp://127.0.0.1:8081/--/event-details?id=e-1",
      "/event?id=e-1",
    ],
    [
      "a check-in code",
      "https://app.frapp.live/check-in?event=e-1&t=tok",
      "/event?id=e-1",
    ],
    [
      "a council event's code",
      "https://app.frapp.live/check-in?council=e-1&t=tok",
      "/council-check-in?council=e-1&t=tok",
    ],
    ["a bare check-in path", "/check-in?event=e-1", "/event?id=e-1"],
    ["a directory link", "frapp://directory", "/directory"],
    ["a feed link", "frapp://activity", undefined],
    ["a thread link", "/chat-thread?channelId=c-1", undefined],
    ["a member link", "/member?userId=u-1", undefined],
    ["a task link", "frapp://task-details?id=t-1", undefined],
  ])("%s (%s)", (_label, link, expected) => {
    const path = systemLinkPath(link, ["https://app.frapp.live"]);
    expect(landsOnScreen(path), `${link} opened ${path}`).toBe(true);
    if (expected) expect(path).toBe(expected);
  });

  it.each([
    [
      "frapp://x/settings-page?page=linked-apps",
      "/settings-page?page=linked-apps",
    ],
    ["/x/event?id=e-1", "/event?id=e-1"],
    ["exp://192.168.1.2:8081/--/x/task?id=t-1", "/task?id=t-1"],
  ])(
    "opens a link on the preview's old /x prefix (%s) without it",
    (link, path) => {
      expect(systemLinkPath(link, [])).toBe(path);
      expect(landsOnScreen(path)).toBe(true);
    },
  );

  it("passes a new screen's link on as it came", () => {
    expect(systemLinkPath("/event?id=e-1", [])).toBe("/event?id=e-1");
    expect(systemLinkPath("frapp://join?token=tok", [])).toBe(
      "frapp://join?token=tok",
    );
  });
});
