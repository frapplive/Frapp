import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A category's who can see and post on the phone (#7899 row 11), case for
 * case web's `CategoryAccessDialog` (`apps/web/frapp/chat/
 * category-access-dialog.spec.tsx`).
 */
const state = vi.hoisted(() => ({
  update: vi.fn(),
  categories: [] as unknown[],
  channels: [] as unknown[],
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("../ui/toast", () => ({ toast }));
vi.mock("@/frapp/ui/toast", () => ({ toast }));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useCategories: () => ({ data: state.categories }),
  useChannels: () => ({ data: state.channels }),
  useChannelAccessOptions: () => ({
    data: [
      { entry: "tier:t1", kind: "tier", id: "t1", name: "Actives" },
      { entry: "role:r1", kind: "role", id: "r1", name: "Treasurer" },
    ],
    isError: false,
    refetch: vi.fn(),
  }),
  useUpdateCategory: () => ({ mutateAsync: state.update, isPending: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
}));

import { CHANNEL_EDIT_WORDS } from "@repo/hooks";
import { CATEGORY_ACCESS_WORDS } from "@repo/hooks/category-access";
import { CategoryAccessSheet } from "@/frapp/chat/category-access-sheet";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const RUSH = {
  id: "k1",
  name: "Rush",
  display_order: 0,
  who_can_see: ["tier:t1"],
  who_can_post: null,
};

describe("a category's who can see and post on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.update = vi.fn().mockResolvedValue({});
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
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (category: typeof RUSH | null = RUSH) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <CategoryAccessSheet category={category} onClose={vi.fn()} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressable = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === label,
    );

  it("draws nothing while closed", async () => {
    await draw(null);
    expect(screenText(tree!)).toBe("");
  });

  it("shows the category's lists as pills, and the channels that follow it", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(CATEGORY_ACCESS_WORDS.titleFor("Rush"));
    expect(text).toContain("Actives");
    expect(text).toContain("Everyone who can see it");
    expect(text).toContain("#rush-week");
    expect(text).not.toContain("#bids");
  });

  it("saves a list at once, only that list, and offers Undo", async () => {
    await draw();
    await act(async () =>
      pressable(CHANNEL_EDIT_WORDS.addTo("see")).props.onPress(),
    );
    await act(async () => pressable("Treasurer").props.onPress());
    expect(state.update).toHaveBeenCalledWith({
      id: "k1",
      body: { who_can_see: ["tier:t1", "role:r1"] },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: CHANNEL_EDIT_WORDS.changed("Who can see"),
        action: expect.objectContaining({ label: CHANNEL_EDIT_WORDS.undo }),
      }),
    );
  });
});
