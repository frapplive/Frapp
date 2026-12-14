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
  channels: [] as unknown[],
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", () => ({ toast }));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useCategories: () => ({ data: state.categories }),
  useChannels: () => ({ data: state.channels }),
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
    state.channels = [
      {
        id: "c1",
        name: "rush-week",
        type: "ROLE_GATED",
        category_id: "k1",
        who_can_see: ["tier:t1"],
        who_can_post: null,
      },
      {
        id: "c2",
        name: "bids",
        type: "ROLE_GATED",
        category_id: "k1",
        who_can_see: ["role:r1"],
        who_can_post: null,
      },
    ];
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
    expect(within(dialog).getByText("#rush-week")).toBeInTheDocument();
    expect(within(dialog).queryByText(/#bids/)).toBeNull();
  });

  it("saves a list at once, only that list, and offers Undo", async () => {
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
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: CHANNEL_EDIT_WORDS.changed("Who can see"),
          action: expect.objectContaining({ label: CHANNEL_EDIT_WORDS.undo }),
        }),
      ),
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
