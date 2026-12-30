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
  coming: false,
  latest: [] as {
    channel_id: string;
    created_at: string;
    sender_id: string;
    content: string;
    author_name?: string;
    kind?: string;
    read_status?: string | null;
  }[],
  unreadError: false,
  readUnread: vi.fn(),
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  pinnedIds: new Set<string>(),
  reopen: vi.fn(),
  refetch: vi.fn(),
  toasts: [] as string[],
  // What each row's long press was built with (#7899).
  menuArgs: null as Record<string, unknown> | null,
  menuOmits: [] as { id: string; omit?: readonly string[] }[],
  /** `GET /v1/threads`, for the rows under each group (#5300). */
  threads: [] as unknown[],
  /** What the list between chapters holds beside the conversations. */
  requests: { received: [] as object[], sent: [] as object[] },
}));

const memberDisplayNames = vi.hoisted(() => () => ({
  byId: { me: "Sam Rivera", u1: "Jordan Ellis", u2: "Ava Stone" },
  nameFor: (id: string) =>
    ({ me: "Sam Rivera", u1: "Jordan Ellis", u2: "Ava Stone" })[id] ?? null,
  avatarFor: () => null,
  avatarTintFor: () => null,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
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
    useAllChannels: () => ({
      data: state.channels,
      isError: state.channelsError,
      coming: state.coming,
      isFetching: false,
      // A server answer worth trying again (`canTryAgain`).
      error: Object.assign(new Error("down"), { status: 503 }),
      refetch: state.refetch,
    }),
    useMemberDisplayNames: memberDisplayNames,
    useAllLatest: () => ({ data: state.latest }),
    useAllUnread: () => ({
      data: state.unread,
      isError: state.unreadError,
      refetch: state.readUnread,
    }),
    useSidebarPreferences: () => ({ pinnedIds: state.pinnedIds }),
    useSidebarThreads: () => sidebarThreads(state.threads),
    useReopenConversation: reopen.useReopenConversation,
  };
});
// What `useConversationFace` reads, mocked where each one lives.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMemberDisplayNames: memberDisplayNames,
}));
// `useReopenConversation` reads it inside `@repo/hooks`, so it is mocked
// where it imports it from.
vi.mock("@repo/hooks/use-chat", () => ({
  useGetOrCreateDm: () => ({ mutateAsync: state.reopen, isPending: false }),
}));
// Nobody at another chapter to message (`noOtherChapters`).
vi.mock("@repo/hooks/other-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(
    await import("@repo/hooks/shared-conversation-fixtures")
  ).noOtherChapters(),
}));
vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSharedConversations: () => ({
    data: { direct: [], councils: [], requests: state.requests },
  }),
}));
// What the page's word counts, from the unread rows (its own spec).
vi.mock("@repo/hooks/tab-counts", () => ({
  useChatTabCounts: () => ({ pings: 0, conversations: state.unread.length }),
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
    report: () => {},
    node: null,
  }),
}));
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));

import { CONVERSATION_READ_STATUS_LABEL } from "@repo/chat-core/channel-preview";
import {
  directFixture,
  receivedRequestFixture,
  sentRequestFixture,
  sharedGroupFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import { unreadAnnouncement } from "@repo/hooks/channel-badge";
import { HIDDEN_CONVERSATIONS_LABEL } from "@repo/hooks/hide-conversation";
import {
  BETWEEN_WORDS,
  CONVERSATION_MENU_WORDS,
  ERROR_CARD_WORDS,
  MESSAGES_PAGE_WORDS,
  NEW_MESSAGE_WORDS,
  EMPTY_PLACES,
  NEW_ACTION_LABELS,
  REQUESTS_ALL,
} from "@repo/validation";
import { useRouter } from "expo-router";
import { keepNewMessageDraft } from "@repo/chat-core/first-message";
import { NEW_MESSAGE_TITLE } from "@repo/hooks/dm-search";
import { MessagesList, MessagesScreen } from "@/frapp/chat/messages-list";
import {
  channelPath,
  channelPinnedPath,
  SHELL_PATHS,
  threadPath,
} from "@/frapp/shell/places";
import type { BarSearch } from "@repo/ui/phone/bar-middle";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { ViewWord } from "@repo/ui/phone/view-word";
import { pressNames } from "@/test/press-names";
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
 * The phone's Messages (#6981): the order and the words are the shared
 * rules web's Messages reads (`orderConversations`, `conversationTitle`,
 * `channelPreviewLine`, `conversationReadStatus`); this checks the phone
 * draws them, as `messages-page.spec.tsx` checks web's.
 */
