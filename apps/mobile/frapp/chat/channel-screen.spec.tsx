import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";

const state = vi.hoisted(() => ({
  channels: undefined as Record<string, unknown>[] | undefined,
  chat: {} as Record<string, unknown>,
  held: 0,
  hideDeleted: false,
  mark: null as { lastReadAt: string; count: number } | null,
  markRead: vi.fn(),
  reported: [] as unknown[],
  /** Whether the read cursor was told the conversation is in front. */
  cursorActive: [] as boolean[],
  flairOn: false,
  roleColors: {} as Record<string, string>,
  toasts: [] as string[],
  blockState: {
    status: "ready" as const,
    ids: new Set<string>(),
    unblocked: new Set<string>(),
    cleared: new Set<string>(),
  },
  /** The channel's members `useChannelMembers` read, and whether it ran. */
  members: undefined as unknown[] | undefined,
  membersEnabled: [] as boolean[],
  /** The kit each card was drawn with (`MessageCard` is stood in for). */
  cardKits: [] as Array<Record<string, unknown>>,
  /** What `useChatBackground` resolved for the channel, by channel id. */
  background: {} as Record<string, { paint: string; photo_url: null }>,
  /** A direct conversation's menu (#6981). */
  pinnedIds: new Set<string>(),
  pinToTop: vi.fn(),
  leave: vi.fn(),
  pickLevel: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const newMessages = await vi.importActual<
    typeof import("@repo/hooks/new-messages")
  >("@repo/hooks/new-messages");
  const useNew = await vi.importActual<
    typeof import("@repo/hooks/use-new-messages")
  >("@repo/hooks/use-new-messages");
  const rowActions = await vi.importActual<
    typeof import("@repo/hooks/channel-row-actions")
  >("@repo/hooks/channel-row-actions");
  const hide = await vi.importActual<
    typeof import("@repo/hooks/hide-conversation")
  >("@repo/hooks/hide-conversation");
  const words =
    await vi.importActual<typeof import("@repo/validation")>(
      "@repo/validation",
    );
  return {
    ...names,
    ...hide,
    useViewerUserId: () => "u2",
    useNotificationLevel: () => ({
      known: true,
      picked: "all",
      nowLabel: words.CHANNEL_DEFAULT_LEVEL_LABELS.all,
      levels: [
        { value: "all", label: words.CHANNEL_DEFAULT_LEVEL_LABELS.all },
        { value: "off", label: words.CHANNEL_DEFAULT_LEVEL_LABELS.off },
      ],
      pick: state.pickLevel,
    }),
    useSidebarPreferences: () => ({ pinnedIds: state.pinnedIds }),
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: state.pinToTop }),
    useLeaveChannel: () => ({ mutate: state.leave }),
    ...newMessages,
    ...useNew,
    MARK_AS_READ_LABEL: rowActions.MARK_AS_READ_LABEL,
    useChapterAccent: () => null,
    useChatBackground: (channelId: string | null) => ({
      data: channelId ? state.background[channelId] : undefined,
    }),
    useCurrentChapter: () => ({ data: undefined }),
    useChannels: () => ({
      data: state.channels,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }),
    useMemberDisplayNames: () => ({
      byId: { u1: "Jordan Ellis", u2: "Sam Rivera", u3: "Ava Stone" },
      nameFor: (id: string) =>
        ({ u1: "Jordan Ellis", u2: "Sam Rivera" })[id] ?? null,
      avatarFor: () => null,
      avatarTintFor: () => null,
      roleColorFor: (id: string) => state.roleColors[id] ?? null,
    }),
    useHolidayFlair: () => state.flairOn,
    useHanukkahCandles: () => null,
    useChapterRoster: () => ({ data: [] }),
    useChannelMembers: (_id: string, options?: { enabled?: boolean }) => {
      state.membersEnabled.push(options?.enabled ?? true);
      return { data: state.members };
    },
    useMentionRoles: () => ({ data: [{ name: "Treasurer" }] }),
    useNowDate: () => new Date("2026-12-05T12:00:00Z"),
    useTaskMention: () => ({ data: undefined }),
    useRecordMention: () => ({ data: undefined }),
    recordMentionShown: () => ({
      title: "Event",
      fact: null,
      muted: true,
      opens: false,
    }),
    taskMentionShown: () => ({
      title: "Task",
      facts: [],
      muted: true,
      done: false,
      opens: false,
    }),
    useConversationReadCursor: (
      _channelId: string,
      _onError: unknown,
      active: boolean,
    ) => ({
      ...(state.cursorActive.push(active), {}),
      markRead: state.markRead,
      markUnread: vi.fn(),
      stamped: null,
    }),
    useConversationOpenMark: () => state.mark,
  };
});
vi.mock("@repo/hooks/open-chat-transport", () => ({
  useReportOpenChatTransport: (status: unknown) => state.reported.push(status),
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));
vi.mock("./message-card", () => ({
  MessageCard: ({ kit }: { kit: Record<string, unknown> }) => {
    state.cardKits.push(kit);
    return null;
  },
}));
vi.mock("@/lib/chat/use-chat-channel", () => ({
  useChatChannel: () => state.chat,
}));
vi.mock("@/lib/chat/use-thread-block-list", () => ({
  useThreadBlockList: (messages: ChatMessage[]) => ({
    thread: {
      rows: messages
        .filter((message) => !(state.hideDeleted && message.is_deleted))
        .map((message) => ({ message, visibility: "visible" })),
      heldCount: state.held,
    },
    blockState: state.blockState,
  }),
}));

import {
  backLabel,
  CHANNEL_DEFAULT_LEVEL_LABELS,
  CHANNEL_LIST_WORDS,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  CONVERSATION_MENU_WORDS,
  MESSAGE_WORDS,
  MESSAGES_PAGE_WORDS,
  moreLabel,
  SIDE_PANE_WORDS,
  SYSTEM_SENDER_ID,
} from "@repo/validation";
import {
  HIDE_CONVERSATION_CONFIRM_ACTION,
  HIDE_CONVERSATION_FAILED_TITLE,
  HIDE_CONVERSATION_LABEL,
  hideConversationConfirmTitle,
} from "@repo/hooks/hide-conversation";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  NavigationContext,
  NavigationRouteContext,
} from "expo-router/react-navigation";
import * as expoRouter from "expo-router";
import {
  CHANNEL_UNAVAILABLE_BODY,
  CHANNEL_UNAVAILABLE_TITLE,
} from "@repo/chat-core/join-denied";
import { NEW_MESSAGES_DIVIDER_LABEL } from "@repo/hooks/new-messages";
import { resetLockedChannelsForTests } from "@repo/chat-core/density";
import { dayDividerLabel } from "@repo/chat-core/grouping";
import {
  resetChatDensityForTests,
  setChannelDensity,
  setChatDensity,
} from "@/lib/chat/chat-density";
import { ChannelScreen } from "@/frapp/chat/channel-screen";
import { color, radius } from "@/frapp/theme";
import { Face } from "@/frapp/ui/face";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const { __blur: blur, __refocus: refocus } = expoRouter as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

