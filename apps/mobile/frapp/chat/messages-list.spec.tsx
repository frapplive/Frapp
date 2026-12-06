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
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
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
  return {
    ...sidebar,
    ...badge,
    ...names,
    ...hide,
    useChapterAccent: () => null,
    useViewerUserId: () => "me",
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
    useReopenConversation: reopen.useReopenConversation,
  };
});
// `useReopenConversation` reads it inside `@repo/hooks`, so it is mocked
// where it imports it from.
vi.mock("@repo/hooks/use-chat", () => ({
  useGetOrCreateDm: () => ({ mutateAsync: state.reopen, isPending: false }),
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));

import { CONVERSATION_READ_STATUS_LABEL } from "@repo/chat-core/channel-preview";
import { unreadAnnouncement } from "@repo/hooks/channel-badge";
import { HIDDEN_CONVERSATIONS_LABEL } from "@repo/hooks/hide-conversation";
import {
  CONVERSATION_MENU_WORDS,
  ERROR_CARD_WORDS,
  MESSAGES_PAGE_WORDS,
} from "@repo/validation";
import { MessagesList } from "@/frapp/chat/messages-list";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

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
});