describe("the phone's Messages", () => {
  let tree: ReactTestRenderer | undefined;
  const onOpen = vi.fn();
  const onRequest = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    state.requests = { received: [], sent: [] };
    state.threads = [];
    state.channels = [
      dm("old", "u1"),
      dm("new", "u2"),
      { id: "general", name: "general", type: "TEXT", member_ids: [] },
    ];
    state.channelsError = false;
    state.coming = false;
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

  const clearSearch = vi.fn();
  const draw = async (
    search = "",
    view: "everyone" | "unread" = "everyone",
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MessagesList
            search={search}
            onClearSearch={clearSearch}
            view={view}
            onOpen={onOpen}
            onRequest={onRequest}
          />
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

  it("checks your own last message, never theirs: two for read, in words for a screen reader", async () => {
    await draw();
    expect(
      tree!.root.findAllByProps({ testID: "read-mark.mark" }),
    ).toHaveLength(1);
    expect(
      tree!.root.findByProps({ testID: "read-mark.mark" }).props
        .accessibilityLabel,
    ).toBe(CONVERSATION_READ_STATUS_LABEL.read);
    expect(rows().find((label) => label.startsWith("Jordan Ellis"))).toContain(
      CONVERSATION_READ_STATUS_LABEL.read,
    );
  });

  it("lists someone at another chapter among them by time, with their letters", async () => {
    const latest = {
      channel_id: "sdm",
      created_at: "2026-12-02T10:00:00Z",
      sender_id: "kai",
      content: "Dates by Friday",
    };
    state.channels = [
      ...state.channels!,
      { ...directFixture("sdm"), name: "Kai Reyes" } as never,
    ];
    state.latest.push(latest);
    state.unread = [{ channel_id: "sdm", unread_count: 1, mention_count: 0 }];
    await draw();
    const text = screenText(tree!);
    expect(text.indexOf("Ava Stone")).toBeLessThan(text.indexOf("Kai Reyes"));
    expect(text.indexOf("Kai Reyes")).toBeLessThan(
      text.indexOf("Jordan Ellis"),
    );
    // As from one person: their words, with no name before them.
    expect(text.split("\n")).toEqual(
      expect.arrayContaining(["ΔΝΡ", "Dates by Friday"]),
    );
    expect(rows().find((label) => label.startsWith("Kai Reyes"))).toContain(
      "Delta Nu Rho",
    );
    await press("Kai Reyes");
    expect(onOpen).toHaveBeenCalledWith("sdm");
  });

  it("lists a group between chapters by its people, saying who wrote last, and finds it by anyone in it", async () => {
    state.channels = [
      ...state.channels!,
      { ...sharedGroupFixture("g1", { name: null }), name: "" } as never,
    ];
    state.latest.push({
      channel_id: "g1",
      created_at: "2026-12-04T10:00:00Z",
      sender_id: "kai",
      author_name: "Kai Reyes",
      content: "we can do the 16th",
    });
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines).toContain("Kai Reyes, Reid Miller");
    expect(lines).toContain("Kai: we can do the 16th");
    expect(lines.indexOf("Kai Reyes, Reid Miller")).toBeLessThan(
      lines.indexOf("Ava Stone"),
    );
    act(() => tree!.unmount());

    state.channels = state.channels.map((channel) =>
      channel.id === "g1" ? { ...channel, name: "Mixer plan" } : channel,
    );
    await draw("reid");
    expect(screenText(tree!)).toContain("Mixer plan");
    expect(screenText(tree!)).not.toContain("Ava Stone");
  });

  it("marks one with something new with a dot, and says so", async () => {
    state.unread = [{ channel_id: "new", unread_count: 2, mention_count: 0 }];
    await draw();
    expect(tree!.root.findAllByProps({ testID: "unread.dot" })).toHaveLength(1);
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

  describe("requests between chapters", () => {
    const REID = { user_id: "reid", name: "Reid Quintero", avatar_url: null };
    const fromKai = receivedRequestFixture("q1");
    const fromReid = receivedRequestFixture("q2", {
      person: { ...REID, title: "Social chair" },
    });
    const toKai = sentRequestFixture("q3", {
      content: "Can we split the bus?",
      sent_at: "2026-12-02T10:00:00Z",
    });

    it("stand behind one row over the list, counted, with who sent the newest", async () => {
      state.requests = { received: [fromKai, fromReid], sent: [] };
      await draw();
      expect(rows()[0]).toBe(BETWEEN_WORDS.requestsCounted("2"));
      const lines = screenText(tree!).split("\n");
      expect(lines.indexOf(BETWEEN_WORDS.requests)).toBeLessThan(
        lines.indexOf("Ava Stone"),
      );
      expect(lines).toContain("2");
      // Too small to wear a chapter's letters.
      expect(lines).not.toContain("ΔΝΡ");
      // Nor what they wrote, before they are looked at.
      expect(lines).not.toContain(fromKai.content);
      await press(BETWEEN_WORDS.requests);
      expect(onRequest).toHaveBeenCalledWith(REQUESTS_ALL);
      expect(pressNames(tree!.root)).toContain("Requests");
    });

    it("have no row when none waits", async () => {
      await draw();
      expect(screenText(tree!)).not.toContain(BETWEEN_WORDS.requests);
    });

    it("stand under Unread while one hasn't been looked at, and count them all", async () => {
      const opened = { ...fromKai, id: "q2", opened: true };
      state.requests = { received: [opened, fromKai], sent: [toKai] };
      state.unread = [];
      await draw("", "unread");
      expect(rows()).toEqual([BETWEEN_WORDS.requestsCounted("2")]);
      expect(screenText(tree!)).not.toContain(MESSAGES_PAGE_WORDS.noneUnread);
      act(() => tree?.unmount());
      state.requests = { received: [opened], sent: [toKai] };
      await draw("", "unread");
      expect(rows()).toEqual([]);
      expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.noneUnread);
    });

    it("keep the row in a search only for someone of that name", async () => {
      state.requests = { received: [fromKai], sent: [] };
      await draw("kai");
      expect(rows()).toEqual([BETWEEN_WORDS.requestsCounted("1")]);
      expect(screenText(tree!)).not.toContain(MESSAGES_PAGE_WORDS.noMatch);
      act(() => tree?.unmount());
      await draw("ava");
      expect(rows().map((label) => label.split(",")[0])).toEqual(["Ava Stone"]);
    });

    it("the member sent stand among the conversations by time, checked, with no menu", async () => {
      state.requests = { received: [], sent: [toKai] };
      await draw();
      expect(rows().map((label) => label.split(",")[0])).toEqual([
        "Ava Stone",
        "Kai Reyes",
        "Jordan Ellis",
      ]);
      const label = rows()[1]!;
      expect(label).toContain("Delta Nu Rho");
      expect(label).toContain("Can we split the bus?");
      expect(label).toContain(CONVERSATION_READ_STATUS_LABEL.sent);
      const node = tree!.root.find(
        (each) =>
          (each.type as unknown) === "Pressable" &&
          each.props.accessibilityLabel === label,
      );
      expect(node.props.onLongPress).toBeUndefined();
      expect(node.props.accessibilityActions ?? []).toEqual([]);
      expect(pressNames(tree!.root)).toContain("Request row");
      await press("Kai Reyes");
      expect(onRequest).toHaveBeenCalledWith("q3");
      expect(onOpen).not.toHaveBeenCalled();
    });

    it("the member sent are found by name, and stand under what is pinned", async () => {
      state.pinnedIds = new Set(["old"]);
      state.requests = {
        received: [],
        sent: [sentRequestFixture("q3", { sent_at: "2026-12-04T10:00:00Z" })],
      };
      await draw();
      expect(rows().map((label) => label.split(",")[0])).toEqual([
        "Jordan Ellis",
        "Kai Reyes",
        "Ava Stone",
      ]);
      act(() => tree?.unmount());
      await draw("reyes");
      expect(rows().map((label) => label.split(",")[0])).toEqual(["Kai Reyes"]);
    });

    it("are not nothing: the empty line waits until there are none either", async () => {
      state.channels = [];
      state.requests = { received: [fromKai], sent: [] };
      await draw();
      expect(screenText(tree!)).not.toContain(EMPTY_PLACES.messages.line);
      act(() => tree?.unmount());
      state.requests = { received: [], sent: [toKai] };
      await draw();
      expect(screenText(tree!)).not.toContain(EMPTY_PLACES.messages.line);
      expect(screenText(tree!)).toContain("Kai Reyes");
    });
  });

  it("says when there are none yet", async () => {
    state.channels = [];
    await draw();
    expect(screenText(tree!)).toContain(EMPTY_PLACES.messages.line);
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

  it("draws nobody until all that decides the order is in", async () => {
    state.coming = true;
    await draw();
    expect(screenText(tree!)).not.toContain("Jordan Ellis");
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === MESSAGES_PAGE_WORDS.loading,
      ).length,
    ).toBeGreaterThan(0);
    act(() => tree!.unmount());
    state.coming = false;
    await draw();
    expect(screenText(tree!)).toContain("Jordan Ellis");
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
      tree!.root.findAllByProps({ testID: "read-mark.mark" }),
    ).toHaveLength(0);
    expect(tree!.root.findAllByProps({ testID: "unread.dot" })).toHaveLength(0);
  });

  it("says when a search matches nothing", async () => {
    await draw("zzz");
    expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.noMatch);
    act(() => tree?.unmount());
    await draw("ava");
    expect(screenText(tree!)).toContain("Ava Stone");
    expect(screenText(tree!)).not.toContain("Jordan Ellis");
  });

  it("shows only what has something new under Unread, and says when nothing has", async () => {
    state.unread = [{ channel_id: "new", unread_count: 2, mention_count: 0 }];
    await draw("", "unread");
    expect(screenText(tree!)).toContain("Ava Stone");
    expect(screenText(tree!)).not.toContain("Jordan Ellis");
    act(() => tree?.unmount());
    // A search looks through everyone.
    await draw("jordan", "unread");
    expect(screenText(tree!)).toContain("Jordan Ellis");
    act(() => tree?.unmount());
    state.unread = [];
    await draw("", "unread");
    expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.noneUnread);
  });

  it("says Unread didn't load rather than that nothing is unread", async () => {
    state.channels = [dm("new", "u2")];
    state.unreadError = true;
    await draw("", "unread");
    state.unreadError = false;
    const text = screenText(tree!);
    expect(text).not.toContain(MESSAGES_PAGE_WORDS.noneUnread);
    expect(text).toContain(MESSAGES_PAGE_WORDS.failed);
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
    await draw("ava");
    expect(rows().some((label) => label.startsWith("Thread:"))).toBe(false);
  });
});

