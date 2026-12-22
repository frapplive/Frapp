import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Conversation = {
  id: string;
  name: string;
  type: string;
  member_ids: string[];
  hidden?: boolean;
};

const state = vi.hoisted(() => ({
  channels: undefined as Conversation[] | undefined,
  channelsError: false,
  latest: [] as {
    channel_id: string;
    created_at: string;
    sender_id: string;
    content: string;
    kind?: string;
    read_status?: string | null;
  }[],
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  pinnedIds: new Set<string>(),
  reopen: vi.fn(),
  refetch: vi.fn(),
  toasts: [] as string[],
  // The conversation this phone last had open (`writeLastChannel`).
  stored: null as string | null,
  // What each row's long press was built with (#7899).
  menuArgs: null as Record<string, unknown> | null,
  menuOmits: [] as { id: string; omit?: readonly string[] }[],
  /** `GET /v1/threads`, for the rows under each group (#5300). */
  threads: [] as unknown[],
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/chat/last-channel", () => ({
  readLastChannel: vi.fn(async () => state.stored),
}));
vi.mock("@repo/hooks", async () => {
  // The threads as the shared rule picks them (#5277), one answer per list
  // as TanStack Query keeps one.
  const { sidebarThreadsByChannel } = await import("@repo/chat-core/threads");
  let seen: {
    threads: unknown[];
    map: ReturnType<typeof sidebarThreadsByChannel>;
  } | null = null;
  const sidebarThreads = (threads: unknown[]) => {
    if (seen?.threads !== threads)
      seen = {
        threads,
        map: sidebarThreadsByChannel(threads as never, Date.now()),
      };
    return seen.map;
  };
  const landing = await vi.importActual<
    typeof import("@repo/hooks/landing-channel")
  >("@repo/hooks/landing-channel");
  const sidebar = await vi.importActual<
    typeof import("@repo/hooks/channel-sidebar")
  >("@repo/hooks/channel-sidebar");
  const badge = await vi.importActual<
    typeof import("@repo/hooks/channel-badge")
  >("@repo/hooks/channel-badge");
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const hide = await vi.importActual<
    typeof import("@repo/hooks/hide-conversation")
  >("@repo/hooks/hide-conversation");
  const reopen = await vi.importActual<
    typeof import("@repo/hooks/use-reopen-conversation")
  >("@repo/hooks/use-reopen-conversation");
  const search = await vi.importActual<typeof import("@repo/hooks/dm-search")>(
    "@repo/hooks/dm-search",
  );
  return {
    ...landing,
    ...sidebar,
    ...badge,
    ...names,
    ...hide,
    ...search,
    useChapterAccent: () => null,
    useViewerUserId: () => "me",
    useActiveChapterId: () => "chapter",
    useChannels: () => ({
      data: state.channels,
      isError: state.channelsError,
      isFetching: false,
      // A server answer worth trying again (`canTryAgain`).
      error: Object.assign(new Error("down"), { status: 503 }),
      refetch: state.refetch,
    }),
    useMemberDisplayNames: () => ({
      byId: { me: "Sam Rivera", u1: "Jordan Ellis", u2: "Ava Stone" },
      nameFor: (id: string) =>
        ({ me: "Sam Rivera", u1: "Jordan Ellis", u2: "Ava Stone" })[id] ?? null,
      avatarFor: () => null,
      avatarTintFor: () => null,
    }),
    useChannelLatestMessages: () => ({ data: state.latest }),
    useChannelUnreadCounts: () => ({ data: state.unread, isError: false }),
    useSidebarPreferences: () => ({ pinnedIds: state.pinnedIds }),
    useSidebarThreads: () => sidebarThreads(state.threads),
    useReopenConversation: reopen.useReopenConversation,
  };
});
// `useReopenConversation` reads it inside `@repo/hooks`, so it is mocked
// where it imports it from.
vi.mock("@repo/hooks/use-chat", () => ({
  useGetOrCreateDm: () => ({ mutateAsync: state.reopen, isPending: false }),
}));
// A row's menu is `useChannelRowMenus`' and its questions
// `useConversationActions`', each checked in its own spec; here only that a
// shown row carries it and a hidden one doesn't.
vi.mock("@/frapp/chat/channel-row-menu", () => ({
  useChannelRowMenus: (args: Record<string, unknown>) => {
    state.menuArgs = args;
    return {
      entriesFor: (
        row: { id: string },
        options?: { omit?: readonly string[] },
      ) => {
        state.menuOmits.push({ id: row.id, omit: options?.omit });
        return [
          { label: `Menu of ${row.id}`, icon: "details", onSelect: () => {} },
        ];
      },
      sectionEntriesFor: () => [],
      newChannel: () => {},
      node: null,
    };
  },
}));
vi.mock("@/frapp/chat/conversation-menu", () => ({
  useConversationActions: () => ({
    name: () => {},
    leave: () => {},
    node: null,
  }),
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));

import { CONVERSATION_READ_STATUS_LABEL } from "@repo/chat-core/channel-preview";
import { unreadAnnouncement } from "@repo/hooks/channel-badge";
import { HIDDEN_CONVERSATIONS_LABEL } from "@repo/hooks/hide-conversation";
import {
  CONVERSATION_MENU_WORDS,
  ERROR_CARD_WORDS,
  MESSAGES_PAGE_WORDS,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import { useRouter } from "expo-router";
import { keepNewMessageDraft } from "@repo/chat-core/first-message";
import { MESSAGES_EMPTY_COPY, NEW_MESSAGE_TITLE } from "@repo/hooks/dm-search";
import { MessagesList, MessagesTab } from "@/frapp/chat/messages-list";
import {
  channelPath,
  channelPinnedPath,
  SHELL_PATHS,
  threadPath,
} from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { expectSettles } from "@/test/settles";

const dm = (id: string, other: string, extra: Partial<Conversation> = {}) => ({
  id,
  name: "",
  type: "DM",
  member_ids: ["me", other],
  ...extra,
});

/**
 * The phone's Messages tab (#6981): the order and the words are the shared
 * rules web's Messages reads (`orderConversations`, `conversationTitle`,
 * `channelPreviewLine`, `conversationReadStatus`); this checks the phone
 * draws them, as `messages-page.spec.tsx` checks web's.
 */
describe("the phone's Messages", () => {
  let tree: ReactTestRenderer | undefined;
  const onOpen = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    state.threads = [];
    state.channels = [
      dm("old", "u1"),
      dm("new", "u2"),
      { id: "general", name: "general", type: "TEXT", member_ids: [] },
    ];
    state.channelsError = false;
    state.latest = [
      {
        channel_id: "old",
        created_at: "2026-12-01T10:00:00Z",
        sender_id: "me",
        content: "See you there",
        read_status: "read",
      },
      {
        channel_id: "new",
        created_at: "2026-12-03T10:00:00Z",
        sender_id: "u2",
        content: "Rides at six",
      },
    ];
    state.unread = [];
    state.pinnedIds = new Set();
    state.toasts = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MessagesList onOpen={onOpen} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const rows = () =>
    tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityRole === "button",
      )
      .map((node) => node.props.accessibilityLabel as string);
  const press = async (start: string) => {
    const node = tree!.root.find(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        typeof each.props.accessibilityLabel === "string" &&
        each.props.accessibilityLabel.startsWith(start),
    );
    await act(async () => node.props.onPress());
  };

  it("lists direct conversations only, newest first, by the other person's name", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).not.toContain("general");
    expect(text.indexOf("Ava Stone")).toBeLessThan(
      text.indexOf("Jordan Ellis"),
    );
    expect(text).toContain("Rides at six");
  });

  it("puts a pinned conversation first", async () => {
    state.pinnedIds = new Set(["old"]);
    await draw();
    const text = screenText(tree!);
    expect(text.indexOf("Jordan Ellis")).toBeLessThan(
      text.indexOf("Ava Stone"),
    );
  });

  it("checks your own last message: two for read, in words for a screen reader", async () => {
    await draw();
    expect(
      tree!.root.findAllByProps({ testID: "read-check-read" }),
    ).toHaveLength(1);
    expect(
      tree!.root.findByProps({ testID: "read-check-read" }).props
        .accessibilityLabel,
    ).toBe(CONVERSATION_READ_STATUS_LABEL.read);
    // Theirs carries none.
    expect(
      tree!.root.findAllByProps({ testID: "read-check-sent" }),
    ).toHaveLength(0);
    expect(rows().find((label) => label.startsWith("Jordan Ellis"))).toContain(
      CONVERSATION_READ_STATUS_LABEL.read,
    );
  });

  it("marks one with something new with a dot, and says so", async () => {
    state.unread = [{ channel_id: "new", unread_count: 2, mention_count: 0 }];
    await draw();
    expect(tree!.root.findAllByProps({ testID: "unread-dot" })).toHaveLength(1);
    expect(rows().find((label) => label.startsWith("Ava Stone"))).toContain(
      unreadAnnouncement({ unreadCount: 2, mentionCount: 0 }, true),
    );
  });

  it("opens a conversation in place", async () => {
    await draw();
    await press("Ava Stone");
    expect(onOpen).toHaveBeenCalledWith("new");
  });

  it("folds hidden conversations at the end, and reopens one from there", async () => {
    state.channels = [dm("new", "u2"), dm("gone", "u1", { hidden: true })];
    state.reopen.mockResolvedValue({ id: "gone" });
    await draw();
    expect(screenText(tree!)).toContain(HIDDEN_CONVERSATIONS_LABEL);
    expect(screenText(tree!)).not.toContain("Jordan Ellis");
    await press(HIDDEN_CONVERSATIONS_LABEL);
    expect(screenText(tree!)).toContain("Jordan Ellis");
    await press("Jordan Ellis");
    expect(state.reopen).toHaveBeenCalledWith({ member_id: "u1" });
    expect(onOpen).toHaveBeenCalledWith("gone");
  });

  it("says so when a hidden conversation didn't reopen", async () => {
    state.channels = [dm("gone", "u1", { hidden: true })];
    state.reopen.mockRejectedValue(new Error("down"));
    await draw();
    await press(HIDDEN_CONVERSATIONS_LABEL);
    await press("Jordan Ellis");
    expect(state.toasts).toEqual([CONVERSATION_MENU_WORDS.reopenFailed]);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("gives each shown conversation its own menu on a long press, and a hidden one none (#7899)", async () => {
    state.channels = [dm("new", "u2"), dm("gone", "u1", { hidden: true })];
    state.menuOmits = [];
    await draw();
    await press(HIDDEN_CONVERSATIONS_LABEL);
    const rowNamed = (start: string) =>
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          typeof node.props.accessibilityLabel === "string" &&
          node.props.accessibilityLabel.startsWith(start),
      );
    expect(rowNamed("Ava Stone").props.onLongPress).toBeTypeOf("function");
    expect(rowNamed("Ava Stone").props.accessibilityActions).toEqual([
      { name: "0", label: "Menu of new" },
    ]);
    expect(rowNamed("Jordan Ellis").props.onLongPress).toBeUndefined();
    // Names and leaves (asking first), and lists its pins, as web's does.
    expect(state.menuArgs).toMatchObject({
      name: expect.any(Function),
      leave: expect.any(Function),
      pinnedMessages: expect.any(Function),
    });
    expect(state.menuOmits.map((each) => each.id)).not.toContain("gone");
    const router = vi.mocked(useRouter)();
    await act(async () =>
      (state.menuArgs!.pinnedMessages as (row: { id: string }) => void)({
        id: "new",
      }),
    );
    expect(vi.mocked(router.push).mock.calls).toEqual([
      [channelPath("new")],
      [channelPinnedPath("new")],
    ]);
  });

  it("says when there are none yet", async () => {
    state.channels = [];
    await draw();
    expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.none);
  });

  it("says when the conversations didn't load, and tries again", async () => {
    state.channels = undefined;
    state.channelsError = true;
    await draw();
    expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.failed);
    await press(ERROR_CARD_WORDS.retry);
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });

  it("says what is loading while the conversations are read", async () => {
    state.channels = undefined;
    await draw();
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === MESSAGES_PAGE_WORDS.loading,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("shows only a hidden conversation's name: no last line, check or dot", async () => {
    state.channels = [dm("gone", "u1", { hidden: true })];
    state.latest = [
      {
        channel_id: "gone",
        created_at: "2026-12-01T10:00:00Z",
        sender_id: "me",
        content: "See you there",
        read_status: "read",
      },
    ];
    state.unread = [{ channel_id: "gone", unread_count: 3, mention_count: 0 }];
    await draw();
    await press(HIDDEN_CONVERSATIONS_LABEL);
    expect(screenText(tree!)).toContain("Jordan Ellis");
    expect(screenText(tree!)).not.toContain("See you there");
    expect(
      tree!.root.findAllByProps({ testID: "read-check-read" }),
    ).toHaveLength(0);
    expect(tree!.root.findAllByProps({ testID: "unread-dot" })).toHaveLength(0);
  });

  it("says when a search matches nothing", async () => {
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field.props.placeholder).toBe(MESSAGES_PAGE_WORDS.search);
    await act(async () => field.props.onChangeText("zzz"));
    expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.noMatch);
    await act(async () => field.props.onChangeText("ava"));
    expect(screenText(tree!)).toContain("Ava Stone");
    expect(screenText(tree!)).not.toContain("Jordan Ellis");
  });

  /** A conversation's threads under it, as Discord's sidebar (#5300, #8210). */
  const thread = (unread: number) => ({
    thread_root_id: "t1",
    channel_id: "new",
    unread_count: unread,
    state: "following",
    last_reply_at: new Date().toISOString(),
    root: {
      id: "t1",
      channel_id: "new",
      sender_id: "u2",
      content: "who has the cooler",
      kind: "text",
      created_at: new Date().toISOString(),
    },
  });

  it("lists a conversation's threads under it, and opens one over its conversation", async () => {
    state.threads = [thread(1)];
    await draw();
    expect(rows()).toEqual([
      "Ava Stone, Rides at six",
      "Thread: who has the cooler, in Ava Stone, 1 new",
      "Jordan Ellis, Read, See you there",
    ]);
    const router = vi.mocked(useRouter)();
    await press("Thread: who has the cooler");
    expect(vi.mocked(router.push).mock.calls).toEqual([
      [channelPath("new")],
      [threadPath("new", "t1")],
    ]);
  });

  it("lists no threads under search results", async () => {
    state.threads = [thread(0)];
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    await act(async () => field.props.onChangeText("ava"));
    expect(rows().some((label) => label.startsWith("Thread:"))).toBe(false);
  });
});

