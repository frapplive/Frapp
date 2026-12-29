import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  toasts: [] as string[],
  newChannel: vi.fn(),
  menuArgs: null as { onArrange?: () => void } | null,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () =>
  (await import("@/test/chat-list-fakes")).channelListHooks(),
);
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
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));

import {
  ARRANGE_CHANNELS_LABEL,
  FOLD_ALL_LABEL,
  HIDE_MUTED_LABEL,
  SIDEBAR_SAVE_FAILED_LINE,
  UNFOLD_ALL_LABEL,
  UNREAD_ONLY_LABEL,
} from "@repo/hooks";
import {
  sharedConversationFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  BETWEEN_WORDS,
  CHANNEL_LIST_WORDS,
  showAllLabel,
} from "@repo/validation";
import {
  KeptShellContextProvider,
  keptShellFrom,
  type KeptShell,
} from "@repo/hooks/kept-shell";
import { HomePlacesProvider } from "@repo/hooks/home-places";
import { useRouter } from "expo-router";
import { useChannelList } from "@/frapp/chat/channel-list";
import { channelPath, threadPath } from "@/frapp/shell/places";
import { Symbol } from "@repo/ui/phone/symbol";
import { ShownWord } from "@repo/ui/phone/view-word";
import { emojiImageUrl } from "@/test/emoji";
import { FrappUi } from "@/frapp/ui/provider";
import {
  chatList,
  fakeChannel as channel,
  resetChatList,
  type FakeChannel,
} from "@/test/chat-list-fakes";
import { screenText } from "@/test/screen-text";

/** The list with its word over it, as Chat's title row and page hold them. */
function ChannelList(props: Parameters<typeof useChannelList>[0]) {
  const { word, list } = useChannelList(props);
  return (
    <>
      {word}
      {list}
    </>
  );
}

const ALL_SHOWN = `${CHANNEL_LIST_WORDS.list}, ${CHANNEL_LIST_WORDS.everything}`;
const NO_MUTED_SHOWN = `${CHANNEL_LIST_WORDS.list}, ${CHANNEL_LIST_WORDS.notMuted}`;
const UNREAD_SHOWN = `${CHANNEL_LIST_WORDS.list}, ${CHANNEL_LIST_WORDS.unread}`;

