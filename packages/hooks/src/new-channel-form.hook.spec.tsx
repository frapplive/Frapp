import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * New channel's form (#7899 row 12): what it's for, and who can see and who
 * can post for whoever may manage channels, showing the category's until
 * they're changed and sent only once they are.
 */
const server = vi.hoisted(() => ({
  create: vi.fn(),
  optionsEnabled: [] as boolean[],
  viewerId: "u-creator" as string | null,
  permissions: ["channels:create", "channels:manage"] as string[],
}));

vi.mock("./use-user", () => ({
  useViewerUserId: () => server.viewerId,
  usePermissionList: () => server.permissions,
}));

vi.mock("./use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat")>()),
  useCreateChannel: () => ({ mutateAsync: server.create, isPending: false }),
  useChannelAccessOptions: (enabled: boolean) => {
    server.optionsEnabled.push(enabled);
    return {
      data: enabled
        ? [
            {
              entry: "tier:t1",
              kind: "tier",
              id: "t1",
              name: "Actives",
              user_ids: ["u-other"],
            },
            {
              entry: "role:r-mine",
              kind: "role",
              id: "r-mine",
              name: "Officers",
              user_ids: ["u-creator"],
            },
          ]
        : undefined,
    };
  },
}));

import { useNewChannelForm, type ChapterCategoryRow } from "./chapter-channels";

const CATEGORIES: ChapterCategoryRow[] = [
  {
    id: "k1",
    name: "Committees",
    display_order: 0,
    who_can_see: ["tier:t1"],
    who_can_post: ["role:r1"],
  },
  { id: "k2", name: "Social", display_order: 1 },
];

function form(canSetAccess: boolean, startCategoryId: string | null = null) {
  return renderHook(() =>
    useNewChannelForm({
      categories: CATEGORIES,
      tell: vi.fn(),
      onDone: vi.fn(),
      startCategoryId,
      canSetAccess,
    }),
  );
}

describe("New channel's form", () => {
  beforeEach(() => {
    server.create.mockReset();
    server.create.mockResolvedValue({ id: "new" });
    server.optionsEnabled = [];
    server.viewerId = "u-creator";
    server.permissions = ["channels:create", "channels:manage"];
  });

  it("asks no lists of someone who can't manage channels, and reads no roles", () => {
    const { result } = form(false, "k1");
    expect(result.current.access).toBeNull();
    expect(server.optionsEnabled.every((enabled) => !enabled)).toBe(true);
  });

  it("shows the category's lists until they're changed, and leaves them out", () => {
    const { result } = form(true, "k1");
    expect(result.current.access?.see).toEqual(["tier:t1"]);
    expect(result.current.access?.post).toEqual(["role:r1"]);
    act(() => result.current.setCategoryId("k2"));
    expect(result.current.access?.see).toBeNull();
    act(() => {
      result.current.setName(" study-group ");
      result.current.setDescription(" Where we study ");
    });
    act(() => result.current.save());
    expect(server.create).toHaveBeenCalledWith({
      name: "study-group",
      description: "Where we study",
      type: "PUBLIC",
      category_id: "k2",
    });
  });

  it("sends both lists once one is changed, and keeps them across a category change", () => {
    const { result } = form(true, "k1");
    act(() => result.current.access?.setPost(null));
    act(() => result.current.setCategoryId("k2"));
    expect(result.current.access?.see).toEqual(["tier:t1"]);
    act(() => result.current.setName("rush"));
    act(() => result.current.save());
    expect(server.create).toHaveBeenCalledWith({
      name: "rush",
      description: undefined,
      type: "ROLE_GATED",
      category_id: "k2",
      who_can_see: ["tier:t1"],
      who_can_post: null,
    });
  });

  it("auto-adds the creator when the first person is added to who_can_see and they are not reached, and lets them remove themselves (#8451)", () => {
    const { result } = form(true, "k2");
    act(() => result.current.access?.setSee(["user:u-other"]));
    expect(result.current.access?.see).toEqual([
      "user:u-creator",
      "user:u-other",
    ]);
    // Removing their own pill is allowed and doesn't re-add them.
    act(() => result.current.access?.setSee(["user:u-other"]));
    expect(result.current.access?.see).toEqual(["user:u-other"]);
    act(() => result.current.setName("bids"));
    act(() => result.current.save());
    expect(server.create).toHaveBeenCalledWith({
      name: "bids",
      description: undefined,
      type: "ROLE_GATED",
      category_id: "k2",
      who_can_see: ["user:u-other"],
      who_can_post: null,
    });
  });

  it("does not auto-add the creator when a role on who_can_see already reaches them", () => {
    const { result } = form(true, "k2");
    act(() => result.current.access?.setSee(["role:r-mine", "user:u-other"]));
    expect(result.current.access?.see).toEqual(["role:r-mine", "user:u-other"]);
  });

  it("does not auto-add the President (*), who passes every list", () => {
    server.permissions = ["*"];
    const { result } = form(true, "k2");
    act(() => result.current.access?.setSee(["user:u-other"]));
    expect(result.current.access?.see).toEqual(["user:u-other"]);
  });

  it("holds the first person tick while viewerId is still unknown", () => {
    server.viewerId = null;
    const { result } = form(true, "k2");
    expect(result.current.access?.known).toBe(false);
    act(() => result.current.access?.setSee(["user:u-other"]));
    expect(result.current.access?.see).toBeNull();
  });

  it("reports changed as false on a fresh form and true after a first person tick", () => {
    const { result } = form(true, "k2");
    expect(result.current.changed).toBe(false);
    act(() => result.current.access?.setSee(["user:u-other"]));
    expect(result.current.changed).toBe(true);
  });
});