/**
 * New message (#6989): the bar's button here, which says when a message
 * started earlier is still kept, and the empty list's one action.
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
          <MessagesScreen />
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

  it("opens New message from the bar", async () => {
    await draw();
    const [button] = labelled(NEW_MESSAGE_TITLE);
    expect(button).toBeDefined();
    expect(labelled(NEW_MESSAGE_WORDS.keepWriting)).toHaveLength(0);
    await act(async () => button!.props.onPress());
    expect(router.push).toHaveBeenCalledWith(SHELL_PATHS.newMessage);
  });

  it("offers to keep writing when a draft is kept, and stops once it is let go", async () => {
    state.channels = [dm("old", "u1")];
    await draw();
    await act(async () =>
      keepNewMessageDraft("me", "chapter", { to: ["u1"], text: "" }),
    );
    expect(labelled(NEW_MESSAGE_WORDS.keepWriting)).toHaveLength(1);
    expect(labelled(NEW_MESSAGE_TITLE)).toHaveLength(0);
    // Still New message by name, which is how Start knows not to repeat it.
    expect(pressNames(tree!.root)).toContain(NEW_ACTION_LABELS.message);
    await act(async () =>
      keepNewMessageDraft("me", "chapter", { to: [], text: "" }),
    );
    expect(labelled(NEW_MESSAGE_WORDS.keepWriting)).toHaveLength(0);
    expect(labelled(NEW_MESSAGE_TITLE)).toHaveLength(1);
  });

  it("counts who has something new beside Unread, and looks through everyone while searching", async () => {
    state.channels = [dm("new", "u2"), dm("old", "u1")];
    state.unread = [{ channel_id: "new", unread_count: 2, mention_count: 0 }];
    await draw();
    const word = () => tree!.root.findAllByType(ViewWord);
    expect(
      word()[0]!.props.views.map((view: { count?: number }) => view.count),
    ).toEqual([undefined, 1]);
    await act(async () => word()[0]!.props.onChange("unread"));
    expect(screenText(tree!)).not.toContain("Jordan Ellis");
    const { search } = tree!.root.findByType(Screen).props.bar as {
      search: BarSearch;
    };
    await act(async () => search.onChange("jordan"));
    expect(word()).toHaveLength(0);
    expect(screenText(tree!)).toContain("Jordan Ellis");
  });

  it("offers New message where the list is empty, and not on a search that matched nothing", async () => {
    await draw();
    expect(screenText(tree!)).toContain(EMPTY_PLACES.messages.line);
    // Under the picture, and the bar's steps aside for it (#9088).
    const [action, ...others] = labelled(EMPTY_PLACES.messages.add);
    expect(action).toBeDefined();
    expect(others).toEqual([]);
    await act(async () => action!.props.onPress());
    expect(router.push).toHaveBeenCalledWith(SHELL_PATHS.newMessage);
    act(() => tree?.unmount());

    state.channels = [dm("old", "u1")];
    await draw();
    // Its search is the bar's (#9142).
    const { search } = tree!.root.findByType(Screen).props.bar as {
      search: BarSearch;
    };
    await act(async () => search.onChange("zzz"));
    expect(screenText(tree!)).toContain(MESSAGES_PAGE_WORDS.noMatch);
    expect(labelled(EMPTY_PLACES.messages.add)).toHaveLength(1);
  });
});

it("goes quiet once drawn with conversations, one of them unread (#8114)", () => {
  state.channels = [dm("dm-1", "u1"), dm("dm-2", "u2")];
  state.latest = [];
  state.unread = [{ channel_id: "dm-1", unread_count: 2, mention_count: 1 }];
  return expectSettles(
    <FrappUi>
      <MessagesScreen />
    </FrappUi>,
  );
});
