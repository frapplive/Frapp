import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => storage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      storage.set(key, value);
    }),
  },
}));

import {
  availableQuickActions,
  QUICK_ACTION_LIMIT,
  QUICK_ACTION_START,
  quickActionsStorageKey,
  readSavedQuickActions,
  resolveQuickActions,
  writeSavedQuickActions,
} from "./quick-actions";

const OFFICER = ["*"];

describe("which actions a member can use", () => {
  it("gives an officer every action", () => {
    expect(
      availableQuickActions({
        permissions: OFFICER,
        enabledModules: undefined,
      }),
    ).toEqual([
      "newMinutes",
      "search",
      "newEvent",
      "newTask",
      "invite",
      "message",
      "hostCheckIn",
      "logHours",
      "study",
      "upload",
    ]);
  });

  it("offers a council's officer its own New event, invite and message (#5933, #8909)", () => {
    // A council's module map turns every chapter feature off, and search is
    // a chapter route. Its events are its own, so the events module being off
    // doesn't hide New event.
    const councilModules = {
      chat: true,
      members: true,
      announcements: true,
      events: false,
      tasks: false,
      meetings: false,
      hours: false,
      documents: false,
    };
    expect(
      availableQuickActions({
        permissions: OFFICER,
        enabledModules: councilModules,
        council: true,
      }),
    ).toEqual(["newEvent", "invite", "message"]);
  });

  it("offers New minutes first to an officer who records minutes, drafting or not (#5287, #5288)", () => {
    const keys = (permissions: string[]) =>
      availableQuickActions({ permissions, enabledModules: undefined });
    expect(keys(OFFICER)[0]).toBe("newMinutes");
    // `POST /v1/meetings` checks meetings:record.
    expect(keys(["members:view"])).not.toContain("newMinutes");
    expect(keys(["meetings:record"])).toContain("newMinutes");
    expect(
      availableQuickActions({
        permissions: OFFICER,
        enabledModules: { meetings: false },
      }),
    ).not.toContain("newMinutes");
  });

  it("offers Search where GET /v1/search would answer (#5287)", () => {
    const keys = (permissions: string[]) =>
      availableQuickActions({ permissions, enabledModules: undefined });
    expect(keys([])).toEqual([]);
    expect(keys(["members:view"])).toContain("search");
  });

  it("gives a member only what needs no officer permission", () => {
    expect(
      availableQuickActions({
        permissions: ["members:view", "service:log"],
        enabledModules: undefined,
      }),
    ).toEqual(["search", "message", "logHours", "study"]);
  });

  it("asks each action for the permission its endpoint does", () => {
    const keys = (permissions: string[]) =>
      availableQuickActions({
        permissions,
        enabledModules: undefined,
      });
    // New Member and Alumni hold members:view but not service:log.
    expect(keys(["members:view"])).toEqual(["search", "message", "study"]);
    // No roster, no Directory, no search and no study sessions.
    expect(keys(["service:log"])).toEqual(["logHours"]);
    // `POST /v1/tasks` also needs the controller's members:view (#3865).
    expect(keys(["tasks:manage"])).not.toContain("newTask");
    expect(keys(["tasks:manage", "members:view"])).toContain("newTask");
  });

  it("has no Check in: the phone's camera opens check-in (2026-11-13)", () => {
    const officer = availableQuickActions({
      permissions: ["events:update", "events:create"],
      enabledModules: undefined,
    });
    expect(officer as string[]).not.toContain("checkIn");
    expect(officer).toContain("hostCheckIn");
  });

  it("leaves out an action whose module the chapter turned off", () => {
    const keys = availableQuickActions({
      permissions: OFFICER,
      enabledModules: { events: false, hours: false, documents: false },
    });
    // Invites have no module switch.
    expect(keys).toEqual([
      "newMinutes",
      "search",
      "newTask",
      "invite",
      "message",
    ]);
    expect(
      availableQuickActions({
        permissions: OFFICER,
        enabledModules: { tasks: false },
      }),
    ).not.toContain("newTask");
  });

  it("needs hours, and nothing else, for Study", () => {
    const keys = (modules: Record<string, boolean>) =>
      availableQuickActions({
        permissions: ["members:view"],
        enabledModules: modules,
      });
    expect(keys({ hours: false })).not.toContain("study");
    // Study zones left with #8758: a chapter that had them off still studies.
    expect(keys({ geofences: false })).toContain("study");
    expect(keys({})).toContain("study");
  });

  it("offers Invite only to a role that can invite", () => {
    const keys = (permissions: string[]) =>
      availableQuickActions({
        permissions,
        enabledModules: undefined,
      });
    expect(keys(["members:view", "service:log"])).not.toContain("invite");
    expect(keys(["members:invite"])).toContain("invite");
  });

  it("offers New event only with the sheet's own permissions", () => {
    const keys = (permissions: string[]) =>
      availableQuickActions({
        permissions,
        enabledModules: undefined,
      });
    expect(keys(["events:create"])).not.toContain("newEvent");
    expect(keys(["events:create", "members:view"])).toContain("newEvent");
  });
});

