import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { useState } from "react";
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
  pinned: new Set<string>(),
  filters: { unreadOnly: false, hideMuted: false },
  setFilter: vi.fn(),
  setCollapsed: vi.fn(),
  writeErrors: [] as { hook: "filter" | "fold"; onError: () => void }[],
  toasts: [] as string[],
  refetch: vi.fn(),
  permissions: [] as string[],
  newChannel: vi.fn(),
  menuArgs: null as { onArrange?: () => void } | null,
}));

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
    ARRANGE_CHANNELS_LABEL: "Arrange channels",
    CHAPTER_CHANNELS_WORDS: { newChannel: "New channel" },
    usePermissionList: () => state.permissions,
    useChapterAccent: () => null,
    // The chapter's chat background, warmed with the list (#8028).
    useChapterChatBackgroundWhile: () => ({ data: undefined }),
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
      pinnedIds: state.pinned,
      collapsed: state.collapsed,
      filters: state.filters,
    }),
    useSetSidebarFilter: (options?: { onError?: () => void }) => {
      if (options?.onError)
        state.writeErrors.push({ hook: "filter", onError: options.onError });
      return { mutate: state.setFilter };
    },
    useSetSidebarSectionCollapsed: (options?: { onError?: () => void }) => {
      if (options?.onError)
        state.writeErrors.push({ hook: "fold", onError: options.onError });
      return { mutate: state.setCollapsed };
    },
  };
});
// A channel's own menu is its own module's, checked there; here only that
// every row carries it and the + opens New channel.
vi.mock("@/frapp/chat/channel-row-menu", () => ({
  useChannelRowMenus: (args: { onArrange?: () => void }) => {
    state.menuArgs = args;
    return {
      entriesFor: (row: { name: string }) => [
        { label: `Menu of ${row.name}`, icon: "details", onSelect: () => {} },
      ],
      sectionEntriesFor: () => [],
      newChannel: state.newChannel,
      node: null,
    };
  },
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));

import {
  ARRANGE_CHANNELS_LABEL,
  FILTER_CHANNELS_LABEL,
  FILTER_CHANNELS_ON_LABEL,
  FOLD_ALL_LABEL,
  HIDE_MUTED_LABEL,
  SIDEBAR_SAVE_FAILED_LINE,
  UNFOLD_ALL_LABEL,
  UNREAD_ONLY_LABEL,
} from "@repo/hooks";
import { CHANNEL_LIST_WORDS, showAllLabel } from "@repo/validation";
import { ChannelList } from "@/frapp/chat/channel-list";
import { IconButton } from "@/frapp/ui/button";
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
    state.pinned = new Set();
    state.levels = [];
    state.collapsed = new Set();
    state.filters = { unreadOnly: false, hideMuted: false };
    state.writeErrors = [];
    state.toasts = [];
    state.permissions = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (
    holding = false,
    returnTo: { label: string; onSelect: () => void } | null = null,
    onArrange?: () => void,
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelList
            onOpen={onOpen}
            onArrange={onArrange}
            holding={holding}
            returnTo={returnTo}
          />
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
    expect(labels()).toEqual([
      FILTER_CHANNELS_LABEL,
      CHANNEL_LIST_WORDS.channels,
      "general",
      "rides",
    ]);
    await press("rides");
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("offers the swipe back to the last conversation on every row, to a screen reader (#7155)", async () => {
    const onSelect = vi.fn();
    await draw(false, { label: "Return to #rides", onSelect });
    const row = pressables().find(
      (node) => node.props.accessibilityLabel === "general",
    )!;
    // The row's own menu is offered there too (#7833), then the swipe's.
    expect(row.props.accessibilityActions).toEqual([
      { name: "0", label: "Menu of general" },
      { name: "spoken-0", label: "Return to #rides" },
    ]);
    act(() =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "spoken-0" },
      }),
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("offers no such action with nothing to bring back", async () => {
    await draw();
    const row = pressables().find(
      (node) => node.props.accessibilityLabel === "general",
    )!;
    expect(row.props.accessibilityActions).toEqual([
      { name: "0", label: "Menu of general" },
    ]);
  });

  it("holds its skeleton while launch may still open the last channel (#7153)", async () => {
    await draw(true);
    expect(labels()).not.toContain("general");
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === CHANNEL_LIST_WORDS.loading,
      ).length,
    ).toBeGreaterThan(0);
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
    expect(labels().slice(0, 2)).toEqual([FILTER_CHANNELS_LABEL, "Chapter"]);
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

  it("names its unread rows for the unread pills (#7872)", async () => {
    state.unread = [
      { channel_id: "a", unread_count: 3, mention_count: 0 },
      { channel_id: "b", unread_count: 0, mention_count: 0 },
    ];
    const onTargets = vi.fn();
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelList
            onOpen={onOpen}
            unreadJump={{
              onTargets,
              refFor: () => () => undefined,
              litKey: null,
            }}
          />
        </FrappUi>,
      );
    });
    expect(onTargets).toHaveBeenLastCalledWith([
      { key: "row:a", addressed: false },
    ]);
  });

  it("settles when chat home keeps its targets in state, as it does (P0, 2026-12-15)", async () => {
    // Chat home stores what the list names (`chat-tab.tsx`: `onTargets:
    // setTargets`, a fresh `unreadJump` object each draw). A list that named a
    // new array on every draw set that state every draw, and the two drew each
    // other forever: the phone's JS thread never rested, and a channel opened
    // over it waited seconds for its first read to leave.
    state.unread = [
      { channel_id: "a", unread_count: 3, mention_count: 0 },
      { channel_id: "b", unread_count: 0, mention_count: 0 },
    ];
    let told = 0;
    function Home() {
      const [, setTargets] = useState<unknown[]>([]);
      return (
        <ChannelList
          onOpen={onOpen}
          unreadJump={{
            onTargets: (targets) => {
              told += 1;
              // Past a handful, stop feeding the loop so the spec can end.
              if (told < 25) setTargets(targets);
            },
            refFor: () => () => undefined,
            litKey: null,
          }}
        />
      );
    }
    await act(async () => {
      tree = create(
        <FrappUi>
          <Home />
        </FrappUi>,
      );
    });
    expect(told).toBeLessThanOrEqual(2);
  });

  it("tells chat home again when an unread row moves, so its pills measure again", async () => {
    state.unread = [{ channel_id: "a", unread_count: 3, mention_count: 0 }];
    const told: unknown[] = [];
    const unreadJump = {
      onTargets: (targets: unknown) => told.push(targets),
      refFor: () => () => undefined,
      litKey: null,
    };
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelList onOpen={onOpen} unreadJump={unreadJump} />
        </FrappUi>,
      );
    });
    expect(told).toHaveLength(1);
    // The same rows drawn again say nothing new.
    await act(async () => {
      tree!.update(
        <FrappUi>
          <ChannelList onOpen={onOpen} unreadJump={unreadJump} />
        </FrappUi>,
      );
    });
    expect(told).toHaveLength(1);
    // The unread row is pinned and moves into Pinned: the same targets,
    // told again so the pills measure where it went.
    state.pinned = new Set(["a"]);
    await act(async () => {
      tree!.update(
        <FrappUi>
          <ChannelList onOpen={onOpen} unreadJump={unreadJump} />
        </FrappUi>,
      );
    });
    expect(told).toHaveLength(2);
    expect(told[1]).toEqual(told[0]);
  });

  it("draws no unread mark when the counts couldn't be read", async () => {
    state.unread = undefined as never;
    await draw();
    expect(labels()).toEqual([
      FILTER_CHANNELS_LABEL,
      CHANNEL_LIST_WORDS.channels,
      "general",
      "rides",
    ]);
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
    expect(labels()).toEqual([
      FILTER_CHANNELS_LABEL,
      CHANNEL_LIST_WORDS.channels,
      "general",
    ]);
  });
  /** Opens the filter symbol's menu and reads its rows and lines in order. */
  const openFilters = async (label = FILTER_CHANNELS_LABEL) => {
    const button = pressables().find(
      (each) => each.props.accessibilityLabel === label,
    );
    if (!button) throw new Error(`No "${label}" in ${labels().join(", ")}`);
    await act(async () =>
      button.props.onPress({ nativeEvent: { pageX: 380, pageY: 120 } }),
    );
    const menu = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menu",
    );
    // A row is a menu item; the line between groups is an empty view.
    return menu
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" ||
          ((node.type as unknown) === "View" && node.children.length === 0),
      )
      .map((node) =>
        (node.type as unknown) === "Pressable"
          ? (node.props.accessibilityLabel as string)
          : "separator",
      );
  };
  const menuItem = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "menuitem" &&
        node.props.accessibilityLabel === label,
    );

  const filterButton = () =>
    tree!.root
      .findAllByType(IconButton)
      .find((button) => button.props.symbol === "filter")!;

  it("keeps web's three filters under the filter symbol, in web's order and words", async () => {
    state.channels = chapter(9);
    await draw();
    expect(filterButton().props.tone).toBe("plain");
    expect(await openFilters()).toEqual([
      UNREAD_ONLY_LABEL,
      HIDE_MUTED_LABEL,
      "separator",
      FOLD_ALL_LABEL,
    ]);
    expect(menuItem(UNREAD_ONLY_LABEL).props.accessibilityState.checked).toBe(
      false,
    );
  });

  it("gives every row its channel's own menu on a long press (#7833)", async () => {
    await draw();
    const rows = tree!.root.findAll(
      (node) =>
        typeof node.type === "function" &&
        (node.type as { name?: string }).name === "Row" &&
        Array.isArray(node.props.menu),
    );
    expect(
      rows.map((row) => (row.props.menu as { label: string }[])[0]?.label),
    ).toEqual(["Menu of general", "Menu of rides"]);
  });

  it("shows the + for New channel only to who can make one (#7833)", async () => {
    await draw();
    expect(labels()).not.toContain("New channel");
    act(() => tree?.unmount());
    state.permissions = ["channels:create", "channels:manage"];
    await draw();
    await press("New channel");
    expect(state.newChannel).toHaveBeenCalledTimes(1);
  });

  it("keeps Arrange channels out of the filter menu, for the headings' officer rows (#7696, #7899)", async () => {
    state.channels = chapter(9);
    const onArrange = vi.fn();
    await draw(false, null, onArrange);
    expect(await openFilters()).toEqual([
      UNREAD_ONLY_LABEL,
      HIDE_MUTED_LABEL,
      "separator",
      FOLD_ALL_LABEL,
    ]);
    expect(labels()).not.toContain(ARRANGE_CHANNELS_LABEL);
    // A category's heading offers it (`useChannelRowMenus`), for who may.
    expect(state.menuArgs?.onArrange).toBe(onArrange);
  });

  it("turns each filter on and off through the account's saved preferences", async () => {
    state.channels = chapter(9);
    await draw();
    await openFilters();
    await act(async () => menuItem(UNREAD_ONLY_LABEL).props.onPress());
    expect(state.setFilter).toHaveBeenLastCalledWith({ unread_only: true });
    await openFilters();
    await act(async () => menuItem(HIDE_MUTED_LABEL).props.onPress());
    expect(state.setFilter).toHaveBeenLastCalledWith({ hide_muted: true });
  });

  it("wears the chapter's colour and says so while a filter is on, and checks it", async () => {
    state.channels = chapter(9);
    state.filters = { unreadOnly: false, hideMuted: true };
    await draw();
    expect(labels()).not.toContain(FILTER_CHANNELS_LABEL);
    expect(filterButton().props.tone).toBe("on");
    await openFilters(FILTER_CHANNELS_ON_LABEL);
    expect(menuItem(HIDE_MUTED_LABEL).props.accessibilityState.checked).toBe(
      true,
    );
    await act(async () => menuItem(HIDE_MUTED_LABEL).props.onPress());
    expect(state.setFilter).toHaveBeenLastCalledWith({ hide_muted: false });
  });

  it("folds every category from Fold all, and unfolds them once all are folded", async () => {
    state.channels = chapter(9);
    await draw();
    await openFilters();
    await act(async () => menuItem(FOLD_ALL_LABEL).props.onPress());
    expect(state.setCollapsed.mock.calls.map(([call]) => call)).toEqual([
      { sectionKey: "category:k1", collapsed: true },
      { sectionKey: "category:k2", collapsed: true },
      { sectionKey: "category:k3", collapsed: true },
    ]);
    act(() => tree?.unmount());

    state.setCollapsed.mockClear();
    state.collapsed = new Set(["category:k1", "category:k2", "category:k3"]);
    await draw();
    expect((await openFilters()).at(-1)).toBe(UNFOLD_ALL_LABEL);
    await act(async () => menuItem(UNFOLD_ALL_LABEL).props.onPress());
    expect(state.setCollapsed).toHaveBeenCalledTimes(3);
    expect(state.setCollapsed).toHaveBeenCalledWith({
      sectionKey: "category:k1",
      collapsed: false,
    });
  });

  it("unfolds a folded category Hide muted keeps out of sight", async () => {
    // Exec (k3) is folded and all its channels are muted, so Hide muted
    // draws no heading for it; Unfold all still opens it.
    state.channels = chapter(9);
    state.levels = ["ch2", "ch5", "ch8"].map((channel_id) => ({
      channel_id,
      level: "off",
    }));
    state.filters = { unreadOnly: false, hideMuted: true };
    state.collapsed = new Set(["category:k1", "category:k2", "category:k3"]);
    await draw();
    expect(labels()).not.toContain("Exec");
    expect((await openFilters(FILTER_CHANNELS_ON_LABEL)).at(-1)).toBe(
      UNFOLD_ALL_LABEL,
    );
    await act(async () => menuItem(UNFOLD_ALL_LABEL).props.onPress());
    expect(state.setCollapsed).toHaveBeenCalledWith({
      sectionKey: "category:k3",
      collapsed: false,
    });
  });

  it("offers no Fold all with only one heading to fold", async () => {
    await draw();
    expect(await openFilters()).toEqual([UNREAD_ONLY_LABEL, HIDE_MUTED_LABEL]);
  });

  it("says so in the shared toast when a fold or a filter didn't save", async () => {
    await draw();
    // Both writes carry it: a filter's and a fold's (a heading's own too).
    for (const hook of ["filter", "fold"] as const) {
      const onError = state.writeErrors.find(
        (write) => write.hook === hook,
      )?.onError;
      expect(onError, `${hook} write has no onError`).toBeTypeOf("function");
      state.toasts = [];
      onError!();
      expect(state.toasts).toEqual([SIDEBAR_SAVE_FAILED_LINE]);
    }
  });
});
