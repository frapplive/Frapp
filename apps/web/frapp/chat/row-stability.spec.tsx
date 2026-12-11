import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { memo, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MESSAGE_MENU_ROW_LABELS } from "@repo/chat-core/message-menu";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";
import { AGENDA_OFFER_MINUTES } from "@repo/hooks/channel-meeting";
import { MESSAGE_MENU_WORDS, MESSAGE_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { Conversation } from "./conversation";
import type { RowKit } from "./row-kit";

const spies = vi.hoisted(() => ({
  messageRowRenders: 0,
  messageBodyRenders: 0,
  menuOfCalls: 0,
  reset() {
    this.messageRowRenders = 0;
    this.messageBodyRenders = 0;
    this.menuOfCalls = 0;
  },
}));

const state = vi.hoisted(() => ({
  messages: [] as ChatMessage[],
  meeting: null as null | Record<string, unknown>,
  params: new URLSearchParams(),
  roster: [
    { user_id: "u1", display_name: "Elias Brandt" },
    { user_id: "u2", display_name: "Maya Kim" },
    { user_id: "u3", display_name: "Sam Whitlock" },
  ],
  mentionRoles: [{ name: "Brothers" }],
  blockState: {
    status: "ready" as const,
    ids: new Set<string>(),
    unblocked: new Set<string>(),
    cleared: new Set<string>(),
  },
  nameFor: (id: string) =>
    id === "u1"
      ? "Elias Brandt"
      : id === "u2"
        ? "Maya Kim"
        : id === "u3"
          ? "Sam Whitlock"
          : null,
  avatarFor: () => null as string | null,
  avatarTintFor: () => null as { fill: string; text: string } | null,
  roleColorFor: () => null as string | null,
  namesById: {
    u1: "Elias Brandt",
    u2: "Maya Kim",
    u3: "Sam Whitlock",
  },
  channels: [] as unknown[],
  members: [{ user_id: "u1" }, { user_id: "u2" }, { user_id: "u3" }],
  permissions: [] as string[],
  saved: new Set<string>(),
  pinnedIds: new Set<string>(),
  typingUsers: [] as string[],
  draftPicks: { people: [], links: [] },
  mentions: { members: [], roles: [] },
  modules: { events: true } as Record<string, boolean>,
  noop: () => undefined,
  noopAsync: async () => undefined,
  noopAsyncNum: async () => 0,
  noopAsyncOk: async () => ({ ok: true as const }),
  noopAsyncObj: async () => ({}),
  isStarred: () => false,
  receipt: null as null | { messageId: string; status: "sent" | "read" },
  attachmentsByMessage: {} as Record<string, unknown[]>,
}));

vi.mock("./message-body", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./message-body")>();
  const Inner = (
    actual.MessageBody as unknown as { type: ComponentType<Record<string, unknown>> }
  ).type;
  const SpiedMessageBody = memo(function SpiedMessageBody(
    props: Record<string, unknown>,
  ) {
    spies.messageBodyRenders += 1;
    return <Inner {...props} />;
  });
  return { ...actual, MessageBody: SpiedMessageBody };
});

vi.mock("./message-row", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./message-row")>();
  const Inner = (
    actual.MessageRow as unknown as { type: ComponentType<Record<string, unknown>> }
  ).type;
  const SpiedMessageRow = memo(function SpiedMessageRow(
    props: Record<string, unknown>,
  ) {
    spies.messageRowRenders += 1;
    return <Inner {...props} />;
  });
  return { ...actual, MessageRow: SpiedMessageRow };
});

