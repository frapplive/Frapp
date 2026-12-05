import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";

const state = vi.hoisted(() => ({
  channels: undefined as Record<string, unknown>[] | undefined,
  chat: {} as Record<string, unknown>,
  held: 0,
  mark: null as { lastReadAt: string; count: number } | null,
  markRead: vi.fn(),
  reported: [] as unknown[],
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
  return {
    ...names,
    ...newMessages,
    ...useNew,
    MARK_AS_READ_LABEL: rowActions.MARK_AS_READ_LABEL,
    useChapterAccent: () => null,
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
    }),
    useConversationReadCursor: () => ({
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
vi.mock("@/lib/chat/use-chat-channel", () => ({
  useChatChannel: () => state.chat,
}));
vi.mock("@/lib/chat/use-thread-block-list", () => ({
  useThreadBlockList: (messages: ChatMessage[]) => ({
    thread: {
      rows: messages.map((message) => ({ message, visibility: "visible" })),
      heldCount: state.held,
    },
  }),
}));

import {
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  MESSAGE_WORDS,
} from "@repo/validation";
import { NEW_MESSAGES_DIVIDER_LABEL } from "@repo/hooks/new-messages";
import { ChannelScreen } from "@/frapp/chat/channel-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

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
    sequence = 0;
    state.channels = [
      { id: "ch1", name: "general", type: "TEXT", can_post: true },
    ];
    state.held = 0;
    state.mark = null;
    state.reported = [];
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

  it("draws one name for each run of a sender's messages", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Who's driving Friday?");
    expect(text).toContain("I can take four");
    expect(count("Jordan Ellis")).toBe(1);
    expect(count("Sam Rivera")).toBe(1);
  });

  it("reports its connection to the app-wide pill", async () => {
    await draw();
    expect(state.reported).toContain("live");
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
    const line = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === NEW_MESSAGES_DIVIDER_LABEL &&
        (node.type as unknown) === "View",
    );
    expect(line.length).toBeGreaterThan(0);
    expect(screenText(tree!)).toContain(MESSAGE_WORDS.newDivider);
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

  it("says when a channel has nothing in it yet", async () => {
    state.chat = { ...state.chat, messages: [] };
    await draw();
    expect(screenText(tree!)).toContain(CHANNEL_VIEW_WORDS.empty);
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
});
