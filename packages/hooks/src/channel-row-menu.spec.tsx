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
const rowsOnly = <Row,>(rows: (Row | "separator")[]) =>
  rows.filter((row): row is Row => row !== "separator");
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
    expect(rows[0]).toBe(CHANNEL_DETAILS_LABEL);
    expect(rows).toContain(MARK_AS_READ_LABEL);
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
    const [row] = rowsOnly(menus.sectionRowsFor(`category:${CATEGORY}`));
    expect(row?.label).toBe(newChannelHereLabel("Committees"));
    row?.onSelect();
    expect(on.newChannel).toHaveBeenCalledWith(CATEGORY);
    rowsOnly(menus.sectionRowsFor("channels"))[0]?.onSelect();
    expect(on.newChannel).toHaveBeenLastCalledWith(null);
    expect(menus.sectionRowsFor("pinned")).toEqual([]);
    expect(menus.sectionRowsFor("direct")).toEqual([]);
  });

  it("lists a channel's rows in one order: details first, then Notifications, Pinned messages, Mark as read, Pin, Copy link; Delete last", () => {
    state.permissions = ["channels:create", "channels:manage"];
    const menus = renderHook(() =>
      useChannelRowMenuModel({
        categories: [{ id: CATEGORY, name: "Committees" }],
        isUnread: () => true,
        onError: vi.fn(),
        on: { ...on, pinnedMessages: vi.fn(), leave: vi.fn() },
      }),
    ).result.current;
    expect(labels(menus.rowsFor(channel))).toEqual([
      EDIT_CHANNEL_LABEL,
      "Notifications",
      "Pinned messages",
      MARK_AS_READ_LABEL,
      "Pin to the top of your list",
      "Copy link",
      "-",
      newChannelHereLabel("Committees"),
      "-",
      DELETE_CHANNEL_LABEL,
    ]);
    // A surface with its own Pinned symbol leaves the row out.
    expect(
      labels(menus.rowsFor(channel, { omit: ["pinned-messages"] })),
    ).not.toContain("Pinned messages");
  });

  it("gives a one-to-one Hide and a group Name and Leave, last, where the surface handles them", () => {
    const leave = vi.fn();
    const menus = renderHook(() =>
      useChannelRowMenuModel({
        categories: [],
        isUnread: () => false,
        onError: vi.fn(),
        on: { ...on, leave, name: vi.fn() },
      }),
    ).result.current;
    const dm = { id: "d1", name: "dm", type: "DM" };
    const group = { id: "g1", name: "group-dm-1", type: "GROUP_DM" };
    expect(labels(menus.rowsFor(dm)).at(-1)).toBe("Hide conversation");
    const groupRows = labels(menus.rowsFor(group));
    expect(groupRows[0]).toBe("Name the conversation");
    expect(groupRows.at(-1)).toBe("Leave");
    expect(groupRows).not.toContain(CHANNEL_DETAILS_LABEL);
    rowsOnly(menus.rowsFor(dm)).at(-1)?.onSelect();
    expect(leave).toHaveBeenCalledWith(dm);
    // Without a leave handler, neither is offered.
    expect(labels(model().rowsFor(dm))).not.toContain("Hide conversation");
  });

  it("offers a category's Rename, Who can see and post, and Delete category to who manages channels only", () => {
    const handlers = {
      renameCategory: vi.fn(),
      categoryAccess: vi.fn(),
      deleteCategory: vi.fn(),
    };
    const build = () =>
      renderHook(() =>
        useChannelRowMenuModel({
          categories: [{ id: CATEGORY, name: "Committees" }],
          isUnread: () => false,
          onError: vi.fn(),
          on: { ...on, ...handlers },
        }),
      ).result.current;
    state.permissions = [];
    expect(build().sectionRowsFor(`category:${CATEGORY}`)).toEqual([]);
    state.permissions = ["channels:create", "channels:manage"];
    const rows = build().sectionRowsFor(`category:${CATEGORY}`);
    expect(labels(rows)).toEqual([
      newChannelHereLabel("Committees"),
      "Rename category",
      "Who can see and post",
      "-",
      "Delete category",
    ]);
    rowsOnly(rows).at(-1)?.onSelect();
    expect(handlers.deleteCategory).toHaveBeenCalledWith(CATEGORY);
    // The plain Channels group is no category: nothing to rename.
    expect(labels(build().sectionRowsFor("channels"))).toEqual([
      newChannelHereLabel(null),
    ]);
  });
});