/**
 * The pencil (#6989, step 4e2): the header's way to New message, which says
 * when a message started earlier is still kept, and the empty list's one
 * action. Words from the shared constants, as web's `messages-page.spec`.
 */
describe("the phone's Messages starts a new message", () => {
  let tree: ReactTestRenderer | undefined;
  const router = vi.mocked(useRouter)();
  beforeEach(() => {
    vi.clearAllMocks();
    state.channels = [];
    state.channelsError = false;
    state.latest = [];
    state.unread = [];
    state.pinnedIds = new Set();
    keepNewMessageDraft("me", "chapter", { to: [], text: "" });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    keepNewMessageDraft("me", "chapter", { to: [], text: "" });
  });
  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MessagesTab />
        </FrappUi>,
      );
    });
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === label,
    );
  /** The header's pencil: a button, where the empty list's action is a link. */
  const pencil = (label: string) =>
    labelled(label).filter((node) => node.props.accessibilityRole === "button");

  it("opens New message from the pencil in its header", async () => {
    await draw();
    const [button] = pencil(NEW_MESSAGE_TITLE);
    expect(button).toBeDefined();
    expect(pencil(NEW_MESSAGE_WORDS.draftKept)).toHaveLength(0);
    await act(async () => button!.props.onPress());
    expect(router.push).toHaveBeenCalledWith(SHELL_PATHS.newMessage);
  });

  it("says on the pencil when a draft is kept, and stops once it is let go", async () => {
    await draw();
    await act(async () =>
      keepNewMessageDraft("me", "chapter", { to: ["u1"], text: "" }),
    );
    expect(pencil(NEW_MESSAGE_WORDS.draftKept)).toHaveLength(1);
    expect(pencil(NEW_MESSAGE_TITLE)).toHaveLength(0);
    await act(async () =>
      keepNewMessageDraft("me", "chapter", { to: [], text: "" }),
    );
    expect(pencil(NEW_MESSAGE_WORDS.draftKept)).toHaveLength(0);
    expect(pencil(NEW_MESSAGE_TITLE)).toHaveLength(1);
  });

  it("offers New message where the list is empty, and not on a search that matched nothing", async () => {
    await draw();
    expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.none);
    const [action] = labelled(MESSAGES_EMPTY_COPY.action).filter(
      (node) => node.props.accessibilityRole === "link",
    );
    expect(action).toBeDefined();
    await act(async () => action!.props.onPress());
    expect(router.push).toHaveBeenCalledWith(SHELL_PATHS.newMessage);
    act(() => tree?.unmount());

    state.channels = [dm("old", "u1")];
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    await act(async () => field.props.onChangeText("zzz"));
    expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.noMatch);
    expect(
      labelled(MESSAGES_EMPTY_COPY.action).filter(
        (node) => node.props.accessibilityRole === "link",
      ),
    ).toHaveLength(0);
  });
});