vi.mock("./timeline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./timeline")>();
  const wrappedKits = new WeakMap<RowKit, RowKit>();
  function wrapKit(kit: RowKit): RowKit {
    let wrapped = wrappedKits.get(kit);
    if (!wrapped) {
      wrapped = {
        ...kit,
        menuOf: (message, photos) => {
          spies.menuOfCalls += 1;
          return kit.menuOf(message, photos);
        },
      };
      wrappedKits.set(kit, wrapped);
    }
    return wrapped;
  }
  return {
    ...actual,
    Timeline: (props: Parameters<typeof actual.Timeline>[0]) => (
      <actual.Timeline {...props} kit={wrapKit(props.kit)} />
    ),
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.noop, replace: state.noop }),
  useSearchParams: () => state.params,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    refetchQueries: state.noop,
    setQueryData: state.noop,
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelNotificationPreferences: () => ({ data: [] }),
  useSetChannelNotificationLevel: () => ({ mutate: state.noop }),
  useNameGroupConversation: () => ({ mutate: state.noop, isPending: false }),
  useForwardMessage: () => ({ mutateAsync: state.noopAsyncObj }),
  useSendMinutes: () => ({ mutateAsync: state.noopAsyncObj }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useBookmarkedMessageIds: () => state.saved,
  useBookmarkMessage: () => ({ mutate: state.noop }),
  useUnbookmarkMessage: () => ({ mutate: state.noop }),
  useSetMessageReminder: () => ({ mutate: state.noop }),
  useChannelMembers: () => ({ data: state.members }),
  useMemberDisplayNames: () => ({
    byId: state.namesById,
    isPending: false,
    isError: false,
    nameFor: state.nameFor,
    avatarFor: state.avatarFor,
    avatarTintFor: state.avatarTintFor,
    roleColorFor: state.roleColorFor,
  }),
  useAuthorAvatars: () => ({ data: undefined }),
  useChannels: () => ({ data: state.channels }),
  useChapterRoster: () => ({ data: state.roster }),
  useMentionRoles: () => ({ data: state.mentionRoles }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useCurrentChapter: () => ({
    data: { enabled_modules: state.modules },
    fetchStatus: "idle",
    isError: false,
    refetch: state.noop,
  }),
  useSidebarPreferences: () => ({ pinnedIds: state.pinnedIds }),
  useSidebarPinsKnown: () => true,
  useSetChannelPinned: () => ({ mutate: state.noop }),
  useLeaveChannel: () => ({ mutate: state.noop }),
  useViewerUserId: () => "u1",
  useGifAvailability: () => ({ available: false, provider: null }),
  useGifFavorites: () => ({ isStarred: state.isStarred }),
  useToggleMessageGifFavorite: () => ({ mutate: state.noop }),
  useMemberByUserId: () => ({ data: undefined }),
  useTimeOutMember: () => ({ isPending: false, mutateAsync: state.noopAsync }),
  useLiftChatTimeout: () => ({ isPending: false, mutateAsync: state.noopAsync }),
  useMuteMember: () => ({ isPending: false, mutateAsync: state.noopAsync }),
  useUnmuteMember: () => ({ isPending: false, mutateAsync: state.noopAsync }),
  useBlockMember: () => ({ isPending: false, mutate: state.noop }),
  useMessageAttachments: (_ch: string, msgId: string) => ({
    data: state.attachmentsByMessage[msgId],
  }),
}));
vi.mock("@/lib/providers/network-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/providers/network-provider")>()),
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  useChannelAlbum: () => ({ data: undefined }),
  useSetChannelAlbum: () => ({ mutate: state.noop, isPending: false }),
}));
vi.mock("@repo/hooks/open-chat-transport", () => ({
  useReportOpenChatTransport: () => undefined,
}));
vi.mock("@/lib/providers/chapter-presence-provider", () => ({
  useChapterPresenceContext: () => ({
    isReady: true,
    statusOf: () => "online",
    lineOf: () => null,
  }),
}));
vi.mock("@/lib/chat/viewer-id", () => ({ useChatViewerId: () => "u1" }));
vi.mock("@/lib/chat/use-chat-channel", () => ({
  useChatChannel: () => ({
    messages: state.messages,
    isLoading: false,
    loadError: null,
    hasOlder: false,
    isLoadingOlder: false,
    olderError: false,
    loadOlder: state.noop,
    loadNewer: state.noopAsyncNum,
    connection: "connected",
    draft: "",
    setDraft: state.noop,
    draftPicks: state.draftPicks,
    setDraftPicks: state.noop,
    typingUsers: state.typingUsers,
    emitTyping: state.noop,
    send: state.noopAsync,
    sendGif: state.noopAsync,
    edit: state.noopAsync,
    delete: state.noopAsync,
    react: state.noopAsync,
    unreact: state.noopAsync,
    retry: state.noop,
    discard: state.noop,
    setPinned: state.noopAsync,
    act: state.noopAsync,
    closePoll: state.noopAsync,
    flag: state.noopAsync,
    removePreview: state.noopAsync,
    sendPoll: state.noopAsyncOk,
    postEvent: state.noopAsyncOk,
    postTask: state.noopAsyncOk,
  }),
}));
vi.mock("@/lib/chat/use-thread-block-list", () => ({
  useThreadBlockList: (messages: ChatMessage[]) => ({
    thread: {
      rows: messages.map((message) => ({ message, visibility: "visible" })),
      heldCount: 0,
    },
    blockState: state.blockState,
  }),
}));
vi.mock("@/lib/address/address", () => ({
  pushAddress: () => undefined,
  closeAddress: () => undefined,
  consumeAddressParam: () => undefined,
  goWithinPage: () => false,
}));
vi.mock("../shell/use-window-form", () => ({
  useWindowForm: () => "wide",
}));
vi.mock("./read-cursor", () => ({
  useReadCursor: () => ({ markRead: state.noop, markUnread: state.noop }),
  useOpenMark: () => null,
  useReceipt: () => state.receipt,
}));
vi.mock("../ui/toast", () => ({ toast: () => undefined }));
vi.mock("./report-dialog", () => ({ ReportDialog: () => null }));
vi.mock("./composer-mentions", () => ({
  useComposerMentions: () => state.mentions,
}));
vi.mock("./composer", () => ({
  Composer: () => null,
  ComposerClosed: () => null,
}));
vi.mock("./message-files", () => ({ MessageFiles: () => null }));
vi.mock("./members-pane", () => ({ MembersPane: () => null }));
vi.mock("./person-pane", () => ({
  PersonPane: ({ userId }: { userId: string }) => (
    <div data-testid="person-pane">{userId}</div>
  ),
}));
vi.mock("./meeting-pane", () => ({
  MeetingPane: () => null,
  MeetingHeaderCard: () => null,
}));
vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  useChannelMeeting: () => state.meeting,
  useMessageToAgenda: () => ({ add: state.noop, addingFrom: null }),
}));