/** A chapter's channel list at a size: `count` channels in three categories. */
function chapter(count: number): FakeChannel[] {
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
    resetChatList();
    state.toasts = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (
    returnTo: { label: string; onSelect: () => void } | null = null,
    onArrange?: () => void,
    kept: KeptShell | null = null,
  ) => {
    await act(async () => {
      tree = create(
        <KeptShellContextProvider value={kept}>
          <FrappUi>
            <ChannelList
              onOpen={onOpen}
              onArrange={onArrange}
              returnTo={returnTo}
            />
          </FrappUi>
        </KeptShellContextProvider>,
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

  describe("the conversations between chapters", () => {
    const shared = () =>
      sharedListFixture([
        sharedConversationFixture("s-presidents", { name: "presidents" }),
        sharedConversationFixture("s-announcements", {
          type: "COUNCIL_ANNOUNCEMENTS",
          job: null,
          name: "announcements",
          officers: 34,
        }),
      ]);

    it("stand last, under the council's name, each with who is in it", async () => {
      chatList.shared = shared();
      await draw();
      const lines = screenText(tree!).split("\n");
      expect(lines.indexOf("State IFC")).toBeGreaterThan(
        lines.indexOf("rides"),
      );
      expect(lines.slice(lines.indexOf("State IFC") + 1)).toEqual([
        "presidents",
        "17 presidents",
        "announcements",
        "34 officers",
      ]);
      await press("presidents, 17 presidents");
      expect(onOpen).toHaveBeenCalledWith("s-presidents");
    });

    it("stand under With the chapters in the council's own Chat", async () => {
      chatList.shared = shared();
      chatList.council = true;
      await draw();
      const lines = screenText(tree!).split("\n");
      expect(lines).toContain(BETWEEN_WORDS.withChapters);
      expect(lines).not.toContain("State IFC");
    });

    it("preview a new message by its sender, whom no roster here names", async () => {
      chatList.shared = sharedListFixture([
        sharedConversationFixture("s-presidents", {
          name: "presidents",
          unread: {
            channel_id: "s-presidents",
            unread_count: 1,
            mention_count: 0,
            last_read_at: null,
            first_unread_at: "2026-12-15T17:00:00Z",
          },
          latest: {
            channel_id: "s-presidents",
            sender_id: "kai",
            sender_name: "Kai Brooks",
            author_name: "Kai Brooks",
            kind: "text",
            content: "Dates by Friday",
          } as never,
        }),
      ]);
      await draw();
      const said = screenText(tree!);
      expect(said).toContain("Kai: Dates by Friday");
      expect(said).not.toContain("17 presidents");
    });

    it("are drawn though the chapter has no channel of its own to show", async () => {
      chatList.channels = [];
      chatList.shared = shared();
      await draw();
      expect(screenText(tree!)).toContain("17 presidents");
    });
  });

  it("draws a chapter on day one: two channels under one heading", async () => {
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_LIST_WORDS.channels);
    expect(labels()).toEqual([
      ALL_SHOWN,
      CHANNEL_LIST_WORDS.channels,
      "general",
      "rides",
    ]);
    await press("rides");
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("heads its sections from the kept copy while the categories are out (#8691)", async () => {
    chatList.channels = [channel("a", "announcements", "k1")];
    chatList.categories = undefined;
    await draw(
      null,
      undefined,
      keptShellFrom(
        (part) =>
          part === "categories"
            ? [{ id: "k1", name: "Committees", display_order: 0 }]
            : undefined,
        null,
      ),
    );
    expect(labels()).toContain("Committees");
    expect(labels()).not.toContain(CHANNEL_LIST_WORDS.channels);
  });

  it("waits for its headings on a first visit, but not once they failed (#7607)", async () => {
    chatList.channels = [channel("a", "announcements")];
    chatList.categories = undefined;
    await draw();
    expect(labels()).not.toContain("announcements");
    chatList.categoriesFailed = true;
    await draw();
    expect(labels()).toContain("announcements");
  });

  it("draws only its bars while the sections over it are coming on a first visit (#8784)", async () => {
    chatList.channels = [channel("a", "announcements")];
    const list = (waiting: boolean) => (
      <HomePlacesProvider
        value={{ held: {}, settled: vi.fn(), waiting, landed: vi.fn() }}
      >
        <FrappUi>
          <ChannelList onOpen={onOpen} />
        </FrappUi>
      </HomePlacesProvider>
    );
    await act(async () => {
      tree = create(list(true));
    });
    // The word is the page's own, so it is there throughout.
    expect(labels()).toEqual([ALL_SHOWN]);
    await act(async () => tree!.update(list(false)));
    expect(labels()).toContain("announcements");
  });

  it("says when it can be drawn, so the sections over it land with it (#8784)", async () => {
    const landed = vi.fn();
    const list = () => (
      <HomePlacesProvider
        value={{ held: {}, settled: vi.fn(), waiting: true, landed }}
      >
        <FrappUi>
          <ChannelList onOpen={onOpen} />
        </FrappUi>
      </HomePlacesProvider>
    );
    chatList.channels = undefined;
    await act(async () => {
      tree = create(list());
    });
    expect(landed).not.toHaveBeenCalled();
    chatList.channels = [channel("a", "announcements")];
    await act(async () => tree!.update(list()));
    expect(landed).toHaveBeenCalledExactlyOnceWith("channels");
  });

  it("offers the swipe back to the last conversation on every row, to a screen reader (#7155)", async () => {
    const onSelect = vi.fn();
    await draw({ label: "Return to #rides", onSelect });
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

  it("draws an emoji in a channel's name as its Noto image, and names the row with the characters", async () => {
    chatList.channels = [channel("a", "🎉-socials")];
    await draw();
    expect(
      tree!.root
        .findAllByType("ExpoImage" as never)
        .map((image) => image.props.source),
    ).toEqual([emojiImageUrl("🎉")]);
    expect(labels()).toContain("🎉-socials");
  });

  it("draws every channel of a member's 9 and an exec's 61, by category", async () => {
    chatList.channels = chapter(9);
    await draw();
    expect(
      labels().filter((label) => label.startsWith("channel-")),
    ).toHaveLength(9);
    expect(labels().slice(0, 2)).toEqual([ALL_SHOWN, "Chapter"]);
    act(() => tree?.unmount());

    chatList.channels = chapter(61);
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
      dots: rowView.findAll((node) => node.props.testID === "unread.dot")
        .length,
      count:
        rowView
          .findAll((node) => node.props.testID === "unread.count")
          .map((node) => screenTextOf(node))[0] ?? null,
    };
  };
  const screenTextOf = (node: ReactTestInstance) =>
    node
      .findAll((each) => (each.type as unknown) === "Text")
      .map((each) => each.children.join(""))
      .join("");

  it("marks what is new with a dot, and only what addresses the member with a count", async () => {
    chatList.unread = [
      { channel_id: "a", unread_count: 3, mention_count: 0 },
      { channel_id: "b", unread_count: 5, mention_count: 2 },
    ];
    await draw();
    expect(marksOf("general")).toEqual({ dots: 1, count: null });
    expect(marksOf("rides")).toEqual({ dots: 0, count: "2" });
  });

  const last = (channel_id: string, content: string) => ({
    channel_id,
    message_id: `m-${channel_id}`,
    sender_id: "u1",
    author_name: null,
    content,
    kind: "text",
    payload: null,
    attachment_count: 0,
    created_at: new Date(Date.now() - 86_400_000).toISOString(),
  });

  it("says the last thing in a channel with something new, and only there", async () => {
    chatList.unread = [{ channel_id: "a", unread_count: 3, mention_count: 0 }];
    chatList.latest = [last("a", "who has the tent"), last("b", "van is full")];
    await draw();
    const drawn = screenText(tree!);
    expect(drawn).toContain("Sam: who has the tent");
    expect(drawn).toContain("Yesterday");
    expect(drawn).not.toContain("van is full");
    expect(labels()).toContain(
      "general, 3 unread messages, Sam: who has the tent",
    );
    expect(marksOf("general")).toEqual({ dots: 1, count: null });
  });

  it("marks what is for some, what is read only, and what is muted", async () => {
    chatList.channels = [
      channel("a", "general"),
      { ...channel("b", "exec"), type: "ROLE_GATED" },
      { ...channel("c", "announcements"), is_read_only: true },
    ];
    chatList.levels = [{ channel_id: "a", level: "off" }];
    await draw();
    const symbols = tree!.root
      .findAllByType(Symbol)
      .map((node) => node.props.name as string);
    expect(symbols).toEqual(
      expect.arrayContaining(["lock", "announcement", "notificationsOff"]),
    );
    expect(symbols.filter((name) => name === "notificationsOff")).toHaveLength(
      1,
    );
  });

  it("names its unread rows for the unread pills (#7872)", async () => {
    chatList.unread = [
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
    chatList.unread = [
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
    chatList.unread = [{ channel_id: "a", unread_count: 3, mention_count: 0 }];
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
    chatList.pinned = new Set(["a"]);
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
    chatList.unread = undefined as never;
    await draw();
    expect(labels()).toEqual([
      ALL_SHOWN,
      CHANNEL_LIST_WORDS.channels,
      "general",
      "rides",
    ]);
    expect(marksOf("general")).toEqual({ dots: 0, count: null });
    expect(marksOf("rides")).toEqual({ dots: 0, count: null });
  });

  it("folds a category from its heading, and keeps what is unread in it", async () => {
    chatList.channels = chapter(6);
    chatList.collapsed = new Set(["category:k1"]);
    chatList.unread = [
      { channel_id: "ch3", unread_count: 1, mention_count: 0 },
    ];
    await draw();
    const names = labels();
    // ch0 and ch3 are in k1; only the unread one shows while it is folded.
    expect(names.some((label) => label.startsWith("channel-3"))).toBe(true);
    expect(names).not.toContain("channel-0");
    await press("Chapter");
    expect(chatList.setCollapsed).toHaveBeenCalledWith({
      sectionKey: "category:k1",
      collapsed: false,
    });
  });

  it("keeps only the headings with something new on Unread only, and ends with the way back", async () => {
    chatList.channels = chapter(9);
    chatList.filters = { unreadOnly: true, hideMuted: false };
    chatList.unread = [
      { channel_id: "ch4", unread_count: 1, mention_count: 0 },
    ];
    await draw();
    expect(
      labels().filter((label) => label.startsWith("channel-")),
    ).toHaveLength(1);
    // ch4 is in the second category, so the other two have nothing to head.
    expect(labels()).toContain("Events");
    expect(labels()).not.toContain("Chapter");
    expect(labels()[0]).toBe(UNREAD_SHOWN);
    await press(showAllLabel(9));
    expect(chatList.setFilter).toHaveBeenCalledWith({ unread_only: false });
  });

  /** Threads under their channel, as Discord lists them (#5277, #8210). */
  const thread = (
    channelId: string,
    words: string,
    extra: Record<string, unknown> = {},
  ) => ({
    thread_root_id: `t-${channelId}`,
    channel_id: channelId,
    unread_count: 0,
    state: "following",
    last_reply_at: new Date().toISOString(),
    root: {
      id: `t-${channelId}`,
      channel_id: channelId,
      sender_id: "u1",
      content: words,
      kind: "text",
      created_at: new Date().toISOString(),
    },
    ...extra,
  });

  it("lists a channel's threads under it, and opens one over its channel", async () => {
    chatList.threads = [
      thread("b", "who's driving", { unread_count: 2 }),
      thread("a", "dues are due", { state: "muted" }),
    ];
    await draw();
    expect(labels().slice(2)).toEqual([
      "general",
      "Thread: dues are due, in #general, muted",
      "rides",
      "Thread: who's driving, in #rides, 2 new",
    ]);
    const router = vi.mocked(useRouter)();
    await press("Thread: who's driving, in #rides, 2 new");
    expect(vi.mocked(router.push).mock.calls).toEqual([
      [channelPath("b")],
      [threadPath("b", "t-b")],
    ]);
  });

  it("points the unread pills at a channel whose only news is a thread's", async () => {
    chatList.threads = [thread("b", "who's driving", { unread_count: 1 })];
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
      { key: "row:b", addressed: false },
    ]);
  });

  it("keeps a channel whose thread has new replies on Unread only", async () => {
    chatList.filters = { unreadOnly: true, hideMuted: false };
    chatList.threads = [thread("b", "who's driving", { unread_count: 1 })];
    await draw();
    expect(labels()).toContain("rides");
    expect(labels()).not.toContain("general");
  });

  it("says so when the channels didn't load, with a way to try again", async () => {
    chatList.channels = undefined;
    chatList.channelsError = true;
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_LIST_WORDS.failed);
  });

  it("says when a chapter has no channels yet", async () => {
    chatList.channels = [];
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_LIST_WORDS.none);
  });

  it("leaves direct and hidden conversations to Messages", async () => {
    chatList.channels = [
      channel("a", "general"),
      { ...channel("d", "dm-x-y"), type: "DM" },
      { ...channel("h", "old"), hidden: true },
    ];
    await draw();
    expect(labels()).toEqual([
      ALL_SHOWN,
      CHANNEL_LIST_WORDS.channels,
      "general",
    ]);
  });
  /** Opens the filter symbol's menu and reads its rows and lines in order. */
  const openFilters = async (label = ALL_SHOWN) => {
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

  it("keeps web's three filters under the word, in web's order and words", async () => {
    chatList.channels = chapter(9);
    await draw();
    expect(tree!.root.findByType(ShownWord).props.lit).toBe(false);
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

  it("ends its menu with New channel only for who can make one (#7833)", async () => {
    await draw();
    expect(await openFilters()).not.toContain("New channel");
    act(() => tree?.unmount());
    chatList.permissions = ["channels:create", "channels:manage"];
    await draw();
    expect((await openFilters()).at(-1)).toBe("New channel");
    await act(async () => menuItem("New channel").props.onPress());
    expect(state.newChannel).toHaveBeenCalledTimes(1);
  });

  it("keeps Arrange channels out of the filter menu, for the headings' officer rows (#7696, #7899)", async () => {
    chatList.channels = chapter(9);
    const onArrange = vi.fn();
    await draw(null, onArrange);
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
    chatList.channels = chapter(9);
    await draw();
    await openFilters();
    await act(async () => menuItem(UNREAD_ONLY_LABEL).props.onPress());
    expect(chatList.setFilter).toHaveBeenLastCalledWith({ unread_only: true });
    await openFilters();
    await act(async () => menuItem(HIDE_MUTED_LABEL).props.onPress());
    expect(chatList.setFilter).toHaveBeenLastCalledWith({ hide_muted: true });
  });

  it("wears the chapter's colour and says so while a filter is on, and checks it", async () => {
    chatList.channels = chapter(9);
    chatList.filters = { unreadOnly: false, hideMuted: true };
    await draw();
    expect(labels()).not.toContain(ALL_SHOWN);
    expect(tree!.root.findByType(ShownWord).props.lit).toBe(true);
    await openFilters(NO_MUTED_SHOWN);
    expect(menuItem(HIDE_MUTED_LABEL).props.accessibilityState.checked).toBe(
      true,
    );
    await act(async () => menuItem(HIDE_MUTED_LABEL).props.onPress());
    expect(chatList.setFilter).toHaveBeenLastCalledWith({ hide_muted: false });
  });

  it("folds every category from Fold all, and unfolds them once all are folded", async () => {
    chatList.channels = chapter(9);
    await draw();
    await openFilters();
    await act(async () => menuItem(FOLD_ALL_LABEL).props.onPress());
    expect(chatList.setCollapsed.mock.calls.map(([call]) => call)).toEqual([
      { sectionKey: "category:k1", collapsed: true },
      { sectionKey: "category:k2", collapsed: true },
      { sectionKey: "category:k3", collapsed: true },
    ]);
    act(() => tree?.unmount());

    chatList.setCollapsed.mockClear();
    chatList.collapsed = new Set(["category:k1", "category:k2", "category:k3"]);
    await draw();
    expect((await openFilters()).at(-1)).toBe(UNFOLD_ALL_LABEL);
    await act(async () => menuItem(UNFOLD_ALL_LABEL).props.onPress());
    expect(chatList.setCollapsed).toHaveBeenCalledTimes(3);
    expect(chatList.setCollapsed).toHaveBeenCalledWith({
      sectionKey: "category:k1",
      collapsed: false,
    });
  });

  it("unfolds a folded category Hide muted keeps out of sight", async () => {
    // Exec (k3) is folded and all its channels are muted, so Hide muted
    // draws no heading for it; Unfold all still opens it.
    chatList.channels = chapter(9);
    chatList.levels = ["ch2", "ch5", "ch8"].map((channel_id) => ({
      channel_id,
      level: "off",
    }));
    chatList.filters = { unreadOnly: false, hideMuted: true };
    chatList.collapsed = new Set(["category:k1", "category:k2", "category:k3"]);
    await draw();
    expect(labels()).not.toContain("Exec");
    expect((await openFilters(NO_MUTED_SHOWN)).at(-1)).toBe(UNFOLD_ALL_LABEL);
    await act(async () => menuItem(UNFOLD_ALL_LABEL).props.onPress());
    expect(chatList.setCollapsed).toHaveBeenCalledWith({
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
      const onError = chatList.writeErrors.find(
        (write) => write.hook === hook,
      )?.onError;
      expect(onError, `${hook} write has no onError`).toBeTypeOf("function");
      state.toasts = [];
      onError!();
      expect(state.toasts).toEqual([SIDEBAR_SAVE_FAILED_LINE]);
    }
  });
});
