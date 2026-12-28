import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  update: vi.fn(),
  options: [
    { entry: "tier:t1", kind: "tier", id: "t1", name: "Actives", color: null },
    {
      entry: "role:r1",
      kind: "role",
      id: "r1",
      name: "Treasurer",
      color: "#22aa55",
    },
  ] as unknown[] | undefined,
  categories: [] as unknown[],
  followers: undefined as unknown,
  followersFailed: false,
  refetchFollowers: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks/use-class-words", () => ({
  useClassWords: () => ({
    classTerm: "Pledge class",
    orderTerm: "Fraternal order",
  }),
}));
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [],
    memberCount: 0,
    nameOf: () => "",
    loading: false,
    failed: false,
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useCategories: () => ({ data: state.categories }),
  useCategoryFollowers: () => ({
    data: state.followers,
    isError: state.followersFailed,
    error: state.followersFailed ? { status: 503 } : null,
    isFetching: false,
    refetch: state.refetchFollowers,
  }),
  useChannelAccessOptions: () => ({
    data: state.options,
    isError: false,
    refetch: vi.fn(),
  }),
  useUpdateCategory: () => ({ mutateAsync: state.update, isPending: false }),
}));

import { CATEGORY_ACCESS_WORDS } from "@repo/hooks/category-access";
import { CHANNEL_EDIT_WORDS } from "@repo/hooks";
import { CategoryAccessDialog } from "./category-access-dialog";

const RUSH = {
  id: "k1",
  name: "Rush",
  display_order: 0,
  who_can_see: ["tier:t1"],
  who_can_post: null,
};

/** A category's who can see and post, from its heading's menu (#7899 row 11). */
describe("CategoryAccessDialog", () => {
  beforeEach(() => {
    state.update.mockReset();
    state.update.mockResolvedValue({});
    state.categories = [RUSH];
    // #7906: what the server says follows, including what the caller
    // can't read.
    state.followers = {
      channels: [{ id: "c1", name: "rush-week" }],
      hidden_count: 0,
    };
    state.followersFailed = false;
    state.refetchFollowers = vi.fn();
    toast.mockReset();
  });

  it("draws nothing while closed", () => {
    render(<CategoryAccessDialog category={null} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the category's lists as pills, and the channels that follow it", () => {
    render(<CategoryAccessDialog category={RUSH} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", {
      name: CATEGORY_ACCESS_WORDS.titleFor("Rush"),
    });
    expect(within(dialog).getByText("Actives")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Everyone who can see it"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(CATEGORY_ACCESS_WORDS.following),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("#rush-week")).toBeInTheDocument();
  });

  it("counts the followers the officer can't read (#7906)", () => {
    state.followers = {
      channels: [
        { id: "c1", name: "rush-week" },
        { id: "c3", name: "formal" },
      ],
      hidden_count: 1,
    };
    render(<CategoryAccessDialog category={RUSH} onClose={vi.fn()} />);
    expect(
      screen.getByText("#rush-week, #formal, and 1 you can't see"),
    ).toBeInTheDocument();
  });

  it("draws the followers line's shape while it loads, and says when it failed", () => {
    state.followers = undefined;
    const { unmount } = render(
      <CategoryAccessDialog category={RUSH} onClose={vi.fn()} />,
    );
    expect(screen.queryByText(CATEGORY_ACCESS_WORDS.noneFollowing)).toBeNull();
    expect(
      screen.getByRole("status", { name: CATEGORY_ACCESS_WORDS.following }),
    ).toBeInTheDocument();
    unmount();

    state.followersFailed = true;
    render(<CategoryAccessDialog category={RUSH} onClose={vi.fn()} />);
    const card = screen.getByRole("alert");
    expect(
      within(card).getByText(CATEGORY_ACCESS_WORDS.followingFailed),
    ).toBeInTheDocument();
    // The pills stay usable while the followers row failed.
    expect(screen.getByText("Actives")).toBeInTheDocument();
  });

  it("tries the followers again from the failed card", async () => {
    state.followers = undefined;
    state.followersFailed = true;
    render(<CategoryAccessDialog category={RUSH} onClose={vi.fn()} />);
    await userEvent.setup().click(
      within(screen.getByRole("alert")).getByRole("button", {
        name: "Try again",
      }),
    );
    expect(state.refetchFollowers).toHaveBeenCalled();
  });

  it("saves a list at once, only that list, with no Undo (it would move channels set differently)", async () => {
    render(<CategoryAccessDialog category={RUSH} onClose={vi.fn()} />);
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: CHANNEL_EDIT_WORDS.addTo("see") }),
      );
    await userEvent.setup().click(await screen.findByText("Treasurer"));
    expect(state.update).toHaveBeenCalledWith({
      id: "k1",
      body: { who_can_see: ["tier:t1", "role:r1"] },
    });
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        line: CHANNEL_EDIT_WORDS.changed("Who can see"),
        track: "category-access-dialog: list",
      }),
    );
  });

  it("closes on Done", async () => {
    const onClose = vi.fn();
    render(<CategoryAccessDialog category={RUSH} onClose={onClose} />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: CATEGORY_ACCESS_WORDS.done }));
    expect(onClose).toHaveBeenCalled();
  });
});