type Pan = {
  config: Record<string, unknown>;
  handlers: Record<string, (...args: unknown[]) => void>;
};

/**
 * The tab's swipe left to the last conversation (#7161), as the Chat tab's
 * (#7155, `swipe-to-last.spec.tsx`): the same conversation, the rows'
 * spoken action, the swipe guard, and the search field left to its drag.
 */
describe("the phone's Messages swipes back to the last conversation", () => {
  let tree: ReactTestRenderer | undefined;
  const router = vi.mocked(useRouter)();
  beforeEach(() => {
    vi.clearAllMocks();
    state.channels = [dm("dm-1", "u1"), dm("dm-2", "u2")];
    state.channelsError = false;
    state.latest = [];
    state.unread = [];
    state.pinnedIds = new Set();
    state.stored = "dm-2";
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    state.stored = null;
  });
  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MessagesTab />
        </FrappUi>,
      );
    });
    // The stored conversation is read when the tab comes into view.
    await act(async () => {
      await Promise.resolve();
    });
  };
  const pan = () =>
    tree!.root.findByType("GestureDetector" as never).props.gesture as Pan;
  const rowOf = (name: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith(name),
    );
  const resumed = (channelId: string) =>
    channelPath(channelId, undefined, { resume: true, landing: false });

  it("goes quiet once drawn with conversations, one of them unread (#8114)", () => {
    state.unread = [{ channel_id: "dm-1", unread_count: 2, mention_count: 1 }];
    return expectSettles(
      <FrappUi>
        <MessagesTab />
      </FrappUi>,
    );
  });

  it("opens the last conversation at the member's place on a swipe left", async () => {
    await draw();
    expect(pan().config.enabled).toBe(true);
    const { handlers } = pan();
    act(() => {
      handlers.onBegin?.({});
      handlers.onStart?.({});
      handlers.onEnd?.({ translationX: -120, velocityX: 0 }, true);
      // The row the slide started on is released after the pan, on device.
      rowOf("Jordan Ellis").props.onPress();
      handlers.onFinalize?.({}, true);
    });
    expect(vi.mocked(router.push).mock.calls).toEqual([[resumed("dm-2")]]);
  });

  it("offers the swipe on every row as Return to, for a screen reader", async () => {
    await draw();
    const row = rowOf("Jordan Ellis");
    // After its menu's own rows (#7899).
    expect(row.props.accessibilityActions.at(-1)).toEqual({
      name: "return-to",
      label: "Return to Ava Stone",
    });
    await act(async () =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "return-to" },
      }),
    );
    expect(vi.mocked(router.push).mock.calls).toEqual([[resumed("dm-2")]]);
  });

  it("is off with nothing to bring back, and a row then offers no action", async () => {
    state.stored = null;
    await draw();
    expect(pan().config.enabled).toBe(false);
    expect(
      (
        rowOf("Jordan Ellis").props.accessibilityActions as { name: string }[]
      ).map((action) => action.name),
    ).not.toContain("return-to");
  });

  it("pauses while the search field has focus, so a drag there moves the caret", async () => {
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    await act(async () => field.props.onFocus());
    expect(pan().config.enabled).toBe(false);
    await act(async () => field.props.onBlur());
    expect(pan().config.enabled).toBe(true);
  });

  it("still opens a row on a plain tap", async () => {
    await draw();
    await act(async () => rowOf("Jordan Ellis").props.onPress());
    expect(vi.mocked(router.push).mock.calls).toEqual([[channelPath("dm-1")]]);
  });
});