const CHANNEL: ChatChannel = {
  id: "c1",
  name: "general",
  type: "PUBLIC",
  is_read_only: false,
  can_post: true,
} as ChatChannel;

function makeMessage(
  index: number,
  overrides: Partial<ChatMessage> = {},
): ChatMessage {
  const minute = String(index % 60).padStart(2, "0");
  const hour = String(10 + Math.floor(index / 60)).padStart(2, "0");
  const base = normalizeRow({
    id: `m-${index}`,
    channel_id: "c1",
    sender_id: index % 2 === 0 ? "u2" : "u3",
    content:
      index % 5 === 0
        ? `Check **notes** for @Maya Kim and \`task-${index}\``
        : `Message number ${index} with *formatting*`,
    created_at: `2026-12-10T${hour}:${minute}:00.000Z`,
    client_message_id: `client-m-${index}`,
    reply_to_id: index > 0 && index % 10 === 0 ? `m-${index - 1}` : null,
    mentions: index % 5 === 0 ? ["u2"] : [],
  } as Parameters<typeof normalizeRow>[0]);
  return { ...base, ...overrides };
}

describe("row prop stability and lazy message menus", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        "Date",
        "setInterval",
        "clearInterval",
        "setTimeout",
        "clearTimeout",
      ],
    });
    vi.setSystemTime(new Date("2026-12-11T12:00:00.000Z"));
    spies.reset();
    state.receipt = null;
    state.attachmentsByMessage = {};
    state.meeting = {
      id: "e1",
      name: "Chapter meeting",
      start_time: "2026-12-12T18:00:00.000Z",
      end_time: "2026-12-12T19:00:00.000Z",
      agenda: [],
    };
    state.messages = Array.from({ length: 200 }, (_, i) => makeMessage(i));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders only changed rows on append, reaction toggle, and 30s tick with zero menuOf calls while closed", () => {
    const view = render(<Conversation channel={CHANNEL} />);
    expect(spies.messageRowRenders).toBe(200);
    expect(spies.messageBodyRenders).toBe(200);
    expect(spies.menuOfCalls).toBe(0);

    // 1. Appending 1 message renders only the 1 new MessageRow and 1 MessageBody
    spies.reset();
    state.messages = [...state.messages, makeMessage(200)];
    view.rerender(<Conversation channel={CHANNEL} />);
    expect(spies.messageRowRenders).toBe(1);
    expect(spies.messageBodyRenders).toBe(1);
    expect(spies.menuOfCalls).toBe(0);

    // 2. Toggling 1 reaction re-renders only 1 MessageRow and 0 MessageBody instances
    spies.reset();
    const targetIdx = 10;
    state.messages = state.messages.map((m, idx) =>
      idx === targetIdx
        ? { ...m, reactions: { "reaction:👍": ["u1"] } }
        : m,
    );
    view.rerender(<Conversation channel={CHANNEL} />);
    expect(spies.messageRowRenders).toBe(1);
    expect(spies.messageBodyRenders).toBe(0);
    expect(spies.menuOfCalls).toBe(0);

    // 3. Advancing timers by 30s re-renders 0 unrelated MessageRow instances
    spies.reset();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(spies.messageRowRenders).toBe(0);
    expect(spies.messageBodyRenders).toBe(0);
    expect(spies.menuOfCalls).toBe(0);

    // 4. Updating single-row receipt re-renders only the affected row
    spies.reset();
    state.receipt = { messageId: "m-199", status: "read" };
    view.rerender(<Conversation channel={CHANNEL} />);
    expect(spies.messageRowRenders).toBe(1);
    expect(spies.messageBodyRenders).toBe(0);
    expect(spies.menuOfCalls).toBe(0);
  }, 30_000);

  it("updates quote previews only when the reply's parent loads, edits, or deletes", () => {
    const reply = makeMessage(2, {
      id: "m-reply",
      client_message_id: "client-m-reply",
      reply_to_id: "m-parent",
      content: "sounds good",
    });
    const unrelated = makeMessage(1, {
      id: "m-other",
      client_message_id: "client-m-other",
      content: "unrelated message",
    });
    state.messages = [unrelated, reply];

    const view = render(<Conversation channel={CHANNEL} />);
    expect(screen.getByText(MESSAGE_WORDS.originalNotLoaded)).toBeInTheDocument();

    // Parent arrives via loadOlder
    spies.reset();
    const parent = makeMessage(0, {
      id: "m-parent",
      client_message_id: "client-m-parent",
      content: "bring chairs to the hall",
    });
    state.messages = [parent, unrelated, reply];
    view.rerender(<Conversation channel={CHANNEL} />);
    expect(
      screen.queryByText(MESSAGE_WORDS.originalNotLoaded),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: /bring chairs to the hall/ }),
    ).toBeInTheDocument();
    // Only the new parent row + the reply row re-rendered; unrelated stayed memoized.
    expect(spies.messageRowRenders).toBe(2);

    // Parent edits
    spies.reset();
    const editedParent = { ...parent, content: "bring tables instead" };
    state.messages = [editedParent, unrelated, reply];
    view.rerender(<Conversation channel={CHANNEL} />);
    expect(
      screen.getByRole("button", { name: /bring tables instead/ }),
    ).toBeInTheDocument();
    expect(spies.messageRowRenders).toBe(2);

    // Parent deletes
    spies.reset();
    const deletedParent = { ...editedParent, is_deleted: true, content: "" };
    state.messages = [deletedParent, unrelated, reply];
    view.rerender(<Conversation channel={CHANNEL} />);
    expect(
      screen.getByRole("button", { name: /deleted/i }),
    ).toBeInTheDocument();
    expect(spies.messageRowRenders).toBe(2);
  });

  it("opens member profile on mention chip click and keeps role chips non-clickable", () => {
    state.messages = [
      makeMessage(0, {
        id: "m-mention",
        client_message_id: "client-m-mention",
        content: "Hey @Maya Kim and @Brothers check this",
        mentions: ["u2"],
      }),
    ];
    render(<Conversation channel={CHANNEL} />);
    expect(screen.queryByRole("button", { name: "@Brothers" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "@Maya Kim" }));
    expect(screen.getByTestId("person-pane")).toHaveTextContent("u2");
  });

  it("expires agenda offers on 30s ticks, updates day-owner labels, and hides Add to agenda after end_time", () => {
    const now = new Date("2026-12-11T23:59:30.000Z");
    vi.setSystemTime(now);
    state.meeting = {
      id: "e1",
      name: "Chapter meeting",
      start_time: "2026-12-12T18:00:00.000Z",
      end_time: "2026-12-12T19:00:00.000Z",
      agenda: [
        {
          id: "item-1",
          text: "Budget review",
          from_message: { channel_id: "c1", message_id: "m-on-agenda" },
        },
      ],
    };
    const onAgendaMsg = makeMessage(0, {
      id: "m-on-agenda",
      client_message_id: "client-on-agenda",
      sender_id: "u2",
      content: "Budget review for next quarter",
      created_at: "2026-12-11T10:00:00.000Z",
    });
    const offerMsg = makeMessage(1, {
      id: "m-offer",
      client_message_id: "client-offer",
      sender_id: "u1",
      content: "Can we discuss the rush budget at the meeting?",
      created_at: now.toISOString(),
    });
    const plainMsg = makeMessage(2, {
      id: "m-plain",
      client_message_id: "client-plain",
      sender_id: "u2",
      content: "Just saying hello",
      created_at: now.toISOString(),
    });
    state.messages = [onAgendaMsg, offerMsg, plainMsg];

    render(<Conversation channel={CHANNEL} />);
    expect(
      screen.getByRole("button", { name: /Add to .*agenda/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /On .*agenda/i }),
    ).toBeInTheDocument();

    // Advance past AGENDA_OFFER_MINUTES: offer expires, unrelated MessageRow does not re-render
    spies.reset();
    act(() => {
      vi.advanceTimersByTime((AGENDA_OFFER_MINUTES + 1) * 60_000);
    });
    expect(
      screen.queryByRole("button", { name: /Add to .*agenda/i }),
    ).toBeNull();
    // On-agenda label still present (and updated via useNowDate)
    expect(
      screen.getByRole("button", { name: /On .*agenda/i }),
    ).toBeInTheDocument();
    // Unrelated MessageRows never re-rendered on ticks
    expect(spies.messageRowRenders).toBe(0);

    // Advance past meeting.end_time: opening a message menu hides "Add to agenda"
    vi.setSystemTime(new Date("2026-12-12T19:05:00.000Z"));
    const menuButtons = screen.getAllByRole("button", {
      name: MESSAGE_MENU_WORDS.menuLabel,
    });
    fireEvent.pointerDown(menuButtons[2]!);
    fireEvent.click(menuButtons[2]!);
    expect(spies.menuOfCalls).toBeGreaterThan(0);
    expect(
      screen.queryByRole("menuitem", {
        name: MESSAGE_MENU_ROW_LABELS.addToAgenda,
      }),
    ).toBeNull();
  });

  it("opens MoreMenu and ContextMenu lazily with exact entries including Download photo", () => {
    state.attachmentsByMessage["m-photo"] = [
      {
        id: "a1",
        message_id: "m-photo",
        filename: "IMG_1.jpg",
        content_type: "image/jpeg",
        download_url: "https://storage.example.test/a1",
      },
    ];
    state.messages = [
      makeMessage(0, {
        id: "m-photo",
        client_message_id: "client-m-photo",
        content: "Photo from tonight",
        attachment_count: 1,
      }),
    ];

    render(<Conversation channel={CHANNEL} />);
    expect(spies.menuOfCalls).toBe(0);

    // Hover MoreMenu opens lazily and includes Download photo
    const moreBtn = screen.getByRole("button", {
      name: MESSAGE_MENU_WORDS.menuLabel,
    });
    fireEvent.pointerDown(moreBtn);
    fireEvent.click(moreBtn);
    expect(spies.menuOfCalls).toBeGreaterThan(0);
    expect(
      screen.getByRole("menuitem", { name: "Download photo" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });

    // Right-click ContextMenu also opens lazily with Download photo
    spies.reset();
    const row = document.querySelector('[data-message-id="m-photo"]')!;
    fireEvent.contextMenu(row);
    expect(spies.menuOfCalls).toBeGreaterThan(0);
    expect(
      screen.getByRole("menuitem", { name: "Download photo" }),
    ).toBeInTheDocument();
  });
});
