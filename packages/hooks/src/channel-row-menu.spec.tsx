import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHANNEL_DETAILS_LABEL,
  DELETE_CHANNEL_LABEL,
  EDIT_CHANNEL_LABEL,
  MARK_AS_READ_LABEL,
  newChannelHereLabel,
} from "./channel-row-actions";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  levels: [] as unknown[],
}));
vi.mock("./use-chat", () => ({
  useChannelNotificationPreferences: () => ({ data: state.levels }),
  useMarkChannelRead: () => ({ mutate: vi.fn() }),
}));
vi.mock("./use-chat-sidebar", () => ({
  useSidebarPreferences: () => ({ pinnedIds: new Set<string>() }),
  useSidebarPinsKnown: () => true,
  useSetChannelPinned: () => ({ mutate: vi.fn() }),
}));
vi.mock("./use-user", () => ({
  usePermissionList: () => state.permissions,
}));
vi.mock("./channel-notification-level", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./channel-notification-level")>()),
  useChannelNotificationWrites: () => ({
    pick: vi.fn(),
    muteFor: vi.fn(),
    unmute: vi.fn(),
  }),
}));

const { useChannelRowMenuModel } = await import("./channel-row-menu");

const CATEGORY = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const on = {
  notifications: vi.fn(),
  details: vi.fn(),
  copyLink: vi.fn(),
  newChannel: vi.fn(),
  delete: vi.fn(),
  pinFailed: vi.fn(),
};
const model = (unread = false) =>
  renderHook(() =>
    useChannelRowMenuModel({
      categories: [{ id: CATEGORY, name: "Committees" }],
      isUnread: () => unread,
      onError: vi.fn(),
      on,
    }),
  ).result.current;
const channel = {
  id: "c1",
  name: "recruitment",
  type: "PUBLIC",
  category_id: CATEGORY,
};
const labels = (rows: ReturnType<ReturnType<typeof model>["rowsFor"]>) =>
  rows.map((row) => (row === "separator" ? "-" : row.label));

beforeEach(() => {
  state.permissions = [];
  state.levels = [];
  vi.clearAllMocks();
});

describe("a channel row's menu, shared by web and the phone (#7833)", () => {
  it("gives a member the member rows only, with Mark as read while unread", () => {
    const rows = labels(model(true).rowsFor(channel));
    expect(rows[0]).toBe(MARK_AS_READ_LABEL);
    expect(rows).toContain(CHANNEL_DETAILS_LABEL);
    expect(rows).not.toContain("-");
    expect(rows).not.toContain(DELETE_CHANNEL_LABEL);
  });

  it("gives an officer Edit, New channel in its category and Delete, last", () => {
    state.permissions = ["channels:create", "channels:manage"];
    const rows = labels(model().rowsFor(channel));
    expect(rows).toContain("-");
    expect(rows).toContain(EDIT_CHANNEL_LABEL);
    expect(rows).toContain(newChannelHereLabel("Committees"));
    expect(rows.at(-1)).toBe(DELETE_CHANNEL_LABEL);
  });

  it("offers New channel on a category's heading and the plain Channels group, only to who can make one", () => {
    expect(model().sectionRowsFor(`category:${CATEGORY}`)).toEqual([]);
    state.permissions = ["channels:create", "channels:manage"];
    const menus = model();
    const [row] = menus.sectionRowsFor(`category:${CATEGORY}`);
    expect(row?.label).toBe(newChannelHereLabel("Committees"));
    row?.onSelect();
    expect(on.newChannel).toHaveBeenCalledWith(CATEGORY);
    menus.sectionRowsFor("channels")[0]?.onSelect();
    expect(on.newChannel).toHaveBeenLastCalledWith(null);
    expect(menus.sectionRowsFor("pinned")).toEqual([]);
    expect(menus.sectionRowsFor("direct")).toEqual([]);
  });
});
