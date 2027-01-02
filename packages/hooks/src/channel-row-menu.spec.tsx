import { renderHook } from "@testing-library/react";
import { CHANNEL_ALBUM_WORDS } from "@repo/validation";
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
  makeAlbum: vi.fn(),
  makingAlbum: false,
}));
vi.mock("./use-chat", () => ({
  useMarkChannelRead: () => ({ mutate: vi.fn() }),
}));
vi.mock("./shared-conversations", () => ({
  useAllLevels: () => ({ data: state.levels }),
}));
vi.mock("./use-chat-sidebar", () => ({
  useSidebarPreferences: () => ({ pinnedIds: new Set<string>() }),
  useSidebarPinsKnown: () => true,
  useSetChannelPinned: () => ({ mutate: vi.fn() }),
}));
vi.mock("./use-photo-albums", () => ({
  useSetChannelAlbum: () => ({
    mutate: state.makeAlbum,
    isPending: state.makingAlbum,
  }),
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
const COMMITTEES = [{ id: CATEGORY, name: "Committees" }];
const model = (unread = false, categories = COMMITTEES) =>
  renderHook(() =>
    useChannelRowMenuModel({
      categories,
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
  state.makingAlbum = false;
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

  it("offers nothing in a category it doesn't have yet, where New channel would be open to everyone", () => {
    state.permissions = ["channels:create", "channels:manage"];
    const menus = model(false, []);
    expect(menus.sectionRowsFor(`category:${CATEGORY}`)).toEqual([]);
    expect(
      rowsOnly(menus.rowsFor(channel)).map((row) => row.key),
    ).not.toContain("new-channel");
    expect(rowsOnly(menus.sectionRowsFor("channels"))).toHaveLength(1);
  });

  it("lists a channel's rows in one order: details first, then Notifications, Pinned messages, Photo album, Mark as read, Pin, Copy link; Delete last", () => {
    state.permissions = ["channels:create", "channels:manage"];
    const menus = renderHook(() =>
      useChannelRowMenuModel({
        categories: [{ id: CATEGORY, name: "Committees" }],
        isUnread: () => true,
        onError: vi.fn(),
        on: {
          ...on,
          pinnedMessages: vi.fn(),
          openAlbum: vi.fn(),
          leave: vi.fn(),
        },
      }),
    ).result.current;
    const kept = { ...channel, photo_album_id: "album-1" };
    expect(labels(menus.rowsFor(kept))).toEqual([
      EDIT_CHANNEL_LABEL,
      "Notifications",
      "Pinned messages",
      "Photo album",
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

  it("puts Report last and red with someone at another chapter, and nowhere else", () => {
    const report = vi.fn();
    const menus = renderHook(() =>
      useChannelRowMenuModel({
        categories: [],
        isUnread: () => false,
        onError: vi.fn(),
        on: { ...on, leave: vi.fn(), report },
      }),
    ).result.current;
    const kai = {
      id: "d1",
      name: "Kai Reyes",
      type: "SHARED_DM",
      can_report: true,
    };
    const rows = menus.rowsFor(kai);
    expect(labels(rows)).toEqual([
      "Notifications",
      "Copy link",
      "-",
      "Hide conversation",
      "Report",
    ]);
    const last = rowsOnly(rows).at(-1);
    expect(last?.danger).toBe(true);
    last?.onSelect();
    expect(report).toHaveBeenCalledWith(kai);
    expect(
      labels(menus.rowsFor({ id: "d2", name: "dm", type: "DM" })),
    ).not.toContain("Report");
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

describe("a channel's photo album in its menu", () => {
  const openAlbum = vi.fn();
  const albumFailed = vi.fn();
  /** The album row, its press and all; `undefined` when it isn't offered. */
  const albumRow = (
    photo_album_id: string | null | undefined,
    over: Partial<typeof channel> = {},
    handlers: object = { openAlbum, albumFailed },
  ) =>
    rowsOnly(
      renderHook(() =>
        useChannelRowMenuModel({
          categories: [],
          isUnread: () => false,
          onError: vi.fn(),
          on: { ...on, ...handlers },
        }),
      ).result.current.rowsFor({ ...channel, ...over, photo_album_id }),
    ).find((row) => row.key === "photo-album");

  it("opens the album a channel keeps, for every member", () => {
    const row = albumRow("album-1");
    expect(row?.label).toBe(CHANNEL_ALBUM_WORDS.open);
    row?.onSelect();
    expect(openAlbum).toHaveBeenCalledWith("album-1");
    expect(state.makeAlbum).not.toHaveBeenCalled();
  });

  it("makes one for an officer where there is none, and opens it once made", () => {
    state.permissions = ["channels:manage"];
    const row = albumRow(null);
    expect(row?.label).toBe(CHANNEL_ALBUM_WORDS.make);
    row?.onSelect();
    const [sent, options] = state.makeAlbum.mock.calls[0]!;
    expect(sent).toEqual({ channelId: "c1", following: true });
    expect(openAlbum).not.toHaveBeenCalled();
    options.onSuccess({ album: { id: "album-new", title: "recruitment" } });
    expect(openAlbum).toHaveBeenCalledWith("album-new");
    const refused = new Error("down");
    options.onError(refused);
    expect(albumFailed).toHaveBeenCalledWith(refused);
  });

  it("does both in a locked channel too", () => {
    for (const type of ["PRIVATE", "ROLE_GATED"]) {
      state.permissions = [];
      expect(albumRow("album-1", { type })?.label).toBe(
        CHANNEL_ALBUM_WORDS.open,
      );
      state.permissions = ["channels:manage"];
      expect(albumRow(null, { type })?.label).toBe(CHANNEL_ALBUM_WORDS.make);
    }
  });

  it("offers a member no album to make, and nobody one that isn't known", () => {
    expect(albumRow(null)).toBeUndefined();
    state.permissions = ["channels:manage"];
    expect(albumRow(undefined)).toBeUndefined();
  });

  it("isn't offered where the surface can't open an album", () => {
    state.permissions = ["channels:manage"];
    expect(albumRow("album-1", {}, {})).toBeUndefined();
    expect(albumRow(null, {}, {})).toBeUndefined();
  });

  it("can't be pressed twice while the album is being made", () => {
    state.permissions = ["channels:manage"];
    expect(albumRow(null)?.disabled).toBe(false);
    state.makingAlbum = true;
    expect(albumRow(null)?.disabled).toBe(true);
  });
});