describe("what the panel shows", () => {
  // A chapter that keeps no minutes, so the nine other actions.
  const officer = availableQuickActions({
    permissions: OFFICER,
    enabledModules: { meetings: false },
  });

  it("starts an officer on the first six, Invite among them", () => {
    expect(resolveQuickActions(null, officer)).toEqual([
      "search",
      "newEvent",
      "newTask",
      "invite",
      "message",
      "hostCheckIn",
    ]);
  });

  it("starts an officer who records minutes on New minutes", () => {
    expect(
      resolveQuickActions(
        null,
        availableQuickActions({
          permissions: OFFICER,
          enabledModules: undefined,
        }),
      ),
    ).toEqual([
      "newMinutes",
      "search",
      "newEvent",
      "newTask",
      "invite",
      "message",
    ]);
  });

  it("starts a member on the four they can use", () => {
    const member = availableQuickActions({
      permissions: ["members:view", "service:log"],
      enabledModules: undefined,
    });
    expect(resolveQuickActions(null, member)).toEqual([
      "search",
      "message",
      "logHours",
      "study",
    ]);
  });

  it("keeps a saved arrangement's order", () => {
    expect(resolveQuickActions(["study", "message"], officer)).toEqual([
      "study",
      "message",
    ]);
  });

  it("drops what the member can no longer use, and anything unknown", () => {
    expect(
      resolveQuickActions(
        // "checkIn" was an action until 2026-11-13; a panel saved with it
        // just drops it.
        ["newTask", "polls", "checkIn", "message", "message"],
        ["message", "study"],
      ),
    ).toEqual(["message"]);
  });

  it("keeps an emptied panel empty rather than refilling it", () => {
    expect(resolveQuickActions([], officer)).toEqual([]);
  });

  it("starts on two rows, and holds at most nine", () => {
    expect(QUICK_ACTION_START).toBe(6);
    expect(QUICK_ACTION_LIMIT).toBe(9);
    expect(resolveQuickActions(null, officer)).toHaveLength(QUICK_ACTION_START);
    expect(resolveQuickActions([...officer], officer)).toEqual(officer);
    // Nine without minutes: every one fits.
    expect(officer).toHaveLength(9);
    // Ten with them (#5287): the cap stays nine (Paul, 2026-11-17), so one
    // waits in the Add row. Recording takes no slot: it starts from New minutes.
    const all = availableQuickActions({
      permissions: OFFICER,
      enabledModules: undefined,
    });
    expect(all).toHaveLength(10);
    expect(resolveQuickActions([...all], all)).toHaveLength(QUICK_ACTION_LIMIT);
  });
});

describe("where the arrangement is kept", () => {
  beforeEach(() => storage.clear());

  it("keeps one per member and chapter", async () => {
    writeSavedQuickActions("user-1", "chapter-1", ["study", "message"]);
    await Promise.resolve();
    expect(await readSavedQuickActions("user-1", "chapter-1")).toEqual([
      "study",
      "message",
    ]);
    expect(await readSavedQuickActions("user-1", "chapter-2")).toBeNull();
    expect(quickActionsStorageKey("user-1", null)).toBe(
      "frapp:quick-actions:v1:user-1:sole",
    );
  });

  it("reads a damaged value as nothing saved", async () => {
    storage.set(quickActionsStorageKey("user-1", "chapter-1"), "{not json");
    expect(await readSavedQuickActions("user-1", "chapter-1")).toBeNull();
  });
});
