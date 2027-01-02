import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  loaded: true,
  failed: false,
  retry: vi.fn(),
  channels: [] as unknown[],
  categories: [] as {
    id: string;
    name: string;
    display_order: number;
  }[],
  create: vi.fn(() => true),
  rename: vi.fn(async () => true),
  remove: vi.fn(async () => true),
  moveCategory: vi.fn(async () => undefined),
  save: vi.fn(),
  offline: false,
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(vi.fn()),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    usePermissionList: () => state.permissions,
    useChannelTree: () => ({
      loaded: state.loaded,
      failed: state.failed,
      retry: state.retry,
      channels: state.channels,
      categories: state.categories,
      sections: actual.channelTree(state.channels as never[], state.categories),
    }),
    useCategoryActions: () => ({
      waiting: false,
      create: state.create,
      rename: state.rename,
      remove: state.remove,
    }),
    useArrangeChannels: () => ({
      waiting: false,
      moveChannel: vi.fn(),
      moveCategory: state.moveCategory,
    }),
    useMemberDisplayNames: () => ({
      byId: {},
      nameFor: (id: string) => id,
      avatarFor: () => null,
      avatarTintFor: () => null,
    }),
    useNewChannelForm: () => ({
      name: "study",
      setName: vi.fn(),
      categoryId: "none",
      setCategoryId: vi.fn(),
      problem: null,
      unmet: null,
      sending: false,
      categoryOptions: [{ value: "none", label: "No category" }],
      save: state.save,
    }),
  };
});

import { ChannelsView } from "./chapter-channels";

const onOpenChannel = vi.fn();

describe("Chapter › Chat › Channels", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["*"];
    state.loaded = true;
    state.failed = false;
    state.offline = false;
    state.categories = [
      { id: "k1", name: "Social", display_order: 0 },
      { id: "k2", name: "Committees", display_order: 1 },
    ];
    state.channels = [
      { id: "c1", name: "general", type: "PUBLIC" },
      { id: "c2", name: "parties", type: "PUBLIC", category_id: "k1" },
    ];
  });

  it("lists each channel under its category, opening its details in Chat (#7899)", () => {
    render(<ChannelsView onOpenChannel={onOpenChannel} />);
    const social = screen
      .getByRole("heading", { name: /^Social/ })
      .closest("section")!;
    fireEvent.click(within(social).getByRole("button", { name: /parties/ }));
    expect(onOpenChannel).toHaveBeenCalledWith("c2");
    expect(screen.getByRole("button", { name: /general/ })).toBeTruthy();
  });

  it("shows a skeleton while loading and a retry when the read failed", async () => {
    state.loaded = false;
    const { rerender } = render(<ChannelsView onOpenChannel={onOpenChannel} />);
    expect(screen.queryByRole("link")).toBeNull();
    state.failed = true;
    rerender(<ChannelsView onOpenChannel={onOpenChannel} />);
    await userEvent.click(
      screen.getByRole("button", { name: /Try again|Retry/ }),
    );
    expect(state.retry).toHaveBeenCalled();
  });

  it("adds a category from the list's last line", async () => {
    render(<ChannelsView onOpenChannel={onOpenChannel} />);
    const field = screen.getByLabelText("Add a category");
    await userEvent.type(field, "Rush{Enter}");
    expect(state.create).toHaveBeenCalledWith("Rush");
  });

  it("moves a category a place, saving the chapter's whole order", () => {
    render(<ChannelsView onOpenChannel={onOpenChannel} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Reorder Social" }), {
      key: "ArrowDown",
    });
    expect(state.moveCategory).toHaveBeenCalledWith(state.categories, {
      category: state.categories[0],
      ids: ["k2", "k1"],
    });
  });

  it("has no grip on a category with no other to move among", () => {
    state.categories = state.categories.slice(0, 1);
    render(<ChannelsView onOpenChannel={onOpenChannel} />);
    expect(screen.getAllByText("Social").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /^Reorder/ })).toBeNull();
  });

  it("asks before deleting a category", async () => {
    render(<ChannelsView onOpenChannel={onOpenChannel} />);
    const row = screen.getAllByText("Social")[0]!.closest("[class*=group]")!;
    await userEvent.pointer({ keys: "[MouseRight]", target: row });
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Delete/ }),
    );
    expect(state.remove).not.toHaveBeenCalled();
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete category" }),
    );
    expect(state.remove).toHaveBeenCalledWith(
      expect.objectContaining({ id: "k1" }),
    );
  });

  it("offers New channel only to who can make one", async () => {
    render(<ChannelsView onOpenChannel={onOpenChannel} />);
    await userEvent.click(screen.getByText("New channel"));
    await userEvent.click(
      screen.getByRole("button", { name: "Create channel" }),
    );
    expect(state.save).toHaveBeenCalled();
  });

  it("hides New channel without channels:create", () => {
    state.permissions = ["channels:manage"];
    render(<ChannelsView onOpenChannel={onOpenChannel} />);
    expect(screen.queryByText("New channel")).toBeNull();
  });
});
