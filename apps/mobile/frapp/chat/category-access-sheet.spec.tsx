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
  followers: undefined as unknown,
  followersFailed: false,
  refetchFollowers: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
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
    expect(text).toContain(CATEGORY_ACCESS_WORDS.following);
    expect(text).toContain("#rush-week");
  });

  it("counts the followers the officer can't read (#7906)", async () => {
    state.followers = { channels: [], hidden_count: 2 };
    await draw();
    expect(screenText(tree!)).toContain("2 channels you can't see");
  });

  it("says when the followers failed to load, and no None while they load", async () => {
    state.followers = undefined;
    await draw();
    expect(screenText(tree!)).not.toContain(
      CATEGORY_ACCESS_WORDS.noneFollowing,
    );
    act(() => tree?.unmount());

    state.followersFailed = true;
    await draw();
    expect(screenText(tree!)).toContain(CATEGORY_ACCESS_WORDS.followingFailed);
    expect(screenText(tree!)).toContain("Actives");
  });

  it("tries the followers again from the failed card", async () => {
    state.followers = undefined;
    state.followersFailed = true;
    await draw();
    await act(async () => pressable("Try again").props.onPress());
    expect(state.refetchFollowers).toHaveBeenCalled();
  });

  it("saves a list at once, only that list, with no Undo (it would move channels set differently)", async () => {
    await draw();
    await act(async () =>
      pressable(CHANNEL_EDIT_WORDS.addTo("see")).props.onPress(),
    );
    await act(async () => pressable("Treasurer").props.onPress());
    expect(state.update).toHaveBeenCalledWith({
      id: "k1",
      body: { who_can_see: ["tier:t1", "role:r1"] },
    });
    expect(toast).toHaveBeenCalledWith({
      line: CHANNEL_EDIT_WORDS.changed("Who can see"),
      track: "category-access-sheet: list",
    });
  });
});