let sequence = 0;
function message(
  sender: string,
  content: string,
  at: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  sequence += 1;
  return {
    id: `m${sequence}`,
    client_message_id: `c${sequence}`,
    channel_id: "ch1",
    sender_id: sender,
    content,
    created_at: at,
    updated_at: at,
    edited_at: null,
    is_deleted: false,
    reactions: {},
    _status: "confirmed",
    ...extra,
  } as unknown as ChatMessage;
}

/**
 * One channel on the phone (#6851): today's chat underneath
 * (`useChatChannel`, the block list, the read cursor), drawn in the new
 * look. The hooks are stood in for; what is checked is what the screen
 * does with them.
 */
describe("a channel on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    resetChatDensityForTests();
    resetLockedChannelsForTests();
    sequence = 0;
    state.channels = [
      { id: "ch1", name: "general", type: "TEXT", can_post: true },
    ];
    state.held = 0;
    state.hideDeleted = false;
    state.mark = null;
    state.reported = [];
    state.cursorActive = [];
    state.flairOn = false;
    state.roleColors = {};
    state.toasts = [];
    state.background = {};
    state.pinnedIds = new Set();
    state.members = undefined;
    state.membersEnabled = [];
    state.cardKits = [];
    state.chat = {
      messages: [
        message("u1", "Who's driving Friday?", "2026-12-04T18:00:00Z"),
        message("u1", "I can take four", "2026-12-04T18:01:00Z"),
        message("u2", "Count me in", "2026-12-04T18:05:00Z"),
      ],
      isLoading: false,
      loadError: null,
      reload: vi.fn(),
      isReloading: false,
      hasOlder: false,
      isLoadingOlder: false,
      olderError: false,
      loadOlder: vi.fn(async () => undefined),
      viewerId: "u2",
      canSend: true,
      draft: "",
      setDraft: vi.fn(),
      send: vi.fn(async () => true),
      sendError: null,
      connection: "live",
      retry: vi.fn(async () => undefined),
      discard: vi.fn(async () => undefined),
      react: vi.fn(async () => undefined),
      unreact: vi.fn(async () => undefined),
      reactionError: null,
      clearReactionError: vi.fn(),
      act: vi.fn(async () => undefined),
      actionError: null,
      clearActionError: vi.fn(),
    };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelScreen channelId="ch1" />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const press = async (label: string) => {
    const node = pressables().find(
      (each) => each.props.accessibilityLabel === label,
    );
    if (!node) throw new Error(`No button "${label}"`);
    await act(async () => node.props.onPress());
  };
  const count = (words: string) =>
    screenText(tree!)
      .split("\n")
      .filter((line) => line === words).length;

  describe("a card's answers", () => {
    const POLL = {
      question: "formal date",
      options: [
        { id: "a", label: "april 11" },
        { id: "b", label: "april 18" },
      ],
    };
    const withPoll = () =>
      (state.chat.messages as ChatMessage[]).push(
        message("u1", "formal date", "2026-12-04T18:06:00Z", {
          kind: "poll",
          payload: POLL,
          actions: [],
        } as Partial<ChatMessage>),
      );
    const lastKit = () => state.cardKits[state.cardKits.length - 1]!;

    it("sends a vote through the channel's own act, and counts its readers", async () => {
      state.members = [{}, {}, {}];
      withPoll();
      await draw();
      const kit = lastKit();
      expect(kit.memberCount).toBe(3);
      const poll = (state.chat.messages as ChatMessage[]).at(-1)!;
      (kit.act as (m: ChatMessage, t: string, p: object) => void)(
        poll,
        "vote",
        { option_id: "a" },
      );
      expect(state.chat.act).toHaveBeenCalledWith(poll.id, "vote", {
        option_id: "a",
      });
    });

    it("answers nothing in the audit log", async () => {
      state.channels = [
        {
          id: "ch1",
          name: "audit-log",
          type: "TEXT",
          can_post: false,
          is_audit_log: true,
        },
      ];
      withPoll();
      await draw();
      expect(lastKit().act).toBeNull();
    });

    it("counts a direct conversation's own people, without reading members", async () => {
      state.channels = [
        {
          id: "ch1",
          name: "Sam",
          type: "DM",
          can_post: true,
          member_ids: ["u1", "u2"],
        },
      ];
      state.members = [{}, {}, {}, {}];
      withPoll();
      await draw();
      expect(lastKit().memberCount).toBe(2);
      expect(state.membersEnabled.every((on) => on === false)).toBe(true);
    });

    it("says when a vote didn't go through, once", async () => {
      state.chat.actionError = "This poll is closed.";
      await draw();
      expect(state.toasts).toEqual(["This poll is closed."]);
      expect(state.chat.clearActionError).toHaveBeenCalledTimes(1);
    });
  });

  it("draws one name for each run of a sender's messages", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Who's driving Friday?");
    expect(text).toContain("I can take four");
    expect(count("Jordan Ellis")).toBe(1);
    expect(count("Sam Rivera")).toBe(1);
  });

  it("marks each name with its sender's role colour and chips a role the message pinged", async () => {
    state.roleColors = { u1: "role-colour" };
    (state.chat.messages as ChatMessage[]).push(
      message("u2", "@Treasurer **dues** are in", "2026-12-04T18:06:00Z", {
        mentions: ["role:Treasurer"],
      } as Partial<ChatMessage>),
    );
    await draw();
    const drawn = (words: string) =>
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.children.length === 1 &&
          node.children[0] === words,
      );
    const flat = (words: string) =>
      Object.assign(
        {},
        ...[drawn(words)[0]!.props.style].flat(Infinity).filter(Boolean),
      ) as Record<string, unknown>;
    expect(flat("Jordan Ellis").color).toBe("role-colour");
    expect(flat("Sam Rivera").color).not.toBe("role-colour");
    // The role's name is known to the conversation, so its `@` word is a chip.
    expect(drawn("@Treasurer")).toHaveLength(1);
    expect(drawn("dues")).toHaveLength(1);
  });

  it("dresses each run's first face for the Holiday season, but never the system's posts", async () => {
    state.flairOn = true;
    (state.chat.messages as ChatMessage[]).push(
      message(SYSTEM_SENDER_ID, "Sam joined", "2026-12-04T18:07:00Z"),
    );
    await draw();
    // Two runs by members, one post by the system.
    const glyphs = (testID: string) =>
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "View" && node.props.testID === testID,
      );
    expect(glyphs("flair-hat")).toHaveLength(2);
    expect(glyphs("flair-holly")).toHaveLength(2);
  });

  it("is the viewed channel, and reports its connection, only while in front", async () => {
    await draw();
    expect(state.reported.at(-1)).toBe("live");
    expect(state.cursorActive.at(-1)).toBe(true);
    // Something is pushed over it: it stays mounted, but goes quiet.
    act(() => blur());
    expect(state.reported.at(-1)).toBeNull();
    expect(state.cursorActive.at(-1)).toBe(false);
    act(() => refocus());
    expect(state.reported.at(-1)).toBe("live");
    expect(state.cursorActive.at(-1)).toBe(true);
  });

  it("sends the draft from the composer, and greys Send while it is empty", async () => {
    await draw();
    const send = () =>
      pressables().find(
        (node) => node.props.accessibilityLabel === COMPOSER_WORDS.send,
      )!;
    expect(send().props.disabled).toBe(true);
    act(() => tree?.unmount());

    state.chat = { ...state.chat, draft: "On my way" };
    await draw();
    expect(send().props.disabled).toBe(false);
    await press(COMPOSER_WORDS.send);
    expect(state.chat.send).toHaveBeenCalledWith("On my way");
  });

  it("names the channel in the composer's placeholder", async () => {
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field.props.placeholder).toBe(
      COMPOSER_WORDS.channelPlaceholder("general"),
    );
  });

  it("keeps a message that didn't send, with Retry and Delete", async () => {
    const failed = message("u2", "Lost one", "2026-12-04T18:06:00Z", {
      _status: "failed",
    } as Partial<ChatMessage>);
    state.chat = {
      ...state.chat,
      messages: [...(state.chat.messages as ChatMessage[]), failed],
    };
    await draw();
    expect(screenText(tree!)).toContain(MESSAGE_WORDS.notSent);
    await press(MESSAGE_WORDS.retry);
    expect(state.chat.retry).toHaveBeenCalledWith(failed.client_message_id);
    await press(MESSAGE_WORDS.discard);
    expect(state.chat.discard).toHaveBeenCalledWith(failed.client_message_id);
  });

  it("draws the New line over the first message the member hadn't read", async () => {
    state.mark = { lastReadAt: "2026-12-04T18:02:00Z", count: 1 };
    // Your own message is never what is new to you.
    state.chat = { ...state.chat, viewerId: "u9" };
    await draw();
    // The line sits right above the one message after the cursor, and Sam's
    // name heads it again as a new run.
    const text = screenText(tree!);
    expect(text).toContain(MESSAGE_WORDS.newDivider);
    const lines = text.split("\n");
    const at = lines.indexOf(MESSAGE_WORDS.newDivider);
    // Under it: Sam's face, then Sam's name, starting the run anew.
    expect(lines.slice(at + 1, at + 3)).toContain("Sam Rivera");
    // The stand-in list draws its cells in data order, newest first; each
    // cell draws its line above its message. So the line comes right
    // before the newest message's cell, and the older ones follow it.
    const newest = lines.indexOf("Count me in");
    expect(newest).toBeGreaterThan(at);
    expect(newest - at).toBeLessThanOrEqual(4);
    expect(lines.indexOf("I can take four")).toBeGreaterThan(newest);
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === NEW_MESSAGES_DIVIDER_LABEL &&
          (node.type as unknown) === "View",
      ),
    ).toHaveLength(1);
  });

  it("says why a member can't post, in place of the composer", async () => {
    state.channels = [
      { id: "ch1", name: "announcements", type: "TEXT", can_post: false },
    ];
    await draw();
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toEqual([]);
    expect(screenText(tree!)).toContain("read-only");
  });

  it("adds a reaction on someone else's chip and takes back the member's own", async () => {
    const reacted = message("u1", "Dues are in", "2026-12-04T18:07:00Z", {
      reactions: { "reaction:👍": ["u1"], "reaction:🎉": ["u2"] },
    } as Partial<ChatMessage>);
    state.chat = { ...state.chat, messages: [reacted] };
    await draw();
    await press(MESSAGE_WORDS.reactedWith(1, "👍"));
    expect(state.chat.react).toHaveBeenCalledWith(reacted.id, "👍");
    await press(MESSAGE_WORDS.reactedWith(1, "🎉"));
    expect(state.chat.unreact).toHaveBeenCalledWith(reacted.id, "🎉");
  });

  it("holds the reactions still in a channel the member can't post in", async () => {
    state.channels = [
      { id: "ch1", name: "announcements", type: "TEXT", can_post: false },
    ];
    state.chat = {
      ...state.chat,
      messages: [
        message("u1", "Dues are in", "2026-12-04T18:07:00Z", {
          reactions: { "reaction:👍": ["u1"] },
        } as Partial<ChatMessage>),
      ],
    };
    await draw();
    const chip = pressables().find(
      (node) =>
        node.props.accessibilityLabel === MESSAGE_WORDS.reactedWith(1, "👍"),
    );
    expect(chip?.props.disabled).toBe(true);
  });

  it("says when a reaction didn't go through, once", async () => {
    state.chat = { ...state.chat, reactionError: "Couldn't react" };
    await draw();
    expect(state.toasts).toEqual(["Couldn't react"]);
    expect(state.chat.clearReactionError).toHaveBeenCalled();
  });

  it("says when a channel has nothing in it yet", async () => {
    state.chat = { ...state.chat, messages: [] };
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_VIEW_WORDS.empty);
  });

  const byTestID = (testID: string) =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "View" && node.props.testID === testID,
    );

  it("draws this phone's density, and the channel's own over it", async () => {
    setChatDensity("compact");
    await draw();
    // Compact draws no face at all, where Cozy draws one per run.
    expect(byTestID("bubble-own")).toHaveLength(0);
    expect(tree!.root.findAllByType(Face)).toHaveLength(0);
    act(() => tree?.unmount());

    setChannelDensity("ch1", "bubbles");
    await draw();
    // The viewer (u2) sent "Count me in": their own bubble, on the right.
    expect(byTestID("bubble-own")).toHaveLength(1);
    expect(byTestID("bubble-theirs")).toHaveLength(2);
  });

  describe("the channel's background", () => {
    const behind = (id: string) =>
      tree!.root.findAll(
        (node) => typeof node.type === "string" && node.props.testID === id,
      );
    const colourOf = (words: string) => {
      const [node] = tree!.root.findAll(
        (each) =>
          (each.type as unknown) === "Text" &&
          each.children.length === 1 &&
          each.children[0] === words,
      );
      if (!node) throw new Error(`nothing draws "${words}"`);
      return (
        Object.assign(
          {},
          ...[node.props.style].flat(Infinity).filter(Boolean),
        ) as { color?: string }
      ).color;
    };
    const DAY = dayDividerLabel("2026-12-04T18:00:00Z");

    it("draws none on plain, and the day's line stays faint", async () => {
      await draw();
      expect(behind("chat-background-midnight")).toHaveLength(0);
      expect(colourOf(DAY)).toBe(color.textFaint);
    });

    it("sits behind the messages only: under the list, not the composer", async () => {
      state.background = { ch1: { paint: "midnight", photo_url: null } };
      await draw();
      const [drawn] = behind("chat-background-midnight");
      expect(drawn).toBeDefined();
      // The view that holds it holds the messages and nothing else: the
      // composer is that view's sibling, so the background can't reach
      // under it.
      let holder = drawn!.parent;
      while (holder && (holder.type as unknown) !== "View") {
        holder = holder.parent;
      }
      expect(screenText({ root: holder } as never)).toContain("Count me in");
      expect(
        holder!.findAll((each) => (each.type as unknown) === "TextInput"),
      ).toHaveLength(0);
      expect(
        tree!.root.findAll((each) => (each.type as unknown) === "TextInput"),
      ).toHaveLength(1);
    });

    it("keeps faint words faint over it: the paints are dim enough (#6971)", async () => {
      state.background = { ch1: { paint: "holiday", photo_url: null } };
      state.held = 2;
      state.chat = { ...state.chat, hasOlder: true, olderError: true };
      await draw();
      expect(colourOf(DAY)).toBe(color.textFaint);
      expect(colourOf(MESSAGE_WORDS.hiddenCount(2))).toBe(color.textFaint);
      expect(colourOf(CHANNEL_VIEW_WORDS.olderFailed)).toBe(color.textFaint);
    });
  });

  it("ends a Bubbles stack above the New line: the face beside it, its corner round", async () => {
    setChatDensity("bubbles");
    // Read up to Jordan's first message: the line falls inside his run.
    state.mark = { lastReadAt: "2026-12-04T18:00:30Z", count: 2 };
    state.chat = { ...state.chat, viewerId: "u9" };
    await draw();
    expect(screenText(tree!)).toContain(MESSAGE_WORDS.newDivider);
    // Jordan's first bubble ends its stack at the line, his second starts
    // one, and Sam's is its own: a face beside each.
    expect(tree!.root.findAllByType(Face)).toHaveLength(3);
    const corners = byTestID("bubble-theirs").map((node) =>
      Object.assign({}, ...[node.props.style].flat(Infinity).filter(Boolean)),
    );
    for (const each of corners) {
      expect(each.borderBottomLeftRadius).toBe(radius.bubble);
    }
  });

  it("draws an Always formal channel in Cozy, whatever the member picked", async () => {
    state.channels = [
      {
        id: "ch1",
        name: "general",
        type: "TEXT",
        can_post: true,
        display_locked: true,
      },
    ];
    setChatDensity("bubbles");
    setChannelDensity("ch1", "bubbles");
    await draw();
    expect(byTestID("bubble-own")).toHaveLength(0);
    expect(byTestID("bubble-theirs")).toHaveLength(0);
    expect(count("Jordan Ellis")).toBe(1);
    expect(count("Sam Rivera")).toBe(1);
  });

  it("says when the channel isn't in the member's list anymore", async () => {
    state.channels = [];
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_VIEW_WORDS.gone);
  });

  it("offers older messages again when they didn't load", async () => {
    state.chat = { ...state.chat, olderError: true, hasOlder: true };
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_VIEW_WORDS.olderFailed);
    await press(CHANNEL_VIEW_WORDS.tryAgain);
    expect(state.chat.loadOlder).toHaveBeenCalled();
  });

  it("keeps paging older history after the first page reaches the read cursor", async () => {
    // A few unread: the loaded page reaches back past the cursor, which only
    // settles where the New line goes, never whether scrolling up pages.
    state.mark = { lastReadAt: "2026-12-04T18:02:00Z", count: 1 };
    state.chat = { ...state.chat, viewerId: "u9", hasOlder: true };
    await draw();
    const list = tree!.root.find(
      (node) => node.props.inverted === true && "onEndReached" in node.props,
    );
    await act(async () => list.props.onEndReached());
    expect(state.chat.loadOlder).toHaveBeenCalledTimes(1);
  });

  it("pages back past a first page that is all deleted", async () => {
    state.chat = {
      ...state.chat,
      hasOlder: true,
      messages: [
        message("u1", "gone", "2026-12-04T18:00:00Z", { is_deleted: true }),
      ],
    };
    // The block list leaves deleted messages out, as the real one does.
    state.hideDeleted = true;
    await draw();
    expect(state.chat.loadOlder).toHaveBeenCalled();
    expect(screenText(tree!)).not.toContain(CHANNEL_VIEW_WORDS.empty);
  });

  it("says a channel the member can no longer read is gone, with no composer", async () => {
    state.chat = { ...state.chat, unavailable: true };
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(CHANNEL_UNAVAILABLE_TITLE);
    expect(text).toContain(CHANNEL_UNAVAILABLE_BODY);
    expect(text).not.toContain("Count me in");
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toEqual([]);
  });

  describe("a direct conversation (#6981)", () => {
    const useRouter = expoRouter.useRouter as unknown as () => {
      dismissTo: ReturnType<typeof vi.fn>;
    };
    const oneToOne = {
      id: "ch1",
      name: "",
      type: "DM",
      member_ids: ["u1", "u2"],
      can_post: true,
    };
    const group = {
      id: "ch1",
      name: "group-dm-1700000000",
      type: "GROUP_DM",
      member_ids: ["u1", "u2", "u3"],
      can_post: true,
    };
    const openMore = async (label: string) => {
      const node = pressables().find(
        (each) => each.props.accessibilityLabel === moreLabel(label),
      );
      if (!node) throw new Error(`No More for "${label}"`);
      await act(async () =>
        node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
      );
    };
    const NOTIFY_ROW = `${SIDE_PANE_WORDS.notifications}. ${CHANNEL_DEFAULT_LEVEL_LABELS.all}`;
    const menuRows = () =>
      tree!.root
        .findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            node.props.accessibilityRole === "menuitem",
        )
        .map((node) => node.props.accessibilityLabel as string);

    it("goes by the name Messages shows, with the way back to Messages", async () => {
      state.channels = [oneToOne];
      await draw();
      const text = screenText(tree!);
      expect(text).toContain("Jordan Ellis");
      expect(
        pressables().some(
          (node) =>
            node.props.accessibilityLabel ===
            backLabel(MESSAGES_PAGE_WORDS.title),
        ),
      ).toBe(true);
      const field = tree!.root.find(
        (node) => (node.type as unknown) === "TextInput",
      );
      expect(field.props.placeholder).toBe(
        COMPOSER_WORDS.personPlaceholder("Jordan Ellis"),
      );
    });

    it("offers a one-to-one's rows in web's order, Hide last", async () => {
      state.channels = [oneToOne];
      await draw();
      await openMore("Jordan Ellis");
      expect(menuRows()).toEqual([
        NOTIFY_ROW,
        CONVERSATION_MENU_WORDS.pinToTop,
        HIDE_CONVERSATION_LABEL,
      ]);
    });

    it("offers a group's Leave last, and Unpin once it is pinned", async () => {
      state.channels = [group];
      state.pinnedIds = new Set(["ch1"]);
      await draw();
      await openMore("Jordan Ellis, Ava Stone");
      expect(menuRows()).toEqual([
        NOTIFY_ROW,
        CONVERSATION_MENU_WORDS.unpinFromTop,
        CONVERSATION_MENU_WORDS.leave,
      ]);
      await press(CONVERSATION_MENU_WORDS.unpinFromTop);
      expect(state.pinToTop).toHaveBeenCalledWith({
        channelId: "ch1",
        pinned: false,
      });
    });

    it("asks before hiding, then goes back to Messages", async () => {
      state.channels = [oneToOne];
      state.leave.mockImplementation(
        (_id: string, options: { onSuccess: () => void }) =>
          options.onSuccess(),
      );
      await draw();
      await openMore("Jordan Ellis");
      await press(HIDE_CONVERSATION_LABEL);
      expect(state.leave).not.toHaveBeenCalled();
      expect(screenText(tree!)).toContain(
        hideConversationConfirmTitle("Jordan Ellis"),
      );
      await press(HIDE_CONVERSATION_CONFIRM_ACTION);
      expect(state.leave).toHaveBeenCalledWith("ch1", expect.anything());
      expect(useRouter().dismissTo).toHaveBeenCalledWith("/x/messages");
    });

    it("picks how it notifies from a sheet of the levels", async () => {
      state.channels = [oneToOne];
      await draw();
      await openMore("Jordan Ellis");
      await press(NOTIFY_ROW);
      await press(CHANNEL_DEFAULT_LEVEL_LABELS.off);
      expect(state.pickLevel).toHaveBeenCalledWith("off");
    });

    it("asks before leaving a group, in red, then leaves", async () => {
      state.channels = [group];
      await draw();
      await openMore("Jordan Ellis, Ava Stone");
      const leaveSymbol = tree!.root.find(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === CONVERSATION_MENU_WORDS.leave,
      );
      expect(
        leaveSymbol.findAll((node) => node.props.name === "leave")[0]!.props
          .tint,
      ).toBe(color.bad);
      await press(CONVERSATION_MENU_WORDS.leave);
      expect(state.leave).not.toHaveBeenCalled();
      expect(screenText(tree!)).toContain(CONVERSATION_MENU_WORDS.leaveTitle);
      expect(
        tree!.root.findAll(
          (node) =>
            node.props.label === CONVERSATION_MENU_WORDS.leave &&
            node.props.variant === "danger",
        ),
      ).not.toHaveLength(0);
      await press(CONVERSATION_MENU_WORDS.leave);
      expect(state.leave).toHaveBeenCalledWith("ch1", expect.anything());
    });

    it("doesn't offer to hide a one-to-one that is already hidden", async () => {
      state.channels = [{ ...oneToOne, hidden: true }];
      await draw();
      await openMore("Jordan Ellis");
      expect(menuRows()).not.toContain(HIDE_CONVERSATION_LABEL);
    });

    it("says in its own words when a one-to-one couldn't be hidden or a group left", async () => {
      const down = new Error("down");
      state.leave.mockImplementation(
        (_id: string, options: { onError: (error: unknown) => void }) =>
          options.onError(down),
      );
      state.channels = [oneToOne];
      await draw();
      await openMore("Jordan Ellis");
      await press(HIDE_CONVERSATION_LABEL);
      await press(HIDE_CONVERSATION_CONFIRM_ACTION);
      expect(state.toasts).toEqual([HIDE_CONVERSATION_FAILED_TITLE]);
      act(() => tree?.unmount());

      state.toasts = [];
      state.channels = [group];
      await draw();
      await openMore("Jordan Ellis, Ava Stone");
      await press(CONVERSATION_MENU_WORDS.leave);
      await press(CONVERSATION_MENU_WORDS.leave);
      expect(state.toasts).toEqual([
        errorCopy(down, CONVERSATION_MENU_WORDS.leaveFailed),
      ]);
    });

    it("names the conversation's messages by its title, not its stored name", async () => {
      state.channels = [oneToOne];
      await draw();
      const timeline = tree!.root.find(
        (node) => node.props.kit !== undefined && "heldCount" in node.props,
      );
      expect(timeline.props.name).toBe("Jordan Ellis");
    });

    it("names the tab really under it, after a link replaced the conversation", async () => {
      state.channels = [oneToOne];
      const stack = (tab: string) => ({
        getState: () => ({
          type: "stack",
          routes: [
            {
              key: "tabs",
              name: "(tabs)",
              state: { index: 0, routes: [{ name: tab }] },
            },
            { key: "here", name: "channel" },
          ],
        }),
      });
      for (const [tab, to] of [
        ["chat", CHANNEL_LIST_WORDS.list],
        ["messages", MESSAGES_PAGE_WORDS.title],
      ] as const) {
        await act(async () => {
          tree = create(
            <NavigationContext.Provider value={stack(tab) as never}>
              <NavigationRouteContext.Provider
                value={{ key: "here", name: "channel" } as never}
              >
                <FrappUi>
                  <ChannelScreen channelId="ch1" />
                </FrappUi>
              </NavigationRouteContext.Provider>
            </NavigationContext.Provider>,
          );
        });
        expect(
          pressables().some(
            (node) => node.props.accessibilityLabel === backLabel(to),
          ),
        ).toBe(true);
        act(() => tree?.unmount());
      }
    });
  });
});
