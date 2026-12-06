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
  permissions: [] as string[],
  saved: new Set<string>(),
  bookmark: vi.fn(async () => undefined),
  unbookmark: vi.fn(async () => undefined),
  report: vi.fn<
    (input: unknown, handlers: { onSuccess: (result: unknown) => void }) => void
  >(),
  markUnread: vi.fn(),
  copied: [] as string[],
  /** What `useChatBackground` resolved for the channel, by channel id. */
  background: {} as Record<string, { paint: string; photo_url: null }>,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList, RenderingSectionList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    FlatList: RenderingFlatList,
    SectionList: RenderingSectionList,
  };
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
  return {
    ...names,
    ...newMessages,
    ...useNew,
    MARK_AS_READ_LABEL: rowActions.MARK_AS_READ_LABEL,
    useChapterAccent: () => null,
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useBookmarkedMessageIds: () => state.saved,
    useBookmarkMessage: () => ({ mutateAsync: state.bookmark }),
    useUnbookmarkMessage: () => ({ mutateAsync: state.unbookmark }),
    useReportMessage: () => ({ mutate: state.report, isPending: false }),
    CHAT_REPORT_DETAILS_MAX_LENGTH: 500,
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
      nameFor: (id: string) =>
        ({ u1: "Jordan Ellis", u2: "Sam Rivera" })[id] ?? null,
      avatarFor: () => null,
      avatarTintFor: () => null,
      roleColorFor: (id: string) => state.roleColors[id] ?? null,
    }),
    useHolidayFlair: () => state.flairOn,
    useHanukkahCandles: () => null,
    useChapterRoster: () => ({ data: [] }),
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
      markUnread: state.markUnread,
      stamped: null,
    }),
    useConversationOpenMark: () => state.mark,
  };
});
vi.mock("expo-clipboard", () => ({
  setStringAsync: async (text: string) => {
    state.copied.push(text);
    return true;
  },
}));
vi.mock("@repo/hooks/open-chat-transport", () => ({
  useReportOpenChatTransport: (status: unknown) => state.reported.push(status),
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  toast: (message: { line: string }) => state.toasts.push(message.line),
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
  CHANNEL_VIEW_WORDS,
  CHAT_PICKER_WORDS,
  COMPOSER_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  SYSTEM_SENDER_ID,
} from "@repo/validation";
import {
  DELETE_MESSAGE_CONFIRM_LABEL,
  DELETE_MESSAGE_CONFIRM_TITLE,
} from "@repo/chat-core/message-actions";
import {
  REPORT_FORM_TITLE,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_TITLE,
} from "@repo/chat-core/report-copy";
import { PHONE_QUICK_ROW } from "@/lib/chat/emoji-choices";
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
      setPinned: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
    };
    state.permissions = [];
    state.saved = new Set();
    state.copied = [];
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

  /** #6978: press and hold on a message opens its sheet, web's menu. */
  describe("a message's press-and-hold sheet", () => {
    const holdOn = async (words: string) => {
      const row = pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes(words),
      );
      if (!row) throw new Error(`No row holding "${words}"`);
      await act(async () => row.props.onLongPress());
    };
    const rows = () =>
      pressables()
        .filter((node) => node.props.accessibilityRole === "menuitem")
        .map((node) => node.props.accessibilityLabel as string);

    it("lists web's rows for someone else's message, Report last", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      expect(rows()).toEqual([
        MESSAGE_MENU_WORDS.copyText,
        MESSAGE_MENU_WORDS.save,
        MESSAGE_MENU_WORDS.markUnread,
        MESSAGE_MENU_WORDS.copyLink,
        MESSAGE_MENU_WORDS.report,
      ]);
    });

    it("gives a moderator Pin and Delete on their own, and Saved reads back", async () => {
      state.permissions = ["channels:manage"];
      const own = state.chat.messages as ChatMessage[];
      state.saved = new Set([own[2]!.id]);
      await draw();
      await holdOn("Count me in");
      expect(rows()).toEqual([
        MESSAGE_MENU_WORDS.copyText,
        MESSAGE_MENU_WORDS.saved,
        MESSAGE_MENU_WORDS.pin,
        MESSAGE_MENU_WORDS.copyLink,
        MESSAGE_MENU_WORDS.delete,
      ]);
    });

    it("lights the held message while its sheet is up", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      const held = pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes("Who's driving"),
      );
      const flat = Object.assign(
        {},
        ...(held!.props.style as unknown[]).flat(Infinity).filter(Boolean),
      ) as { backgroundColor?: string };
      expect(flat.backgroundColor).toBe(color.held);
    });

    it("copies the message's link and says so", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.copyLink);
      expect(state.copied[0]).toContain("m1");
      expect(state.toasts).toContain(MESSAGE_MENU_WORDS.linkCopied);
    });

    it("marks unread from the message, and saves it", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.markUnread);
      expect(state.markUnread).toHaveBeenCalledWith("m1");
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.save);
      expect(state.bookmark).toHaveBeenCalledWith("m1");
    });

    it("asks before it deletes, then deletes", async () => {
      await draw();
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.delete);
      expect(state.chat.remove).not.toHaveBeenCalled();
      expect(screenText(tree!)).toContain(DELETE_MESSAGE_CONFIRM_TITLE);
      await press(DELETE_MESSAGE_CONFIRM_LABEL);
      expect(state.chat.remove).toHaveBeenCalledWith("m3");
    });

    it("reacts from the quick row, and from the picker", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(CHAT_PICKER_WORDS.reactWith("👍"));
      expect(state.chat.react).toHaveBeenCalledWith("m1", "👍");
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.react);
      // The search narrows the grid to a few cells the stand-in list draws.
      const search = tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.accessibilityLabel === CHAT_PICKER_WORDS.searchEmoji,
      )[0]!;
      await act(async () => search.props.onChangeText("fire"));
      await press("fire");
      expect(state.chat.react).toHaveBeenCalledWith("m1", "🔥");
    });

    it("copies a message's words, but not a forward the viewer's block list hides", async () => {
      state.blockState = { ...state.blockState, ids: new Set(["u9"]) };
      state.chat = {
        ...state.chat,
        messages: [
          message("u1", "Dues are due Friday", "2026-12-04T18:00:00Z"),
          message("u1", "", "2026-12-04T18:01:00Z", {
            forwarded_from: {
              message_id: "orig",
              channel_id: "ch2",
              sender_id: "u9",
              author_name: "Someone",
              content: "words the viewer blocked",
              gif: null,
              attachment_count: 0,
              created_at: "2026-12-04T17:00:00Z",
              deleted: false,
              sender_blocked: false,
            },
          } as Partial<ChatMessage>),
        ],
      };
      await draw();
      await holdOn("Dues are due Friday");
      await press(MESSAGE_MENU_WORDS.copyText);
      expect(state.copied).toEqual(["Dues are due Friday"]);
      expect(state.toasts).toContain(MESSAGE_MENU_WORDS.copied);
      // The forward's only words are hidden, so there is nothing to copy.
      const forwardRow = pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          node.props.accessibilityLabel !==
            pressables().find((each) =>
              String(each.props.accessibilityLabel).includes("Dues are due"),
            )?.props.accessibilityLabel,
      );
      await act(async () => forwardRow!.props.onLongPress());
      expect(rows()).not.toContain(MESSAGE_MENU_WORDS.copyText);
      state.blockState = { ...state.blockState, ids: new Set() };
    });

    it("offers no Mark unread on an imported row, and no Copy link on a thread reply", async () => {
      state.chat = {
        ...state.chat,
        messages: [
          message("u1", "From the old server", "2026-12-04T18:00:00Z", {
            kind: "imported",
          } as Partial<ChatMessage>),
          message("u1", "In the thread", "2026-12-04T18:01:00Z", {
            thread_root_id: "root",
          } as Partial<ChatMessage>),
        ],
      };
      await draw();
      await holdOn("From the old server");
      expect(rows()).not.toContain(MESSAGE_MENU_WORDS.markUnread);
      expect(rows()).toContain(MESSAGE_MENU_WORDS.copyLink);
      await holdOn("In the thread");
      expect(rows()).toContain(MESSAGE_MENU_WORDS.markUnread);
      expect(rows()).not.toContain(MESSAGE_MENU_WORDS.copyLink);
    });

    it("leads with up to six frequent emoji and lights the viewer's own", async () => {
      const held = message("u1", "Dues are in", "2026-12-04T18:07:00Z", {
        reactions: { "reaction:👍": ["u2"] },
      } as Partial<ChatMessage>);
      state.chat = { ...state.chat, messages: [held] };
      await draw();
      await holdOn("Dues are in");
      const quick = pressables().filter((node) =>
        String(node.props.accessibilityLabel).startsWith(
          CHAT_PICKER_WORDS.reactWith(""),
        ),
      );
      expect(quick.length).toBeGreaterThanOrEqual(4);
      expect(quick.length).toBeLessThanOrEqual(PHONE_QUICK_ROW);
      const thumbs = quick.find(
        (node) =>
          node.props.accessibilityLabel === CHAT_PICKER_WORDS.reactWith("👍"),
      );
      expect(thumbs?.props.accessibilityState).toEqual({ selected: true });
      // Pressing the viewer's own takes it back.
      await press(CHAT_PICKER_WORDS.reactWith("👍"));
      expect(state.chat.unreact).toHaveBeenCalledWith(held.id, "👍");
    });

    it("joins the chip already there when the picker spells it its own way", async () => {
      const held = message("u1", "Dues are in", "2026-12-04T18:07:00Z", {
        reactions: { "reaction:👍": ["u1"] },
      } as Partial<ChatMessage>);
      state.chat = { ...state.chat, messages: [held] };
      await draw();
      await holdOn("Dues are in");
      await press(MESSAGE_MENU_WORDS.react);
      const search = tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.accessibilityLabel === CHAT_PICKER_WORDS.searchEmoji,
      )[0]!;
      await act(async () => search.props.onChangeText("thumbs up"));
      await press("thumbs up");
      expect(state.chat.react).toHaveBeenCalledWith(held.id, "👍");
    });

    it("sends a report with its reason, then says so", async () => {
      state.report.mockImplementation(
        (_input: unknown, handlers: { onSuccess: (r: unknown) => void }) =>
          handlers.onSuccess({ alreadyReported: false }),
      );
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.report);
      expect(screenText(tree!)).toContain(REPORT_FORM_TITLE);
      const reason = REPORT_REASON_OPTIONS[0]!;
      await press(reason.label);
      await press(REPORT_SEND_LABEL);
      expect(state.report).toHaveBeenCalledWith(
        { messageId: "m1", reason: reason.reason, details: "" },
        expect.anything(),
      );
      expect(state.toasts.some((line) => line.startsWith(REPORT_SENT_TITLE))).toBe(
        true,
      );
      expect(screenText(tree!)).not.toContain(REPORT_FORM_TITLE);
    });

    it("closes the keyboard on a tap on a message, as the list did", async () => {
      await draw();
      const row = pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes("Who's driving"),
      );
      const { Keyboard } = await import("react-native");
      await act(async () => row!.props.onPress());
      expect(Keyboard.dismiss).toHaveBeenCalled();
    });

    it("has no reactions row where the member can't post", async () => {
      state.channels = [
        { id: "ch1", name: "announcements", type: "TEXT", can_post: false },
      ];
      await draw();
      await holdOn("Who's driving Friday?");
      expect(
        pressables().some(
          (node) => node.props.accessibilityLabel === MESSAGE_MENU_WORDS.react,
        ),
      ).toBe(false);
      expect(rows()).toContain(MESSAGE_MENU_WORDS.report);
    });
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

    it("steps faint words up to muted over it, so they stay readable", async () => {
      state.background = { ch1: { paint: "holiday", photo_url: null } };
      state.held = 2;
      state.chat = { ...state.chat, hasOlder: true, olderError: true };
      await draw();
      expect(colourOf(DAY)).toBe(color.textMuted);
      expect(colourOf(MESSAGE_WORDS.hiddenCount(2))).toBe(color.textMuted);
      expect(colourOf(CHANNEL_VIEW_WORDS.olderFailed)).toBe(color.textMuted);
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
});
