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
}));

vi.mock("./use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat")>()),
  useCreateChannel: () => ({ mutateAsync: server.create, isPending: false }),
  useChannelAccessOptions: (enabled: boolean) => {
    server.optionsEnabled.push(enabled);
    return {
      data: enabled
        ? [{ entry: "tier:t1", kind: "tier", id: "t1", name: "Actives" }]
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

  it("asks no lists of a private channel, and sends none", () => {
    const { result } = form(true, "k1");
    act(() => result.current.access?.setSee(null));
    act(() => {
      result.current.setPrivate(true);
      result.current.setName("bids");
    });
    expect(result.current.access).toBeNull();
    act(() => result.current.save());
    expect(server.create).toHaveBeenCalledWith({
      name: "bids",
      description: undefined,
      type: "PRIVATE",
      category_id: "k1",
    });
  });
});
