import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Channel = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  hidden?: boolean;
};

const state = vi.hoisted(() => ({
  channels: undefined as Channel[] | undefined,
  channelsError: false,
  categories: [] as { id: string; name: string }[],
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  levels: [] as { channel_id: string; level: string }[],
  collapsed: new Set<string>(),
  filters: { unreadOnly: false, hideMuted: false },
  setFilter: vi.fn(),
  setCollapsed: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const sidebar = await vi.importActual<
    typeof import("@repo/hooks/channel-sidebar")
  >("@repo/hooks/channel-sidebar");
  const sections = await vi.importActual<
    typeof import("@repo/hooks/channel-sections")
  >("@repo/hooks/channel-sections");
  const badge = await vi.importActual<
    typeof import("@repo/hooks/channel-badge")
  >("@repo/hooks/channel-badge");
  return {
    ...sidebar,
    ...sections,
    ...badge,
    useChapterAccent: () => null,
    useChannels: () => ({
      data: state.channels,
      isError: state.channelsError,
      isFetching: false,
      error: new Error("down"),
      refetch: state.refetch,
    }),
    useCategories: () => ({ data: state.categories }),
    useChannelUnreadCounts: () => ({ data: state.unread, isError: false }),
    useChannelNotificationPreferences: () => ({
      data: state.levels,
      isError: false,
    }),
    useSidebarPreferences: () => ({
      pinnedIds: new Set<string>(),
      collapsed: state.collapsed,
      filters: state.filters,
    }),
    useSetSidebarFilter: () => ({ mutate: state.setFilter }),
    useSetSidebarSectionCollapsed: () => ({ mutate: state.setCollapsed }),
  };
});

import { CHANNEL_LIST_WORDS, showAllLabel } from "@repo/validation";
import { ChannelList } from "@/frapp/chat/channel-list";
import { emojiImageUrl } from "@/frapp/ui/emoji";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const channel = (
  id: string,
  name: string,
  category_id: string | null = null,
): Channel => ({ id, name, type: "TEXT", category_id });

/** A chapter's channel list at a size: `count` channels in three categories. */
function chapter(count: number): Channel[] {
  return Array.from({ length: count }, (_, index) =>
    channel(`ch${index}`, `channel-${index}`, ["k1", "k2", "k3"][index % 3]),
  );
}

/**
 * The phone's channel list (#6851): the order, folds and filters are the
 * shared rule web's sidebar reads (`arrangeChannelSidebar`); this checks
 * the phone draws it, at the sizes R6Side draws (2, 9 and 61).
 */
describe("the phone's channel list", () => {
  let tree: ReactTestRenderer | undefined;
  const onOpen = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    state.channels = [channel("a", "general"), channel("b", "rides")];
    state.channelsError = false;
    state.categories = [
      { id: "k1", name: "Chapter" },
      { id: "k2", name: "Events" },
      { id: "k3", name: "Exec" },
    ];
    state.unread = [];
    state.levels = [];
    state.collapsed = new Set();
    state.filters = { unreadOnly: false, hideMuted: false };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelList onOpen={onOpen} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const labels = () =>
    pressables()
      .map((node) => node.props.accessibilityLabel as string | undefined)
      .filter((label): label is string => Boolean(label));
  const press = async (label: string) => {
    const node = pressables().find(
      (each) => each.props.accessibilityLabel === label,
    );
    if (!node)
      throw new Error(`No button "${label}" in ${labels().join(", ")}`);
    await act(async () => node.props.onPress());
  };

  it("draws a chapter on day one: two channels under one heading", async () => {
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_LIST_WORDS.channels);
    expect(labels()).toEqual([CHANNEL_LIST_WORDS.channels, "general", "rides"]);
    await press("rides");
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("draws an emoji in a channel's name as its Noto image, and names the row with the characters", async () => {
    state.channels = [channel("a", "🎉-socials")];
    await draw();
    expect(
      tree!.root
        .findAllByType("ExpoImage" as never)
        .map((image) => image.props.source),
    ).toEqual([emojiImageUrl("🎉")]);
    expect(labels()).toContain("🎉-socials");
  });

  it("draws every channel of a member's 9 and an exec's 61, by category", async () => {
    state.channels = chapter(9);
    await draw();
    expect(
      labels().filter((label) => label.startsWith("channel-")),
    ).toHaveLength(9);
    expect(labels().slice(0, 1)).toEqual(["Chapter"]);
    act(() => tree?.unmount());

    state.channels = chapter(61);
    await draw();
    expect(
      labels().filter((label) => label.startsWith("channel-")),
    ).toHaveLength(61);
  });

  /** The unread marks on a channel's row, by its name. */
  const marksOf = (name: string) => {
    const row = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        String(node.props.accessibilityLabel ?? "").startsWith(name),
    )[0];
    // The row's marks sit in its trailing column, a sibling of the press.
    const rowView = row!.parent!.parent!;
    return {
      dots: rowView.findAll((node) => node.props.testID === "unread-dot")
        .length,
      count:
        rowView
          .findAll((node) => node.props.testID === "unread-count")
          .map((node) => screenTextOf(node))[0] ?? null,
    };
  };
  const screenTextOf = (node: ReactTestInstance) =>
    node
      .findAll((each) => (each.type as unknown) === "Text")
      .map((each) => each.children.join(""))
      .join("");

  it("marks what is new with a dot, and only what addresses the member with a count", async () => {
    state.unread = [
      { channel_id: "a", unread_count: 3, mention_count: 0 },
      { channel_id: "b", unread_count: 5, mention_count: 2 },
    ];
    await draw();
    expect(marksOf("general")).toEqual({ dots: 1, count: null });
    expect(marksOf("rides")).toEqual({ dots: 0, count: "2" });
  });

  it("draws no unread mark when the counts couldn't be read", async () => {
    state.unread = undefined as never;
    await draw();
    expect(labels()).toEqual([CHANNEL_LIST_WORDS.channels, "general", "rides"]);
    expect(marksOf("general")).toEqual({ dots: 0, count: null });
    expect(marksOf("rides")).toEqual({ dots: 0, count: null });
  });

  it("folds a category from its heading, and keeps what is unread in it", async () => {
    state.channels = chapter(6);
    state.collapsed = new Set(["category:k1"]);
    state.unread = [{ channel_id: "ch3", unread_count: 1, mention_count: 0 }];
    await draw();
    const names = labels();
    // ch0 and ch3 are in k1; only the unread one shows while it is folded.
    expect(names.some((label) => label.startsWith("channel-3"))).toBe(true);
    expect(names).not.toContain("channel-0");
    await press("Chapter");
    expect(state.setCollapsed).toHaveBeenCalledWith({
      sectionKey: "category:k1",
      collapsed: false,
    });
  });

  it("is one flat list on Unread only, with the way back to all of them", async () => {
    state.channels = chapter(9);
    state.filters = { unreadOnly: true, hideMuted: false };
    state.unread = [{ channel_id: "ch4", unread_count: 1, mention_count: 0 }];
    await draw();
    expect(
      labels().filter((label) => label.startsWith("channel-")),
    ).toHaveLength(1);
    expect(labels()).not.toContain("Chapter");
    await press(showAllLabel(9));
    expect(state.setFilter).toHaveBeenCalledWith({ unread_only: false });
  });

  it("says so when the channels didn't load, with a way to try again", async () => {
    state.channels = undefined;
    state.channelsError = true;
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_LIST_WORDS.failed);
  });

  it("says when a chapter has no channels yet", async () => {
    state.channels = [];
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_LIST_WORDS.none);
  });

  it("leaves direct and hidden conversations to Messages", async () => {
    state.channels = [
      channel("a", "general"),
      { ...channel("d", "dm-x-y"), type: "DM" },
      { ...channel("h", "old"), hidden: true },
    ];
    await draw();
    expect(labels()).toEqual([CHANNEL_LIST_WORDS.channels, "general"]);
  });
});
