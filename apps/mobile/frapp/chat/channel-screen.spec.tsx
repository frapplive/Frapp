import type { ComposerHold } from "@repo/chat-core/composer-hold";
import {
  sharedDocumentCard,
  sharedEventCard,
} from "@repo/hooks/composer-form-cards";
import { stageCard, receiveStagedCard } from "@repo/chat-core/staged-card";
import { stageWords } from "@repo/chat-core/staged-words";
import { minutesComposerCard } from "@repo/chat-core/composer-card";
import { minutesArrivalRoute } from "../resources/open-file";
import { FOLLOW_ARRIVALS_WITHIN } from "@/lib/chat/use-jump-to-latest";
import { JUMP_RETRY_MS } from "@/lib/chat/use-jump-to-message";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNEL_MEETING_WORDS } from "@repo/hooks/channel-meeting";
import type { ChatMessage } from "@repo/chat-core/types";

const state = vi.hoisted(() => ({
  /** What holds the composer (`useComposerHold`, #8299). */
  hold: null as ComposerHold | null,
  isCouncil: false,
  /** The Important strip (`useImportantMessages`), #7871. */
  important: {
    total: 0,
    next: null as null | {
      id: string;
      created_at: string;
      flagged_at: string;
      sender_id: string;
      author_name: string | null;
      excerpt: string;
    },
    markSeen: vi.fn(),
    reportVisible: vi.fn(),
    dismiss: vi.fn(),
  },
  /** Each refresh of a task's mentions list after a send (#7062). */
  refreshedMentions: [] as string[],
  scrolledTo: [] as string[],
  /** Where each recorded jump put its row (`useJumpToMessage`'s placement). */
  placements: [] as unknown[],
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
  blockList: {
    status: "ready" as "ready" | "loading" | "unavailable",
    retry: vi.fn(),
    isRetrying: false,
    isPaused: false,
  },
  blockState: {
    status: "ready" as const,
    ids: new Set<string>(),
    unblocked: new Set<string>(),
    cleared: new Set<string>(),
  },
  /** Draws the conversation again, as `useChatChannel`'s state would. */
  rerender: (() => undefined) as () => void,
  refetchChannels: vi.fn() as () => unknown,
  /** The list's last read failed; the rows it held stay. */
  channelsFailed: false,
  /** Who the composer's `@` offers (`useMentionPickerSources`). */
  pickerMembers: [] as { user_id: string; display_name: string }[],
  permissions: [] as string[],
  report:
    vi.fn<
      (
        input: unknown,
        handlers: { onSuccess: (result: unknown) => void },
      ) => void
    >(),
  reportConversation: vi.fn(),
  /** Who the API says reads it. */
  reportTo: "officers",
  markUnread: vi.fn(),
  copied: [] as string[],
  copiedPhotos: [] as unknown[],
  /** Who can read the conversation (`useConversationReaders`). */
  readers: null as string[] | null,
  makeEvent: vi.fn(),
  /** Whom a card's Make the event is for (`find-time-schedule-screen.spec`). */
  makesEventFor: null as null | { channel: object; readers: string[] | null },
  /** The kit each card was drawn with (`MessageCard` is stood in for). */
  cardKits: [] as Array<Record<string, unknown>>,
  /** What a card asks when it opens (`useShowFromTop`). */
  showFromTop: undefined as ((messageId: string) => void) | undefined,
  /** What `useChatBackground` resolved for the channel, by channel id. */
  background: {} as Record<string, { paint: string; photo_url: null }>,
  /** The chapter default's read, while a guess asks for it. */
  chapterDefault: undefined as { paint: string; photo_url: null } | undefined,
  /** A direct conversation's menu (#6981). */
  pinnedIds: new Set<string>(),
  pinToTop: vi.fn(),
  leave: vi.fn<
    (id: string, on?: { onSuccess?: () => void }) => Promise<unknown>
  >(() => Promise.resolve()),
  rename: vi.fn(),
  /** Delete channel's request, from the header More's typed-name dialog. */
  deleteChannel: vi.fn<(channelId: string) => Promise<unknown>>(),
  pickLevel: vi.fn(),
  markChannelRead: vi.fn(),
  /** The member's notification levels, as the menus read them (#7899). */
  levels: [] as Record<string, unknown>[],
  receipt: null as { messageId: string; status: "sent" | "read" } | null,
  /** Forward (#7028): the request, the cache it merges into, the link. */
  forwardSend: vi.fn<(input: Record<string, unknown>) => Promise<unknown>>(),
  merged: [] as unknown[],
  /** What the merge made of a loaded cache, and of none. */
  mergedInto: [] as unknown[],
  offline: false,
  /** The house, for who moved in (#6560). */
  house: undefined as undefined | { members: Record<string, unknown>[] },
  /** Save to Photos (#7567): each message's files, and what was saved. */
  attachments: {} as Record<string, unknown[]>,
  savedPhotos: [] as unknown[],
  /** Remind me (#7038). */
  setReminder: vi.fn<(messageId: string, at: Date) => void>(),
  /** What is new in the other chats, beside Back. */
  counts: { pings: 0, conversations: 0 },
  countsBut: undefined as string | undefined,
}));

vi.mock("@repo/hooks/tab-counts", () => ({
  useChatTabCounts: (but?: string) => {
    state.countsBut = but;
    return state.counts;
  },
}));

vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({ access: { kind: "chapter" } }),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "member-a" }),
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
const keyboardDrag = vi.hoisted(() => ({
  onScrollBeginDrag: vi.fn(),
  onScrollEndDrag: vi.fn(),
}));
vi.mock("@/lib/keyboard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/keyboard")>()),
  useKeyboardDrag: () => keyboardDrag,
}));
const lastChannel = vi.hoisted(() => ({ keep: vi.fn() }));
vi.mock("@/lib/chat/last-channel", () => ({
  useKeepLastChannel: lastChannel.keep,
}));
// Each message drawn asks for its hold once, so this counts the rows drawn.
const rowsDrawn = vi.hoisted(() => ({ count: 0 }));
vi.mock("./row-press", async (importOriginal) => {
  const real = await importOriginal<typeof import("./row-press")>();
  return {
    ...real,
    useRowHold: (...args: Parameters<typeof real.useRowHold>) => {
      rowsDrawn.count += 1;
      return real.useRowHold(...args);
    },
  };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// The rename form (`useNameConversationForm`) reads the mutation from its own
// module, so it is stubbed there as well as on the barrel.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelMembers: () => ({ data: undefined }),
  useNameGroupConversation: () => ({
    mutate: state.rename,
    isPending: false,
  }),
  // A forward's Send goes through `useChannelPass`
  // (`@repo/hooks/channel-pass`), which reads these from this module.
  useForwardMessage: () => ({ mutateAsync: state.forwardSend }),
  // A conversation's header More reads and writes these in the shared menu
  // model (`@repo/hooks/channel-row-menu`, #7899).
  useChannelNotificationPreferences: () => ({ data: state.levels }),
  useSetChannelNotificationLevel: () => ({
    mutate: (input: { level: string }) => state.pickLevel(input.level),
  }),
  useSetChannelMute: () => ({ mutate: vi.fn() }),
  useMarkChannelRead: () => ({ mutate: state.markChannelRead }),
  // The Forward picker's list, read in the shared hook
  // (`@repo/hooks/use-forward-destinations`, #7062).
  useChannels: () => ({
    data: state.channels,
    isError: state.channelsFailed,
    isFetching: false,
    fetchStatus: "idle",
    refetch: state.refetchChannels,
  }),
  // Imported authors' own pictures (#1231): none here.
  useAuthorAvatars: () => ({ data: undefined }),
}));
vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => {
  const { nothingShared } =
    await import("@repo/hooks/shared-conversation-fixtures");
  return {
    ...(await importOriginal<
      typeof import("@repo/hooks/shared-conversations")
    >()),
    ...nothingShared(await import("@repo/hooks/use-chat")),
  };
});
// Not a public path of `@repo/hooks`, so mocked by its file.
vi.mock(
  "../../../../packages/hooks/src/use-chat-sidebar",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../../packages/hooks/src/use-chat-sidebar")
    >()),
    useSidebarPreferences: () => ({ pinnedIds: state.pinnedIds }),
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: state.pinToTop }),
  }),
);
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => state.permissions,
  useViewerUserId: () => "u2",
}));
// The default channel's moved-in tiles (#6560): their own spec covers them.
vi.mock("@repo/hooks/use-house", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-house")>()),
  useHouse: ({ enabled }: { enabled?: boolean } = {}) => ({
    data: enabled ? state.house : undefined,
  }),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => {
  const roles = { data: [{ name: "Treasurer" }] };
  return {
    ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
    useMentionRoles: () => roles,
  };
});
// What the header's menu opens beside it has its own specs; here, the rows.
// Delete channel's typed-name dialog is drawn for real: where it lands after
// is this screen's (`useConversationMenu`'s `onDeleted`).
vi.mock("./new-channel-sheet", () => ({ NewChannelSheet: () => null }));
vi.mock("./category-access-sheet", () => ({ CategoryAccessSheet: () => null }));
vi.mock("./category-dialogs", () => ({ CategoryDialogs: () => null }));
// What the screen hands the plus's GIF; the plus itself is real.
const gifWire = vi.hoisted(() => ({
  takeReply: null as
    null | (() => { replyToId: string; giveBack: () => void } | null),
  stage: null as null | ((gif: never) => boolean),
  send: null as null | ((gif: never) => Promise<unknown>),
}));
vi.mock("./composer-attach", async (importOriginal) => {
  const real = await importOriginal<typeof import("./composer-attach")>();
  return {
    ...real,
    useComposerAttach: (...args: Parameters<typeof real.useComposerAttach>) => {
      gifWire.takeReply = args[3] ?? null;
      gifWire.stage = (args[5] ?? null) as typeof gifWire.stage;
      gifWire.send = args[0].sendGif as typeof gifWire.send;
      return real.useComposerAttach(...args);
    },
  };
});
/** On, the names and the roster catch-up are the real hooks (#8288). */
const liveRoster = vi.hoisted(() => ({ on: false }));
/** The names the app holds, for what the conversation checks about its own. */
const heldNames = vi.hoisted(() => ({
  current: {} as Record<string, string>,
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => {
  const real = await importOriginal<typeof import("@repo/hooks/use-members")>();
  // The same each time until one is learned, as the hooks' are: new ones draw
  // every row again.
  const namesNow = () => ({
    byId: { u1: "Jordan Ellis", u2: "Sam Rivera", u3: "Ava Stone" },
    typistLabelFor: (id: string) =>
      ({ u1: "Jordan Ellis", u2: "Sam Rivera", u4: "Member u4" })[id] ?? null,
    nicknameFor: () => null,
    nameFor: (id: string) =>
      ({ u1: "Jordan Ellis", u2: "Sam Rivera" })[id] ?? null,
    chatNameFor: (id: string) =>
      ({ u1: "Jordan Ellis", u2: "Sam Rivera" })[id] ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
    roleColorFor: (id: string) => state.roleColors[id] ?? null,
  });
  let names = { of: heldNames.current, all: namesNow() };
  const roster = { data: [] };
  return {
    ...real,
    // The Forward picker's names, read in the shared hook (#7062), and who
    // is typing's (`useTypingRow`).
    useMemberDisplayNames: () => {
      if (liveRoster.on) return real.useMemberDisplayNames();
      if (names.of !== heldNames.current) {
        names = { of: heldNames.current, all: namesNow() };
      }
      return names.all;
    },
    useChapterRoster: (...args: Parameters<typeof real.useChapterRoster>) =>
      liveRoster.on ? real.useChapterRoster(...args) : roster,
    useHeldRoster: () =>
      liveRoster.on
        ? real.useHeldRoster()
        : {
            nameOf: (id: string) => heldNames.current[id],
            readAt: () => null,
          },
    useRosterCatchUp: (...args: Parameters<typeof real.useRosterCatchUp>) => {
      if (liveRoster.on) real.useRosterCatchUp(...args);
    },
  };
});
// The crest is a bundled image, which only Metro reads.
vi.mock("./system-avatar", () => ({ systemAvatar: () => 1 }));

// Who may ask (#7997): off unless a test turns it on, so each ⋯ reads as
// it did for a member without Frapp Intelligence.
const askAccess = vi.hoisted(() => ({ current: "no" as "yes" | "no" }));
const startThread = vi.hoisted(() => vi.fn(() => "t-new"));
vi.mock("@/frapp/ask/ask-access", () => ({
  useMayAsk: () => askAccess.current,
}));
// Send later's line and hook read the scheduled list (their own spec).
const scheduled = vi.hoisted(() => ({ line: null as string | null }));
vi.mock("./scheduled", async () => {
  const { Text } = await import("react-native");
  return {
    Scheduled: ({
      children,
    }: {
      children: (line: React.ReactNode) => React.ReactNode;
    }) => children(scheduled.line ? <Text>{scheduled.line}</Text> : null),
  };
});
// What signing in left to settle reads the account's devices (its own spec).
vi.mock("./signed-in-card", () => ({ SignedInCard: "SignedInCard" }));
// Asking from the composer (#8076): no Ask unless a test hands one.
const channelAskSend = vi.hoisted(() => ({
  current: null as ((question: string, after: string | null) => void) | null,
}));
vi.mock("../ask/ask-in-channel", () => ({
  useChannelAsk: () => ({
    access: channelAskSend.current ? "yes" : "no",
    send: channelAskSend.current,
    busy: false,
    store: null,
    dismiss: () => undefined,
  }),
  ChannelAskStage: ({ children }: { children: unknown }) => children,
  AskPlacement: ({ children }: { children: unknown }) => children,
  AskTurnsUnder: () => null,
}));
// What the post wiring is handed, and hands back (#7370).
const askWire = vi.hoisted(() => ({
  setTarget: null as ((target: unknown) => void) | null,
  /** What the conversation does once the answer has posted. */
  posted: null as {
    clearDraft: () => void;
    sendNote: (note: string, picks: unknown[]) => void;
  } | null,
  askPost: null as object | null,
  failure: null as { line: string; retry: boolean } | null,
  cancel: vi.fn(),
}));
vi.mock("@repo/hooks/ask-channel-turns", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/ask-channel-turns")>()),
  useAskPostInComposer: (
    input: { setTarget: (target: unknown) => void } & NonNullable<
      typeof askWire.posted
    >,
  ) => {
    askWire.setTarget = input.setTarget;
    askWire.posted = input;
    return { askPost: askWire.askPost, cancel: askWire.cancel };
  },
}));
// The background's reads (`@repo/hooks/conversation-background`).
// A document card's reach line (#8187) reads the API; set per test.
const reach = vi.hoisted(() => ({
  value: undefined as { members: number; cant_open: number } | undefined,
}));
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-documents")>()),
  useDocumentChannelReach: (documentId: string | null) => ({
    data: documentId ? reach.value : undefined,
  }),
}));
// A shared event's reach line (#8279) reads the API; set per test.
const eventReach = vi.hoisted(() => ({
  value: undefined as
    | {
        members: number;
        left_out: string[];
        can_invite: boolean;
        can_require: boolean;
      }
    | undefined,
}));
vi.mock("@repo/hooks/use-event-reach", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-reach")>()),
  useEventChannelReach: (eventId: string | null) => ({
    data: eventId ? eventReach.value : undefined,
  }),
}));
// The Invite sheet writes through the API; its props are what's checked.
const invite = vi.hoisted(() => ({
  props: null as { open: boolean; eventId: string } | null,
}));
vi.mock("./event-invite-sheet", () => ({
  EventInviteSheet: (props: { open: boolean; eventId: string }) => {
    invite.props = props;
    return null;
  },
}));
vi.mock("@repo/hooks/use-chat-background", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks/use-chat-background")>(
    "@repo/hooks/use-chat-background",
  )),
  // A loading conversation's chapter default: not read here.
  useChapterChatBackgroundWhile: (needed: boolean) => ({
    data: needed ? state.chapterDefault : undefined,
  }),
  useChatBackground: (channelId: string | null) => ({
    data: channelId ? state.background[channelId] : undefined,
  }),
  useHolidayFlair: () => state.flairOn,
  useHanukkahCandles: () => null,
}));
vi.mock("@repo/hooks/use-chapters", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks/use-chapters")>(
    "@repo/hooks/use-chapters",
  )),
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock("./find-time-schedule", () => ({
  useOpenFindTimeSchedule: (channel: object, readers: string[] | null) => {
    state.makesEventFor = { channel, readers };
    return state.makeEvent;
  },
}));
vi.mock("@repo/hooks", async () => {
  const members = await import("@repo/hooks/use-members");
  const { FrappClientProvider } =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const newMessages = await vi.importActual<
    typeof import("@repo/hooks/new-messages")
  >("@repo/hooks/new-messages");
  const useNew = await vi.importActual<
    typeof import("@repo/hooks/use-new-messages")
  >("@repo/hooks/use-new-messages");
  const { useListMoving } = await vi.importActual<
    typeof import("@repo/hooks/use-list-moving")
  >("@repo/hooks/use-list-moving");
  const { arrivalDays, placeMovedIn } = await vi.importActual<
    typeof import("@repo/hooks/join-steps")
  >("@repo/hooks/join-steps");
  const rowActions = await vi.importActual<
    typeof import("@repo/hooks/channel-row-actions")
  >("@repo/hooks/channel-row-actions");
  const hide = await vi.importActual<
    typeof import("@repo/hooks/hide-conversation")
  >("@repo/hooks/hide-conversation");
  const naming = await vi.importActual<
    typeof import("@repo/hooks/name-conversation")
  >("@repo/hooks/name-conversation");
  // The shared menu model and the rules it reads (#7899).
  const rowMenu = await vi.importActual<
    typeof import("@repo/hooks/channel-row-menu")
  >("@repo/hooks/channel-row-menu");
  const sidebarRules = await vi.importActual<
    typeof import("@repo/hooks/channel-sidebar")
  >("@repo/hooks/channel-sidebar");
  const typing = await vi.importActual<
    typeof import("@repo/hooks/use-typing-row")
  >("@repo/hooks/use-typing-row");
  const words =
    await vi.importActual<typeof import("@repo/validation")>(
      "@repo/validation",
    );
  const { betweenChaptersHooks } = await import("@/test/between-chapters");
  return {
    ...(await betweenChaptersHooks({
      useChannels: () => ({
        data: state.channels,
        isError: state.channelsFailed,
        isFetching: false,
        fetchStatus: "idle",
        refetch: state.refetchChannels,
      }),
      useChannelUnreadCounts: () => ({ data: [], isError: false }),
    })),
    useListMoving,
    arrivalDays,
    placeMovedIn,
    ASK_TURNS_ABOVE_ALL: "",
    // Send later's hook schedules through the API (`scheduled.spec.tsx`).
    useComposerSendLater: () => ({ offline: false, schedule: vi.fn() }),
    useComposerHold: () => state.hold,
    useIsCouncil: () => state.isCouncil,
    useImportantMessages: () => state.important,
    useAskThreads: () => ({ startThread }),
    // Asking Frapp here has its own spec (`ask/ask-in-channel.spec`).
    useAskPostStage: () => ({
      turnId: null,
      turn: null,
      flow: {
        stage: "idle",
        restricted: [],
        changed: false,
        failure: askWire.failure,
        start: () => undefined,
      },
      posted: 0,
      stage: () => undefined,
      cancel: () => undefined,
    }),
    ...names,
    ...hide,
    ...naming,
    ...rowActions,
    useChannelRowMenuModel: rowMenu.useChannelRowMenuModel,
    useTypingRow: typing.useTypingRow,
    countsLookUnread: sidebarRules.countsLookUnread,
    sidebarUnreadCounts: sidebarRules.sidebarUnreadCounts,
    useCategories: () => ({ data: [] }),
    useCategoryActions: () => ({ rename: vi.fn(), remove: vi.fn() }),
    useViewerUserId: () => "u2",
    useNotificationLevel: () => ({
      known: true,
      picked: "all",
      nowLabel: words.CHANNEL_DEFAULT_LEVEL_LABELS.all,
      shownLabel: words.CHANNEL_DEFAULT_LEVEL_LABELS.all,
      levels: [
        { value: "all", label: words.CHANNEL_DEFAULT_LEVEL_LABELS.all },
        { value: "off", label: words.CHANNEL_DEFAULT_LEVEL_LABELS.off },
      ],
      pick: state.pickLevel,
    }),
    useSidebarPreferences: () => ({ pinnedIds: state.pinnedIds }),
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: state.pinToTop }),
    useLeaveChannel: () => ({ mutateAsync: state.leave }),
    useDeleteChannel: () => ({
      mutateAsync: state.deleteChannel,
      isPending: false,
    }),
    ...newMessages,
    ...useNew,
    MARK_AS_READ_LABEL: rowActions.MARK_AS_READ_LABEL,
    useChapterAccent: () => null,
    // The composer's plus (#6995): its own spec covers it.
    useRequestChatUploadUrls: () => ({ mutateAsync: vi.fn() }),
    useGifAvailability: () => ({ available: false, provider: "" }),
    // Today's rows the sheet gained (#7590): the GIF star's reads and the
    // moderation forms' hooks, which a closed form still calls.
    useGifFavorites: () => ({ isStarred: () => false }),
    useAutoplayGifs: () => true,
    useToggleMessageGifFavorite: () => ({ mutate: vi.fn() }),
    useMemberByUserId: () => ({ data: undefined }),
    useTimeOutMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useLiftChatTimeout: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useMuteMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useUnmuteMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useBlockMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    // The plus's Poll row (4g2) reads the chapter's modules.
    useChapterModulesRead: () => ({
      status: "ready",
      isEnabled: () => true,
      pollsEnabled: true,
      retry: vi.fn(),
    }),
    // Read only when a video's link has expired (`photo-viewer.spec.tsx`).
    useFreshMessageAttachments: () => ({ mutateAsync: vi.fn() }),
    useMessageAttachments: (
      _channelId: string,
      messageId: string,
      enabled: boolean,
    ) => ({ data: enabled ? state.attachments[messageId] : undefined }),
    useReportMessage: () => ({ mutate: state.report, isPending: false }),
    useReportOutside: () => ({
      mutate: state.reportConversation,
      isPending: false,
    }),
    useChatOnly: () => false,
    useCurrentChapter: () => ({ data: undefined }),
    FrappClientProvider,
    useRosterCatchUp: members.useRosterCatchUp,
    useMemberDisplayNames: members.useMemberDisplayNames,
    useChapterRoster: () => ({ data: [] }),
    useChannelMembers: () => ({ data: undefined }),
    useConversationReaders: () => state.readers,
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
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/use-mention-picker-sources", () => ({
  useMentionPickerSources: () => ({
    members: state.pickerMembers,
    roles: [],
    spacedNames: [],
  }),
}));
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // The `+` list's reads, which need a query client.
  useRecordMentionsOn: () => ({
    tasks: false,
    events: false,
    documents: false,
    any: false,
  }),
  useRecordMentionOptions: () => ({ options: [], isLoading: false }),
  useRecordMentionLabelFor: () => (target: { id: string }) => target.id,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => (content: string) =>
    state.refreshedMentions.push(content),
}));
vi.mock("@tanstack/react-query", async () => {
  const real = await vi.importActual<typeof import("@tanstack/react-query")>(
    "@tanstack/react-query",
  );
  return {
    ...real,
    useQueryClient: () =>
      liveRoster.on
        ? real.useQueryClient()
        : {
            setQueryData: (
              key: unknown,
              update: (cache: unknown) => unknown,
            ) => {
              state.merged.push(key);
              state.mergedInto.push(
                update({ loaded: true }),
                update(undefined),
              );
            },
          },
  };
});

// The merge itself is chat-core's (`cache.spec`); here, that the forward's
// row is handed to it.
vi.mock("@repo/chat-core/cache", async () => ({
  ...(await vi.importActual<typeof import("@repo/chat-core/cache")>(
    "@repo/chat-core/cache",
  )),
  mergeServerRow: (cache: unknown, row: unknown) => ({ cache, row }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("expo-clipboard", () => ({
  setStringAsync: async (text: string) => {
    state.copied.push(text);
    return true;
  },
}));
vi.mock("@repo/hooks/use-message-reminders", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks/use-message-reminders")>(
    "@repo/hooks/use-message-reminders",
  )),
  useRemindMe: () => state.setReminder,
}));
/** The channel's next meeting (#7689), and its "Add to agenda". */
const meetingState = vi.hoisted(() => ({
  meeting: null as null | Record<string, unknown>,
  add: vi.fn(),
}));
vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  useChannelMeeting: () => meetingState.meeting,
  useMessageToAgenda: () => ({ add: meetingState.add, addingFrom: null }),
}));
vi.mock("@repo/hooks/open-chat-transport", () => ({
  useReportOpenChatTransport: (status: unknown) => state.reported.push(status),
}));
vi.mock("@/lib/save-photos", () => ({
  CAMERA_ROLL_NAME: "Photos",
  canSavePhotos: () => true,
  savePhotos: async (photos: unknown[]) => {
    state.savedPhotos.push(...photos);
    return { kind: "saved", saved: photos.length };
  },
}));
vi.mock("@/frapp/ui/copy-image", () => ({
  copyImage: async (photo: { id: string }) => {
    state.copiedPhotos.push(photo.id);
  },
  useCopyImage: () => null,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: {
      line: string;
      action?: { label: string; onAction: () => void };
    }) => {
      state.toasts.push(message.line);
      albumState.toastAction = message.action ?? null;
    },
  ),
}));
/** The album offer under a burst of the viewer's photos (#6892). */
const albumState = vi.hoisted(() => ({
  /** The channel's album switch as `useChannelAlbum` reads it. */
  album: null as null | Record<string, unknown>,
  keep: vi.fn<
    (
      input: { channelId: string; following: boolean },
      handlers: {
        onSuccess: (kept: unknown) => void;
        onError: (error: unknown) => void;
      },
    ) => void
  >(),
  dialog: null as null | {
    channelId: string;
    channelName: string;
    burst: { key: string; messageIds: readonly string[] } | null;
    onClose: () => void;
    onMade: (album: { id: string; title: string }) => void;
  },
  toastAction: null as null | { label: string; onAction: () => void },
}));
// The rule and the offer's wiring are the shared hooks', run for real; the
// channel's album read and its switch are stood in for.
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  useChannelAlbum: (_channelId: string, options?: { enabled?: boolean }) => ({
    data: options?.enabled === false ? undefined : albumState.album,
  }),
  useSetChannelAlbum: () => ({ mutate: albumState.keep, isPending: false }),
}));
// The dialog has its own spec (`album-offer.spec.tsx`): here, what it is
// handed and what the screen does once the album is made.
vi.mock("@repo/hooks/conversation-receipt", () => ({
  useReceipt: () => state.receipt,
}));
vi.mock("./album-offer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./album-offer")>()),
  MakeAlbumDialog: (props: NonNullable<typeof albumState.dialog>) => {
    albumState.dialog = props;
    return null;
  },
}));
// Records where the timeline scrolls: the stand-in list has no scroll of its
// own to read back.
vi.mock("@/lib/chat/use-jump-to-message", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  const actual = await vi.importActual<
    typeof import("@/lib/chat/use-jump-to-message")
  >("@/lib/chat/use-jump-to-message");
  return {
    ...actual,
    useJumpToMessage: (...args: Parameters<typeof actual.useJumpToMessage>) => {
      const jump = actual.useJumpToMessage(...args);
      const { jumpToMessage } = jump;
      const recorded = React.useCallback(
        (id: string, placement?: Parameters<typeof jumpToMessage>[1]) => {
          state.scrolledTo.push(id);
          state.placements.push(placement);
          jumpToMessage(id, placement);
        },
        [jumpToMessage],
      );
      return { ...jump, jumpToMessage: recorded };
    },
  };
});
vi.mock("./message-card", async () => {
  const { useShowFromTop } = await import("./show-from-top");
  return {
    MessageCard: ({ kit }: { kit: Record<string, unknown> }) => {
      state.cardKits.push(kit);
      state.showFromTop = useShowFromTop();
      return null;
    },
  };
});
vi.mock("@/lib/chat/use-chat-channel", async () => {
  const { useReducer } = await import("react");
  return {
    // Draws again when a test's stand-in changes the channel's state, as
    // the hook's own state would.
    useChatChannel: () => {
      const [, bump] = useReducer((count: number) => count + 1, 0);
      state.rerender = bump;
      return state.chat;
    },
  };
});
vi.mock("@/lib/chat/use-thread-block-list", async () => {
  const { useMemo } = await import("react");
  return {
    useThreadBlockList: (messages: ChatMessage[]) => {
      const { hideDeleted, held: heldCount } = state;
      return {
        // The same rows until the messages change, as the hook's own are.
        thread: useMemo(
          () => ({
            rows: messages
              .filter((message) => !(hideDeleted && message.is_deleted))
              .map((message) => ({ message, visibility: "visible" })),
            heldCount,
          }),
          [messages, hideDeleted, heldCount],
        ),
        blockState: state.blockState,
        blockList: state.blockList,
      };
    },
  };
});

import { BLOCK_LIST_WAITING_FOR_NETWORK } from "@repo/chat-core/block-copy";
import { CONVERSATION_READ_STATUS_LABEL } from "@repo/chat-core/channel-preview";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
  stageFirstMessage,
} from "@repo/chat-core/first-message";
import {
  backLabel,
  REQUESTS_ALL,
  CHANNEL_DEFAULT_LEVEL_LABELS,
  CHANNEL_LIST_WORDS,
  CHANNEL_VIEW_WORDS,
  CHAT_PICKER_WORDS,
  COMPOSER_CARD_WORDS,
  COMPOSER_WORDS,
  CONTROL_WORDS,
  ASK_POST_COPY,
  CONVERSATION_MENU_WORDS,
  END_MUTE_LABEL,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  NO_DRAFT_PICKS,
  MUTE_FOR_A_WHILE_LABEL,
  FIRST_MESSAGE_WORDS,
  MESSAGES_PAGE_WORDS,
  SHELL_WORDS,
  TAB_COUNT_WORDS,
  moreLabel,
  PHOTOS_COPY,
  REACTORS_WORDS,
  REMINDER_WORDS,
  SIDE_PANE_WORDS,
  SYSTEM_SENDER_ID,
  taskMentionToken,
  EMPTY_PLACES,
  NEW_SHARED_GROUP_REFUSED,
} from "@repo/validation";
import {
  DELETE_MESSAGE_CONFIRM_LABEL,
  DELETE_MESSAGE_CONFIRM_TITLE,
} from "@repo/chat-core/message-actions";
import {
  REPORT_FORM_PROMPT,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_TITLE,
} from "@repo/chat-core/report-copy";
import { PHONE_QUICK_ROW } from "@/lib/chat/emoji-choices";
import { SEE_WHO_REACTED_A11Y_LABEL } from "@/lib/chat/see-reactions";
import {
  HIDE_CONVERSATION_CONFIRM_ACTION,
  HIDE_CONVERSATION_FAILED_TITLE,
  HIDE_CONVERSATION_LABEL,
  hideConversationConfirmTitle,
} from "@repo/hooks/hide-conversation";
import { errorCopy, MemberFacingError } from "@repo/hooks/error-copy";
import {
  CHANNEL_DETAILS_LABEL,
  CHANNEL_NOTIFICATIONS_LABEL,
  COPY_CHANNEL_LINK_LABEL,
  DELETE_CHANNEL_LABEL,
  EDIT_CHANNEL_LABEL,
} from "@repo/hooks/channel-row-actions";
import { LIST_RESTS_AFTER_MS } from "@repo/hooks/use-list-moving";
import { MESSAGE_REMINDER_PRESETS } from "@repo/hooks/use-message-reminders";
import {
  NavigationContext,
  NavigationRouteContext,
} from "expo-router/react-navigation";
import * as Sentry from "@sentry/react-native";
import {
  FlatList,
  Keyboard,
  type KeyboardEvent,
  Platform,
  ScrollView,
  StyleSheet,
} from "react-native";
import * as expoRouter from "expo-router";
import {
  CHANNEL_UNAVAILABLE_BODY,
  CHANNEL_UNAVAILABLE_TITLE,
} from "@repo/chat-core/join-denied";
import { NEW_MESSAGES_DIVIDER_LABEL } from "@repo/hooks/new-messages";
import { resetLockedChannelsForTests } from "@repo/chat-core/density";
import {
  stageForward,
  receiveStagedForward,
} from "@repo/chat-core/staged-forward";
import {
  CLOSE_SIGNUP_CONFIRM_BODY,
  CLOSE_SIGNUP_CONFIRM_LABEL,
  CLOSE_SIGNUP_CONFIRM_TITLE,
  CLOSE_SIGNUP_LABEL,
} from "@repo/chat-core/signups";
import { chatMessagesKey } from "@repo/chat-core/types";
import {
  FORWARD_DONE_ANNOUNCEMENT,
  FORWARD_SHEET_TITLE,
  FORWARD_UNAVAILABLE_BODY,
} from "@repo/hooks/forward-destinations";
import { dayDividerLabel } from "@repo/chat-core/grouping";
import {
  resetChatDensityForTests,
  setChannelDensity,
  setChatDensity,
} from "@/lib/chat/chat-density";
import {
  ALBUM_OFFER_WORDS,
  ASK_COPY as ASK_ROW_COPY,
  albumMadeLine,
  BETWEEN_WORDS,
  CHANNEL_ALBUM_WORDS,
  channelAlbumLine,
} from "@repo/validation";
import { albumPath, askThreadPath } from "@/frapp/shell/places";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { FrappClientProvider, newMessagesPillLabel } from "@repo/hooks";
import * as posthog from "@repo/observability/identified-posthog";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { ChannelScreen } from "@/frapp/chat/channel-screen";
import { CONVERSATION_QUIET_INK } from "@/frapp/ui/on-wash";
import {
  requestJump,
  requestNewest,
  resetJumpRequests,
} from "@/frapp/chat/jump-request";
import { startTapTiming } from "@/lib/notifications/tap-timing";
import {
  channelPath,
  channelPinnedPath,
  channelSearchPath,
  eventPath,
  createPath,
  membersPath,
  otherPersonPath,
  TABS,
} from "@/frapp/shell/places";
import {
  JUMP_MAX_OLDER_PAGES,
  JUMP_SEEKING_COPY,
  UNREACHABLE_COPY,
} from "@repo/chat-core/jump";
import { color, radius, space } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { TypingRow } from "./typing-row";
import { FrappUi } from "@/frapp/ui/provider";
import { drawnText, screenText } from "@/test/screen-text";
import { expectSettles } from "@/test/settles";
import { drawnSymbols } from "@/test/symbols";
import {
  rememberThreadPlace,
  resetThreadPlacesForTests,
  threadPlaceFor,
} from "@/lib/chat/swipe-to-last";
import { AskCardForms } from "../ask/ask-card-forms";
import { overMessages } from "./over-messages";
import { keyboardDismissFor, Timeline } from "./timeline";
import { bubblesOf } from "@/test/bubbles";
import { flatStyle } from "@/test/flat-style";
import { suggestRow } from "@/test/suggest-rows";
import { peopleAround } from "@/test/between-chapters";
import {
  directFixture,
  sharedConversationFixture,
  sharedGroupFixture,
  sharedPersonFixture,
} from "@repo/hooks/shared-conversation-fixtures";

const { __blur: blur, __refocus: refocus } = expoRouter as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

let sequence = 0;
/** What a list says of where it is, as it scrolls. */
const scrolledTo = (y: number) => ({
  nativeEvent: { contentOffset: { x: 0, y } },
});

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
    kind: "text",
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

const ROSTER = [
  { user_id: "u1", display_name: "Jordan Ellis", avatar_url: null },
  { user_id: "u2", display_name: "Sam Rivera", avatar_url: null },
];
const JOINED = {
  user_id: "new-joiner",
  display_name: "Alex Kim",
  avatar_url: null,
};
/** The chapter's real roster read, answered by `get`. */
function withRoster(get: ReturnType<typeof vi.fn>, chapterId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const client = { GET: get } as unknown as Parameters<
    typeof FrappClientProvider
  >[0]["client"];
  return function Roster({ children }: { children: ReactNode }) {
    return (
      <FrappClientProvider client={client} chapterId={chapterId} userId="u1">
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </FrappClientProvider>
    );
  };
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
    state.refreshedMentions = [];
    state.hold = null;
    state.isCouncil = false;
    scheduled.line = null;
    state.important.total = 0;
    state.important.next = null;
    vi.clearAllMocks();
    resetChatDensityForTests();
    resetLockedChannelsForTests();
    sequence = 0;
    state.channels = [
      { id: "ch1", name: "general", type: "TEXT", can_post: true },
    ];
    state.refetchChannels = vi.fn(async () => undefined);
    state.channelsFailed = false;
    state.held = 0;
    state.blockList = {
      status: "ready",
      retry: vi.fn(),
      isRetrying: false,
      isPaused: false,
    };
    state.hideDeleted = false;
    state.mark = null;
    state.reported = [];
    state.cursorActive = [];
    state.flairOn = false;
    state.roleColors = {};
    state.toasts = [];
    state.forwardSend = vi.fn(async () => ({ id: "f1" }));
    state.merged = [];
    state.mergedInto = [];
    state.offline = false;
    state.house = undefined;
    receiveStagedForward("nowhere", () => {})();
    receiveStagedCard("nowhere", () => {})();
    state.setReminder.mockReset();
    state.background = {};
    state.chapterDefault = undefined;
    state.pickerMembers = [];
    state.pinnedIds = new Set();
    state.readers = null;
    state.cardKits = [];
    state.attachments = {};
    state.savedPhotos = [];
    state.copiedPhotos = [];
    state.chat = {
      messages: [
        message("u1", "Who's driving Friday?", "2026-12-04T18:00:00Z"),
        message("u1", "I can take four", "2026-12-04T18:01:00Z"),
        message("u2", "Count me in", "2026-12-04T18:05:00Z"),
      ],
      isLoading: false,
      loadError: null,
      typingUsers: [],
      reload: vi.fn(),
      isReloading: false,
      isReadingNewest: false,
      hasOlder: false,
      isLoadingOlder: false,
      olderError: false,
      loadOlder: vi.fn(async () => undefined),
      loadNewer: vi.fn(async () => 0),
      viewerId: "u2",
      canSend: true,
      draft: "",
      draftReady: true,
      setDraft: vi.fn(),
      photos: [],
      draftPicks: { people: [], links: [] },
      setDraftPicks: vi.fn(),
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
      act: vi.fn(async () => undefined),
      actionError: null,
      clearActionError: vi.fn(),
    };
    state.permissions = [];
    state.copied = [];
    state.scrolledTo = [];
    state.placements = [];
    resetJumpRequests();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (
    props: Partial<Parameters<typeof ChannelScreen>[0]> = {},
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelScreen channelId="ch1" {...props} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const press = async (label: string, event?: object) => {
    const node = pressables().find(
      (each) => each.props.accessibilityLabel === label,
    );
    if (!node) throw new Error(`No button "${label}"`);
    await act(async () => node.props.onPress(event));
  };
  const count = (words: string) =>
    screenText(tree!)
      .split("\n")
      .filter((line) => line === words).length;

  describe("someone who joined after the roster loaded (#8288)", () => {
    beforeEach(() => {
      liveRoster.on = true;
    });
    afterEach(() => {
      liveRoster.on = false;
    });
    const drawWith = async (
      get: ReturnType<typeof vi.fn>,
      chapterId: string,
    ) => {
      const Roster = withRoster(get, chapterId);
      await act(async () => {
        tree = create(
          <Roster>
            <FrappUi>
              <ChannelScreen channelId="ch1" />
            </FrappUi>
          </Roster>,
        );
      });
    };
    const post = async (sender: string, words: string, minute: number) => {
      state.chat = {
        ...state.chat,
        messages: [
          ...(state.chat.messages as ChatMessage[]),
          message(
            sender,
            words,
            `2026-12-04T19:${String(minute).padStart(2, "0")}:00Z`,
          ),
        ],
      };
      await act(async () => {
        state.rerender();
        await new Promise((resolve) => setTimeout(resolve, 2));
      });
    };

    it("is named above their message a moment after they post", async () => {
      const get = vi
        .fn()
        .mockResolvedValueOnce({ data: ROSTER, error: null })
        .mockResolvedValue({ data: [...ROSTER, JOINED], error: null });
      await drawWith(get, "phone-joined");
      await vi.waitFor(() => expect(get).toHaveBeenCalled());
      // The seeded senders are all on this roster, so nothing re-read it.
      expect(get).toHaveBeenCalledTimes(1);
      await post("new-joiner", "hi all", 1);
      await vi.waitFor(() => expect(screenText(tree!)).toContain("Alex Kim"));
      expect(get).toHaveBeenCalledTimes(2);
    });

    it.each([
      ["removed", []],
      ["removed and blocked", ["gone-member"]],
    ])(
      "re-reads the roster once for a %s member, however busy the channel is",
      async (_who, blocked: string[]) => {
        const unblocked = state.blockState;
        state.blockState = { ...unblocked, ids: new Set(blocked) };
        const get = vi.fn().mockResolvedValue({ data: ROSTER, error: null });
        await drawWith(get, `phone-busy-${blocked.length}`);
        for (let n = 1; n < 12; n += 1)
          await post(n % 2 ? "gone-member" : "u1", `line ${n}`, n);
        expect(get).toHaveBeenCalledTimes(2);
        state.blockState = unblocked;
      },
    );
  });

  it("goes quiet once drawn (#8114)", () =>
    expectSettles(
      <FrappUi>
        <ChannelScreen channelId="ch1" />
      </FrappUi>,
    ));

  it("takes the list to the newest when the member asks Frapp, as a send does (#8076)", async () => {
    const asked = vi.fn();
    channelAskSend.current = asked;
    try {
      await draw();
      // What it makes opens its form over all of it.
      const forms = tree!.root.findByType(AskCardForms);
      const timeline = () => forms.findByType(Timeline);
      const before = timeline().props.follow;
      const composer = tree!.root.findAll(
        (node) =>
          typeof node.props.ask === "object" &&
          node.props.ask !== null &&
          typeof node.props.ask.send === "function",
      )[0]!;
      await act(async () =>
        composer.props.ask.send("When is the next meeting?"),
      );
      expect(asked).toHaveBeenCalledTimes(1);
      expect(asked.mock.calls[0]![0]).toBe("When is the next meeting?");
      expect(timeline().props.follow).toBe(before + 1);
    } finally {
      channelAskSend.current = null;
    }
  });

  describe("once they send, the list stays at their message", () => {
    beforeEach(() => {
      resetThreadPlacesForTests();
      state.chat = { ...state.chat, viewerId: "u9", draft: "On my way" };
    });
    /** `draw`, with a list that says where it is sent. */
    const drawList = (
      props: Partial<Parameters<typeof ChannelScreen>[0]> = {},
    ) =>
      act(async () => {
        tree = create(
          <FrappUi>
            <ChannelScreen channelId="ch1" {...props} />
          </FrappUi>,
          {
            createNodeMock: () => ({
              focus: vi.fn(),
              scrollToIndex: () => state.scrolledTo.push("a row"),
              scrollToOffset: ({ offset }: { offset: number }) =>
                state.scrolledTo.push(offset === 0 ? "the newest" : "near it"),
            }),
          },
        );
      });
    const loaded = () => state.chat.messages as ChatMessage[];
    const now = (next: Record<string, unknown>) =>
      act(async () => {
        state.chat = { ...state.chat, ...next };
        state.rerender();
      });
    /** Every loaded message is unread, and so are older ones. */
    const UNREAD = { lastReadAt: "2026-12-04T17:00:00Z", count: 4 };
    const older = () =>
      message("u1", "From before", "2026-12-04T17:30:00Z", { id: "older" });
    /** The page they were waiting for, with what they sent under it. */
    const lands = () =>
      now({
        messages: [
          older(),
          ...loaded(),
          message("u9", "On my way", "2026-12-04T18:06:00Z", {
            _status: "pending",
          }),
        ],
        hasOlder: false,
      });
    /** Tells the list which row is on the screen: the newest. */
    const seeNewest = () => {
      const list = tree!.root
        .findByType(Timeline)
        .find(
          (node) =>
            node.props.inverted === true &&
            Array.isArray(node.props.viewabilityConfigCallbackPairs),
        );
      const { client_message_id: key } = loaded().at(-1)!;
      act(() =>
        list.props.viewabilityConfigCallbackPairs[0].onViewableItemsChanged({
          viewableItems: [{ index: 0, key }],
        }),
      );
    };

    it.each<[string, () => Promise<unknown>]>([
      [
        "the count of what they hadn't read comes in after",
        async () => {
          await drawList();
          await press(COMPOSER_WORDS.send);
          state.mark = UNREAD;
        },
      ],
      [
        "older messages land, with the New line it opened on among them",
        async () => {
          state.mark = UNREAD;
          state.chat = { ...state.chat, hasOlder: true };
          await drawList();
          expect(state.chat.loadOlder).toHaveBeenCalled();
          await press(COMPOSER_WORDS.send);
        },
      ],
      [
        "older messages land, with the New line they pressed the pill for among them",
        async () => {
          state.mark = UNREAD;
          state.chat = { ...state.chat, hasOlder: true };
          await drawList();
          seeNewest();
          await press(newMessagesPillLabel(UNREAD.count, "up"));
          await press(COMPOSER_WORDS.send);
        },
      ],
      [
        "the message a link named is found",
        async () => {
          state.chat = {
            ...state.chat,
            loadNewer: () => new Promise<number>(() => undefined),
          };
          await drawList({ messageId: "older", onMessageSettled: vi.fn() });
          expect(screenText(tree!)).toContain(JUMP_SEEKING_COPY);
          await press(COMPOSER_WORDS.send);
        },
      ],
      [
        "a row they went to, too far for the list to reach at once, is there",
        async () => {
          await drawList({ messageId: "m1", onMessageSettled: vi.fn() });
          const list = tree!.root.findByType(FlatList);
          act(() =>
            list.props.onScrollToIndexFailed({
              index: 2,
              averageItemLength: 80,
              highestMeasuredFrameIndex: 0,
            }),
          );
          await press(COMPOSER_WORDS.send);
          await act(
            () =>
              new Promise((resolve) => setTimeout(resolve, JUMP_RETRY_MS + 50)),
          );
        },
      ],
      [
        "the message the swipe left them at is found",
        async () => {
          rememberThreadPlace("ch1", "older");
          await drawList({ resume: true });
          await press(COMPOSER_WORDS.send);
        },
      ],
      [
        "the first messages land, which they didn't wait for",
        async () => {
          state.mark = UNREAD;
          const messages = loaded();
          state.chat = { ...state.chat, messages: [], isLoading: true };
          await drawList();
          await press(COMPOSER_WORDS.send);
          state.chat = { ...state.chat, messages, isLoading: false };
        },
      ],
    ])("when %s", async (_what, sends) => {
      await sends();
      expect(state.chat.send).toHaveBeenCalledOnce();
      await lands();
      expect(screenText(tree!)).toContain("From before");
      expect(state.scrolledTo.at(-1)).toBe("the newest");
    });

    it("until they come back from a screen over it, to messages they haven't read", async () => {
      await drawList();
      await press(COMPOSER_WORDS.send);
      act(() => blur());
      const mine = message("u9", "On my way", "2026-12-04T18:06:00Z");
      const answer = message("u1", "Bring ice", "2026-12-04T18:20:00Z");
      await now({ messages: [...loaded(), mine, answer] });
      expect(state.scrolledTo.at(-1)).toBe("the newest");
      act(() => refocus());
      state.mark = { lastReadAt: mine.created_at, count: 1 };
      await now({});
      expect(screenText(tree!)).toContain(MESSAGE_WORDS.newDivider);
      expect(state.scrolledTo.at(-1)).toBe("a row");
    });
  });

  it("floats its name and composer over the list, which keeps their room at its ends (#7834)", async () => {
    await draw();
    const byTestId = (id: string) =>
      tree!.root.findAll(
        (node) => typeof node.type === "string" && node.props.testID === id,
      )[0]!;
    const header = byTestId("conversation-header");
    const foot = byTestId("conversation-foot");
    // The only glass is the bar's, where the words are.
    const glasses = (node: typeof header) =>
      node.findAll(
        (each) =>
          typeof each.type === "string" && each.props.testID === "glass",
      );
    expect(glasses(header)).toHaveLength(0);
    expect(glasses(foot)).toHaveLength(1);
    expect(
      foot.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toHaveLength(1);
    await act(async () => {
      header.props.onLayout({ nativeEvent: { layout: { height: 100 } } });
      foot.props.onLayout({ nativeEvent: { layout: { height: 90 } } });
    });
    const list = tree!.root.findAll(
      (node) =>
        node.props.inverted === true && node.props.contentContainerStyle,
    )[0]!;
    const padded = flatStyle(list.props.contentContainerStyle) as {
      paddingBottom?: number;
    };
    // The composer's room is under the list's foot (#9180).
    const under = flatStyle(list.props.ListHeaderComponentStyle) as {
      paddingBottom?: number;
    };
    expect(under.paddingBottom).toBe(90);
    // The head: the header's height and the gap under it.
    expect(padded.paddingBottom).toBe(space[2] + 100 + space[2]);
  });

  describe("a conversation shorter than the screen (#9180)", () => {
    /** The stub's window is this tall. */
    const SCREEN = 874;
    const timeline = () =>
      tree!.root.find((node) => (node.type as unknown) === "FlatList");
    /** The content fills the list, and its foot takes what is left over. */
    const atTop = () =>
      [
        timeline().props.contentContainerStyle,
        timeline().props.ListHeaderComponentStyle,
      ].every(
        (style) => (flatStyle(style) as { flexGrow?: number }).flexGrow === 1,
      );
    /** What the scroll view itself is told to hold in place. */
    const holds = () => {
      const { renderScrollComponent, maintainVisibleContentPosition } =
        timeline().props;
      return renderScrollComponent({ maintainVisibleContentPosition }).props
        .maintainVisibleContentPosition;
    };
    const FOOT = { minIndexForVisible: 0 };
    const NEWEST = {
      minIndexForVisible: 0,
      autoscrollToTopThreshold: FOLLOW_ARRIVALS_WITHIN,
    };
    const measures = (height: number) =>
      act(async () => timeline().props.onContentSizeChange(402, height));
    const many = (count: number) =>
      Array.from({ length: count }, (_, at) =>
        message(
          "u1",
          `Words ${at}`,
          new Date(1.79e12 + at * 6e4).toISOString(),
        ),
      );

    it("starts under the header, every row drawn in the first pass", async () => {
      await draw();
      expect(atTop()).toBe(true);
      expect(timeline().props.initialNumToRender).toBeGreaterThanOrEqual(3);
    });

    it("holds the list's foot in place, not a row, while it is short", async () => {
      // The keyboard, a photo and the composer all move the rows' free space,
      // and a held row would take the list with it.
      await draw();
      expect(holds()).toEqual(FOOT);
      // The list itself counts from its rows, so it isn't told.
      expect(timeline().props.maintainVisibleContentPosition).toBeUndefined();
      await measures(SCREEN);
      expect(holds()).toEqual(FOOT);
    });

    it("holds the reader's place from the moment it is taller than the screen, and the foot again once it isn't", async () => {
      await draw();
      await measures(SCREEN + 2);
      expect(holds()).toEqual(NEWEST);
      await measures(SCREEN);
      expect(holds()).toEqual(FOOT);
    });

    it("leaves a long conversation as it was, from its first frame", async () => {
      state.chat = { ...state.chat, messages: many(60) };
      await draw();
      expect(atTop()).toBe(false);
      expect(timeline().props.initialNumToRender).toBeUndefined();
      expect(holds()).toEqual(NEWEST);
      const room = async () => {
        const foot = tree!.root.findAll(
          (node) =>
            typeof node.type === "string" &&
            node.props.testID === "conversation-foot",
        )[0]!;
        await act(async () =>
          foot.props.onLayout({ nativeEvent: { layout: { height: 90 } } }),
        );
        return (
          flatStyle(timeline().props.ListHeaderComponentStyle) as {
            paddingBottom?: number;
          }
        ).paddingBottom;
      };
      // The composer's room is where a short one's is: a page landing over a
      // few messages never moves the foot that is held.
      expect(await room()).toBe(90);
      expect(
        (
          flatStyle(timeline().props.contentContainerStyle) as {
            paddingTop?: number;
          }
        ).paddingTop,
      ).toBeUndefined();
    });

    it("isn't taken for tall where Android's number is a hair over the window's", async () => {
      state.chat = { ...state.chat, hasOlder: true };
      await draw();
      await measures(SCREEN + 0.00002);
      expect(holds()).toEqual(FOOT);
      expect(state.chat.loadOlder).toHaveBeenCalledTimes(1);
    });

    it("rests over the composer while a long one's older messages are still to fill in", async () => {
      // A whole kept page, most of it deleted, with more to read.
      state.hideDeleted = true;
      state.chat = {
        ...state.chat,
        hasOlder: true,
        messages: many(40).map((each, at) =>
          at < 36 ? { ...each, is_deleted: true } : each,
        ),
      };
      await draw();
      expect(atTop()).toBe(false);
      expect(holds()).toEqual(NEWEST);
    });

    it("holds a reader's place once they are up the messages, with the keyboard open", async () => {
      await draw();
      await act(async () =>
        timeline().props.onScroll(scrolledTo(FOLLOW_ARRIVALS_WITHIN + 1)),
      );
      expect(holds()).toEqual(NEWEST);
      await act(async () => timeline().props.onScroll(scrolledTo(0)));
      expect(holds()).toEqual(FOOT);
    });

    it("starts under the block list's notice, which stays", async () => {
      state.blockList = { ...state.blockList, status: "unavailable" };
      await draw();
      const headRoom = () =>
        (
          flatStyle(timeline().props.contentContainerStyle) as {
            paddingBottom: number;
          }
        ).paddingBottom;
      const before = headRoom();
      const notice = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.style?.[0] === overMessages.place,
      )[0]!;
      await act(async () =>
        notice.props.onLayout({ nativeEvent: { layout: { height: 70 } } }),
      );
      expect(headRoom()).toBe(before + space[2] + 70);
    });

    it("is brought back when closing the keyboard leaves it scrolled past its end, never from under a finger", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const offsets: number[] = [];
        await act(async () => {
          tree = create(
            <FrappUi>
              <ChannelScreen channelId="ch1" />
            </FrappUi>,
            {
              createNodeMock: () => ({
                focus: vi.fn(),
                scrollToIndex: vi.fn(),
                scrollToOffset: ({ offset }: { offset: number }) =>
                  offsets.push(offset),
              }),
            },
          );
        });
        const closes = (list: number, content: number) =>
          act(async () => {
            timeline().props.onLayout({
              nativeEvent: { layout: { height: list } },
            });
            timeline().props.onContentSizeChange(402, content);
            timeline().props.onScroll(scrolledTo(174));
            vi.advanceTimersByTime(200);
          });
        // It overflows what the keyboard leaves: where they are is theirs.
        await closes(500, 700);
        expect(offsets).toEqual([]);
        await act(async () => timeline().props.onScrollBeginDrag());
        await closes(SCREEN, SCREEN);
        expect(offsets).toEqual([]);
        await act(async () => timeline().props.onScrollEndDrag());
        await closes(SCREEN, SCREEN);
        expect(offsets).toEqual([0]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("asks for older messages a page at a time until it fills", async () => {
      // The list itself asks once for each height, and a short one's never
      // changes.
      state.chat = { ...state.chat, hasOlder: true };
      const page = async (next: Record<string, unknown>) =>
        act(async () => {
          state.chat = { ...state.chat, ...next };
          state.rerender();
        });
      await draw();
      expect(state.chat.loadOlder).not.toHaveBeenCalled();
      await measures(SCREEN);
      expect(state.chat.loadOlder).toHaveBeenCalledTimes(1);
      await page({ isLoadingOlder: true });
      expect(state.chat.loadOlder).toHaveBeenCalledTimes(1);
      await page({ isLoadingOlder: false, messages: many(4) });
      expect(state.chat.loadOlder).toHaveBeenCalledTimes(2);
      await page({ isLoadingOlder: true });
      await measures(SCREEN + 400);
      await page({ isLoadingOlder: false });
      expect(state.chat.loadOlder).toHaveBeenCalledTimes(2);
    });

    it("scrolls nowhere for a jump to a message already in sight", async () => {
      const offsets: number[] = [];
      await act(async () => {
        tree = create(
          <FrappUi>
            <ChannelScreen channelId="ch1" />
          </FrappUi>,
          {
            createNodeMock: () => ({
              focus: vi.fn(),
              scrollToIndex: vi.fn(),
              scrollToOffset: ({ offset }: { offset: number }) =>
                offsets.push(offset),
            }),
          },
        );
      });
      const lay = (node: ReturnType<typeof timeline>, height: number) =>
        act(async () =>
          node.props.onLayout({ nativeEvent: { layout: { height } } }),
        );
      await lay(timeline(), SCREEN);
      for (const node of timeline().findAll(
        (each) =>
          (each.type as unknown) === "View" &&
          typeof each.props.onLayout === "function",
      ))
        await lay(node, 60);
      const oldest = (state.chat.messages as ChatMessage[])[0]!;
      await act(async () => requestJump("ch1", oldest.id));
      expect(state.scrolledTo).toContain(oldest.id);
      expect(offsets.at(-1)).toBe(0);
      expect(new Set(offsets)).toEqual(new Set([0]));
    });
  });

  it("leaves the @ list out of the messages' room, so its rows never move them (#8369)", async () => {
    await draw();
    const byTestId = (id: string) =>
      tree!.root.findAll(
        (node) => typeof node.type === "string" && node.props.testID === id,
      )[0]!;
    const padding = () => {
      const list = tree!.root.findAll(
        (node) =>
          node.props.inverted === true && node.props.contentContainerStyle,
      )[0]!;
      return (
        flatStyle(list.props.ListHeaderComponentStyle) as {
          paddingBottom?: number;
        }
      ).paddingBottom;
    };
    const blur = () =>
      (
        flatStyle(byTestId("edge-blur-bottom").props.style) as {
          height?: number;
        }
      ).height;
    // The list opens: the foot grows by it, and the list says how much of
    // that is its own.
    await act(async () => {
      byTestId("conversation-foot").props.onLayout({
        nativeEvent: { layout: { height: 90 + 200 } },
      });
      byTestId("composer-list-over").props.onLayout({
        nativeEvent: { layout: { height: 200 } },
      });
    });
    expect(padding()).toBe(90);
    expect(blur()).toBe(90);
    // It closes: the foot and the list shrink in the same pass.
    await act(async () => {
      byTestId("conversation-foot").props.onLayout({
        nativeEvent: { layout: { height: 90 } },
      });
      byTestId("composer-list-over").props.onLayout({
        nativeEvent: { layout: { height: 0 } },
      });
    });
    expect(padding()).toBe(90);
  });

  it("blurs what scrolls under the composer, as under the header (#8185)", async () => {
    await draw();
    const byTestId = (id: string) =>
      tree!.root.findAll(
        (node) => typeof node.type === "string" && node.props.testID === id,
      );
    // The whole header and a little of the messages' room under it, where
    // its last, faintest part goes; never far into the first message.
    await act(async () => {
      byTestId("conversation-header")[0]!.props.onLayout({
        nativeEvent: { layout: { height: 111 } },
      });
    });
    const [head, ...others] = byTestId("edge-blur");
    expect(others).toHaveLength(0);
    const headBlur = flatStyle(head!.props.style).height as number;
    expect(headBlur).toBeGreaterThan(111);
    expect(headBlur).toBeLessThanOrEqual(111 + space[6]);
    await act(async () => {
      byTestId("conversation-foot")[0]!.props.onLayout({
        nativeEvent: { layout: { height: 90 } },
      });
    });
    const [foot] = byTestId("edge-blur-bottom");
    const drawn = flatStyle(foot!.props.style) as {
      bottom?: number;
      height?: number;
    };
    // Full under the foot, fading out by its top, where the newest message
    // rests: it never reaches into the message.
    expect(drawn.bottom).toBe(0);
    expect(drawn.height).toBe(90);
    // Full beside the box, not thinning from the screen's bottom: it starts
    // to go only in the foot's last part, above the box's own top.
    const thinsFrom = Math.min(
      ...foot!
        .findAll((node) => node.props.stopOpacity !== undefined)
        .map((node) => Number(node.props.offset)),
    );
    expect(thinsFrom * 90).toBeGreaterThan(90 / 2);
    expect(thinsFrom).toBeLessThan(1);
    // Drawn under the foot: the foot sits over the blur's zIndex.
    const zOf = (node: { props: Record<string, unknown> }) =>
      (
        flatStyle(node.props.style) as {
          zIndex?: number;
        }
      ).zIndex ?? 0;
    expect(zOf(byTestId("conversation-foot")[0]!)).toBeGreaterThanOrEqual(
      zOf(foot!),
    );
  });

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

    it("shows a card its reader opened from its top, once it has drawn taller", async () => {
      withPoll();
      await draw();
      const card = (state.chat.messages as ChatMessage[]).at(-1)!;
      const rows = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.collapsable === false &&
          typeof node.props.onLayout === "function",
      );
      const grow = (row: (typeof rows)[number], height: number) =>
        act(() => row.props.onLayout({ nativeEvent: { layout: { height } } }));
      for (const row of rows) grow(row, 60);
      state.scrolledTo = [];
      state.placements = [];

      act(() => state.showFromTop!(card.id));
      expect(state.scrolledTo).toEqual([]);
      for (const row of rows) grow(row, 900);
      expect(state.scrolledTo).toEqual([card.id]);
      expect(state.placements).toEqual([
        expect.objectContaining({ viewPosition: 1, animated: false }),
      ]);
      // Only the once: a later change of height is not the member's press.
      for (const row of rows) grow(row, 960);
      expect(state.scrolledTo).toEqual([card.id]);
    });

    it("sends a vote through the channel's own act, and hands the cards its readers", async () => {
      state.readers = ["u1", "u2", "u3"];
      withPoll();
      await draw();
      const kit = lastKit();
      expect(kit.readerIds).toBe(state.readers);
      // Make the event invites the same people (#9181).
      expect(kit.scheduleFindTime).toBe(state.makeEvent);
      expect(state.makesEventFor).toMatchObject({
        channel: { id: "ch1" },
        readers: state.readers,
      });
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

    // #5388: an archived group DM takes no card answers.
    it("answers nothing in an archived conversation", async () => {
      state.channels = [
        {
          id: "ch1",
          name: "Trip",
          type: "GROUP_DM",
          can_post: false,
          member_ids: ["u1"],
          archived_at: "2026-11-17T00:00:00.000Z",
        },
      ];
      withPoll();
      await draw();
      expect(lastKit().act).toBeNull();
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
      flatStyle(drawn(words)[0]!.props.style) as Record<string, unknown>;
    expect(flat("Jordan Ellis").color).toBe("role-colour");
    expect(flat("Sam Rivera").color).not.toBe("role-colour");
    // The role's name is known to the conversation, so its `@` word is a chip.
    expect(drawn("@Treasurer")).toHaveLength(1);
    expect(drawn("dues")).toHaveLength(1);
  });

  it("draws a message's flag, with who flagged it", async () => {
    (state.chat.messages as ChatMessage[]).push(
      message("u2", "dues are in", "2026-12-04T18:06:00Z", {
        flag: "important",
        flagged_by: "u1",
      } as Partial<ChatMessage>),
    );
    await draw();
    expect(screenText(tree!)).toContain("Important · flagged by Jordan Ellis");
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
    expect(glyphs("flair.hat")).toHaveLength(2);
    expect(glyphs("flair.mark")).toHaveLength(2);
  });

  it("is kept as the channel the swipe left on Chat brings back", async () => {
    await draw();
    expect(lastChannel.keep).toHaveBeenLastCalledWith("u2", "ch1", true);
  });

  it("is kept out of Search's Recently opened when it is a direct conversation", async () => {
    state.channels = [{ id: "ch1", name: "Sam Rivera", type: "DM" }];
    await draw();
    expect(lastChannel.keep).toHaveBeenLastCalledWith("u2", "ch1", false);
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

  it("sends the draft from the composer, and offers no Send while it is empty (#9140)", async () => {
    await draw();
    const send = () =>
      pressables().find(
        (node) => node.props.accessibilityLabel === COMPOSER_WORDS.send,
      )!;
    expect(send()).toBeUndefined();
    act(() => tree?.unmount());

    state.chat = { ...state.chat, draft: "On my way" };
    await draw();
    expect(send().props.disabled).toBeFalsy();
    state.refreshedMentions = [];
    await press(COMPOSER_WORDS.send);
    expect(state.chat.send).toHaveBeenCalledWith("On my way", {
      replyToId: null,
      mentionPicks: null,
      rolePicks: null,
      restoreText: "On my way",
      clientMessageId: expect.any(String),
      onRefused: expect.any(Function),
    });
    // The tasks its words link are read again, as web's send does (#7062).
    expect(state.refreshedMentions).toEqual(["On my way"]);
  });

  it("keeps an @ pick in the channel's draft and sends it beside the words (#6996)", async () => {
    state.pickerMembers = [{ user_id: "u1", display_name: "Jordan Ellis" }];
    // The channel's draft, as `useChatChannel` keeps it (#6844).
    state.chat = {
      ...state.chat,
      setDraft: vi.fn((body: string) => {
        state.chat = { ...state.chat, draft: body };
        state.rerender();
      }),
      setDraftPicks: vi.fn((change: (held: unknown) => unknown) => {
        state.chat = {
          ...state.chat,
          draftPicks: change(state.chat.draftPicks),
        };
        state.rerender();
      }),
    };
    await draw();
    const field = () =>
      tree!.root.find((node) => (node.type as unknown) === "TextInput");
    await act(async () => field().props.onFocus());
    await act(async () => field().props.onChangeText("ride? @jo"));
    const row = suggestRow(tree!.root, "Jordan Ellis");
    await act(async () => row.props.onPress());
    expect(state.chat.draft).toBe("ride? @Jordan Ellis ");
    expect(state.chat.draftPicks).toEqual({
      people: [{ user_id: "u1", label: "Jordan Ellis" }],
      links: [],
    });
    await press(COMPOSER_WORDS.send);
    expect(state.chat.send).toHaveBeenCalledWith("ride? @Jordan Ellis", {
      replyToId: null,
      mentionPicks: [{ user_id: "u1", label: "Jordan Ellis" }],
      rolePicks: null,
      restoreText: "ride? @Jordan Ellis",
      clientMessageId: expect.any(String),
      onRefused: expect.any(Function),
    });
  });

  it("sends a draft's + pick as its token, and keeps its label for the draft if it can't queue (#6996)", async () => {
    const TASK = "11111111-1111-4111-8111-111111111111";
    state.chat = {
      ...state.chat,
      draft: "see +Ride list",
      draftPicks: {
        people: [],
        links: [{ kind: "task", id: TASK, label: "+Ride list" }],
      },
    };
    await draw();
    await press(COMPOSER_WORDS.send);
    expect(state.chat.send).toHaveBeenCalledWith(
      `see ${taskMentionToken(TASK)}`,
      {
        replyToId: null,
        mentionPicks: null,
        rolePicks: null,
        restoreText: "see +Ride list",
        clientMessageId: expect.any(String),
        onRefused: expect.any(Function),
      },
    );
  });

  it("sends the words New message was sent with as it opens, once, and leaves the draft (#6989)", async () => {
    stageFirstMessage("ch1", "Rides at six?");
    state.chat = { ...state.chat, draft: "Half a thought" };
    await draw();
    expect(state.chat.send).toHaveBeenCalledTimes(1);
    expect(state.chat.send).toHaveBeenCalledWith("Rides at six?", {
      keepDraft: true,
      onQueued: expect.any(Function),
    });
    expect(state.chat.setDraft).not.toHaveBeenCalled();
    // Drawn again, or opened again: they were handed over once.
    await act(async () => state.rerender());
    act(() => tree?.unmount());
    await draw();
    expect(state.chat.send).toHaveBeenCalledTimes(1);
  });

  it("holds New message's words until chat can send here, and says when they couldn't be queued (#6989)", async () => {
    stageFirstMessage("ch1", "Rides at six?");
    const send = vi.fn(async () => {
      throw new Error("full");
    });
    state.chat = { ...state.chat, canSend: false, send };
    await draw();
    expect(send).not.toHaveBeenCalled();
    state.chat = { ...state.chat, canSend: true };
    await act(async () => state.rerender());
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.toasts).toHaveLength(1);
    // Still on the screen to send again: in the composer, which was empty.
    expect(state.chat.setDraft).toHaveBeenCalledWith("Rides at six?");
    expect(state.toasts).toEqual([FIRST_MESSAGE_WORDS.inComposer]);
  });

  it("keeps New message's words under its pencil when they can't be queued over words already in the composer (#7064)", async () => {
    keepNewMessageDraft("me", null, { to: ["u2"], text: "Rides at six?" });
    stageFirstMessage("ch1", "Rides at six?", () =>
      keepNewMessageDraft("me", null, { to: [], text: "" }),
    );
    const send = vi.fn(async () => {
      throw new Error("full");
    });
    state.chat = { ...state.chat, draft: "Half a thought", send };
    await draw();
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.chat.setDraft).not.toHaveBeenCalled();
    expect(state.toasts).toEqual([FIRST_MESSAGE_WORDS.inNewMessage]);
    expect(readNewMessageDraft("me", null).text).toBe("Rides at six?");
    keepNewMessageDraft("me", null, { to: [], text: "" });
  });

  it("never sends New message's words as another member (#6989)", async () => {
    stageFirstMessage("ch1", "Rides at six?", undefined, "someone-else");
    await draw();
    expect(state.chat.send).not.toHaveBeenCalled();
  });

  it("names the channel in the composer's placeholder", async () => {
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field.props.accessibilityLabel).toBe(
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

  it("says why one can never be sent, with its words to copy in place of Retry", async () => {
    const refused = message(
      "u2",
      "Mixer on the 16th?",
      "2026-12-04T18:06:00Z",
      {
        _status: "failed",
        _final: true,
        _error: NEW_SHARED_GROUP_REFUSED,
      } as Partial<ChatMessage>,
    );
    state.chat = { ...state.chat, messages: [refused] };
    state.copied = [];
    await draw();
    expect(screenText(tree!)).toContain(NEW_SHARED_GROUP_REFUSED);
    expect(screenText(tree!)).not.toContain(MESSAGE_WORDS.retry);
    const captured = vi.spyOn(posthog, "captureUiEvent");
    await press(MESSAGE_MENU_WORDS.copyText);
    expect(state.copied).toEqual(["Mixer on the 16th?"]);
    expect(captured).toHaveBeenCalledWith("copied", {
      target: "Copy unsent text",
      ok: true,
    });
    captured.mockRestore();
    await press(MESSAGE_WORDS.discard);
    expect(state.chat.discard).toHaveBeenCalledWith(refused.client_message_id);
  });

  it("floats the Important line: a tap jumps and marks it seen, the x clears all (#7871)", async () => {
    state.important.total = 2;
    state.important.next = {
      id: "m1",
      created_at: "2026-12-04T18:00:00Z",
      flagged_at: "2026-12-04T18:05:00Z",
      sender_id: "u2",
      author_name: null,
      excerpt: "Dues are due Friday",
    };
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("2 important messages");
    expect(text).toContain("Sam Rivera: Dues are due Friday");
    await press("2 important messages. Jump to the oldest");
    expect(state.important.markSeen).toHaveBeenCalledWith(["m1"]);
    await press("Dismiss important messages");
    expect(state.important.dismiss).toHaveBeenCalled();
  });

  it("draws no Important line when nothing waits", async () => {
    await draw();
    expect(screenText(tree!)).not.toContain("important message");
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
    scheduled.line = "Roses at 5, on Friday";
    await draw();
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toEqual([]);
    expect(screenText(tree!)).toContain("Only some roles post here.");
    // What they scheduled before is still theirs to open and delete.
    expect(screenText(tree!)).toContain("Roses at 5, on Friday");
  });

  // #8299: timed out here, the composer gives way to the box, which says
  // how long is left.
  it("draws the held box in place of the composer while timed out", async () => {
    state.hold = {
      kind: "timeout",
      title: "Timed out",
      detail: "42 minutes left",
      label: "Timed out, 42 minutes left",
      endsAt: Date.now() + 42 * 60_000,
    };
    scheduled.line = "Roses at 5, on Friday";
    await draw();
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toEqual([]);
    const box = tree!.root.findAllByProps({
      testID: "held-line.row",
    })[0]!;
    expect(box.props.accessibilityLabel).toBe("Timed out, 42 minutes left");
    expect(screenText(tree!)).toContain("42 minutes left");
    expect(screenText(tree!)).toContain("Roses at 5, on Friday");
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

  it("shows who reacted on a chip's long-press, on that emoji's people (#6627)", async () => {
    const reacted = message("u1", "Dues are in", "2026-12-04T18:07:00Z", {
      reactions: { "reaction:👍": ["u1"], "reaction:🎉": ["u2"] },
    } as Partial<ChatMessage>);
    state.chat = { ...state.chat, messages: [reacted] };
    await draw();
    expect(screenText(tree!)).not.toContain(REACTORS_WORDS.title);
    // The row offers it to a screen reader, now that the screen hosts it.
    const row = tree!.root.findAll(
      (node) =>
        Array.isArray(node.props.accessibilityActions) &&
        (node.props.accessibilityActions as { label: string }[]).some(
          (action) => action.label === SEE_WHO_REACTED_A11Y_LABEL,
        ),
    );
    expect(row.length).toBeGreaterThan(0);
    const chip = pressables().find(
      (node) =>
        node.props.accessibilityLabel === MESSAGE_WORDS.reactedWith(1, "🎉"),
    );
    await act(async () => chip!.props.onLongPress());
    expect(screenText(tree!)).toContain(REACTORS_WORDS.title);
    expect(
      pressables().some(
        (node) =>
          node.props.accessibilityLabel === `${REACTORS_WORDS.title}, 🎉`,
      ),
    ).toBe(true);
  });

  it("names who reacted from the chapter's names, never a member the viewer blocked", async () => {
    state.blockState = { ...state.blockState, ids: new Set(["u3"]) };
    try {
      state.chat = {
        ...state.chat,
        messages: [
          message("u1", "Dues are in", "2026-12-04T18:07:00Z", {
            reactions: { "reaction:👍": ["u3", "u1", "u2"] },
          } as Partial<ChatMessage>),
        ],
      };
      await draw();
      const chip = pressables().find(
        (node) =>
          node.props.accessibilityLabel === MESSAGE_WORDS.reactedWith(2, "👍"),
      );
      await act(async () => chip!.props.onLongPress());
      const listed = tree!.root
        .findAll(
          (node) =>
            typeof node.props.testID === "string" &&
            node.props.testID.startsWith("reactor-row-"),
        )
        .map((node) => node.props.testID as string);
      expect(listed).toEqual(["reactor-row-u2", "reactor-row-u1"]);
      const text = screenText(tree!);
      expect(text).toContain(REACTORS_WORDS.you);
      expect(text).toContain("Jordan Ellis");
      expect(text).not.toContain("Ava Stone");
    } finally {
      state.blockState = { ...state.blockState, ids: new Set() };
    }
  });

  it("opens who reacted even where the member can't react", async () => {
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
    )!;
    // The tap is held still; the long-press and the spoken action aren't.
    expect(chip.props.disabled).toBeFalsy();
    expect(chip.props.onPress).toBeUndefined();
    expect(chip.props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () =>
      chip.props.onAccessibilityAction({
        nativeEvent: { actionName: "see-reactions" },
      }),
    );
    expect(screenText(tree!)).toContain(REACTORS_WORDS.title);
    expect(state.chat.react).not.toHaveBeenCalled();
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
    expect(chip?.props.onPress).toBeUndefined();
    expect(chip?.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("says when a reaction didn't go through, once", async () => {
    state.chat = { ...state.chat, reactionError: "Couldn't react" };
    await draw();
    expect(state.toasts).toEqual(["Couldn't react"]);
    expect(state.chat.clearReactionError).toHaveBeenCalled();
  });

  /** #6978: press and hold on a message opens its sheet, web's menu. */
  describe("a message's press-and-hold menu", () => {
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
    /** The row that opens what is done about someone else. */
    const about = () => press("Report or block");

    it("lists web's rows for someone else's message, Report last", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      expect(rows()).toEqual([
        // Reply first, as web's menu has it (#6990).
        MESSAGE_MENU_WORDS.reply,
        MESSAGE_MENU_WORDS.replyInThread,
        // The phone's place for Forward: after Reply in thread (#7028).
        MESSAGE_MENU_WORDS.forward,
        MESSAGE_MENU_WORDS.copyText,
        // Today's Mention, which puts @Name in the draft (#7590).
        MESSAGE_MENU_WORDS.mention,
        MESSAGE_MENU_WORDS.remindMe,
        MESSAGE_MENU_WORDS.markUnread,
        MESSAGE_MENU_WORDS.copyLink,
        "Report or block",
      ]);
      await about();
      expect(rows()).toEqual([
        MESSAGE_MENU_WORDS.report,
        // Today's Block (#7590).
        "Block Jordan Ellis",
      ]);
    });

    // Drawing the conversation again first kept the menu a second or two
    // behind the tap a member feels.
    it("opens and closes without drawing any message again", async () => {
      await draw();
      expect(rowsDrawn.count).toBeGreaterThan(0);
      const list = () => tree!.root.findByType(FlatList).props;
      const before = list();
      rowsDrawn.count = 0;
      await holdOn("Who's driving Friday?");
      expect(rows()).toContain(MESSAGE_MENU_WORDS.reply);
      expect(rowsDrawn.count).toBe(0);
      // Nor is the list gone through row by row.
      expect(list()).toBe(before);
      await press(CONTROL_WORDS.close);
      expect(rows()).toEqual([]);
      expect(rowsDrawn.count).toBe(0);
    });

    /** Draws with a place for every row, which `measured` counts the asks for. */
    const measured = vi.fn();
    const drawPlaced = async () => {
      measured.mockClear();
      await act(async () => {
        tree = create(
          <FrappUi>
            <ChannelScreen channelId="ch1" />
          </FrappUi>,
          {
            createNodeMock: () => ({
              scrollToOffset: vi.fn(),
              focus: vi.fn(),
              measureInWindow: (
                done: (x: number, y: number, w: number, h: number) => void,
              ) => {
                measured();
                done(0, 300, 402, 50);
              },
            }),
          },
        );
      });
      measured.mockClear();
    };
    const held = (words: string) =>
      pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes(words),
      )!;
    const scrolls = () =>
      tree!.root.findByType(FlatList).findByType(ScrollView).props
        .scrollEnabled;
    const arrives = (first: Partial<ChatMessage> = {}) =>
      act(async () => {
        const [held, ...rest] = state.chat.messages as ChatMessage[];
        state.chat = {
          ...state.chat,
          messages: [
            { ...held!, ...first },
            ...rest,
            message("u1", "Leaving at six", "2026-12-04T18:06:00Z"),
          ],
        };
        state.rerender();
      });

    it("measures the message on the press itself, and opens beside it", async () => {
      await drawPlaced();
      await act(async () => {
        held("Who's driving Friday?").props.onLongPress();
        // Before anything is drawn again.
        expect(measured).toHaveBeenCalledTimes(1);
      });
      const menu = tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menu",
      );
      expect(StyleSheet.flatten(menu.props.style).top).toBeGreaterThan(350);
    });

    it("keeps the messages where they are under a finger still down", async () => {
      await draw();
      expect(scrolls()).toBe(true);
      await holdOn("Who's driving Friday?");
      expect(scrolls()).toBe(false);
      await press(CONTROL_WORDS.close);
      expect(scrolls()).toBe(true);
    });

    it("lets the conversation go when someone deletes the held message", async () => {
      state.hideDeleted = true;
      await draw();
      await holdOn("Who's driving Friday?");
      await arrives({ is_deleted: true });
      expect(rows()).toEqual([]);
      expect(screenText(tree!)).toContain("Leaving at six");
      expect(screenText(tree!)).not.toContain("Who's driving Friday?");
      expect(scrolls()).toBe(true);
    });

    describe("held with the keyboard up", () => {
      const frames = () =>
        act(async () => {
          await new Promise((done) => setTimeout(done, 60));
        });
      /** The keyboard goes, as the hold asked it to. */
      const keyboardGoes = async () => {
        vi.mocked(Keyboard.isVisible).mockReturnValue(false);
        const hidden = vi
          .mocked(Keyboard.addListener)
          .mock.calls.filter(([name]) => name === "keyboardDidHide");
        await act(async () =>
          hidden.forEach(([, told]) => told({} as KeyboardEvent)),
        );
        await frames();
      };
      beforeEach(() => {
        vi.mocked(Keyboard.addListener).mockClear();
        vi.mocked(Keyboard.isVisible).mockReturnValue(true);
      });
      afterEach(() => {
        vi.mocked(Keyboard.isVisible).mockReturnValue(false);
      });

      it("follows the keyboard and draws what arrives until it is measured", async () => {
        const captured = vi.spyOn(posthog, "captureUiEvent");
        await drawPlaced();
        await holdOn("Who's driving Friday?");
        expect(measured).not.toHaveBeenCalled();
        // The composer comes down with the keyboard, and the messages with it.
        const foot = tree!.root.find(
          (node) =>
            typeof node.type === "string" &&
            node.props.testID === "conversation-foot",
        );
        await act(async () =>
          foot.props.onLayout({ nativeEvent: { layout: { height: 90 } } }),
        );
        const list = tree!.root.findByType(FlatList);
        expect(
          StyleSheet.flatten(list.props.ListHeaderComponentStyle),
        ).toMatchObject({ paddingBottom: 90 });
        // A jump the member asked for lands on rows the list must have.
        await arrives();
        expect(screenText(tree!)).toContain("Leaving at six");
        await keyboardGoes();
        expect(rows()).toContain(MESSAGE_MENU_WORDS.reply);
        const menu = tree!.root.find(
          (node) =>
            typeof node.type === "string" &&
            node.props.accessibilityRole === "menu",
        );
        act(() =>
          menu.props.onLayout({ nativeEvent: { layout: { height: 300 } } }),
        );
        expect(captured).toHaveBeenCalledWith("message-menu-shown", {
          ms: expect.any(Number),
          keyboard: true,
        });
        captured.mockRestore();
      });
    });

    it("records how long after the hold its menu showed, once", async () => {
      const captured = vi.spyOn(posthog, "captureUiEvent");
      const now = vi.spyOn(performance, "now").mockReturnValue(1000);
      await draw();
      await holdOn("Who's driving Friday?");
      const shown = () =>
        captured.mock.calls.filter(([event]) => event === "message-menu-shown");
      expect(shown()).toEqual([]);
      now.mockReturnValue(1240);
      const menu = tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menu",
      );
      const laidOut = { nativeEvent: { layout: { height: 300 } } };
      act(() => menu.props.onLayout(laidOut));
      act(() => menu.props.onLayout(laidOut));
      expect(shown()).toEqual([
        ["message-menu-shown", { ms: 240, keyboard: false }],
      ]);
      now.mockRestore();
      captured.mockRestore();
    });

    it("flags from its own sheet, and takes the flag off when picked again (#7590)", async () => {
      const flag = vi.fn(async () => undefined);
      state.chat = { ...state.chat, flag };
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.flag);
      await press("Important");
      expect(flag).toHaveBeenLastCalledWith(expect.any(String), "important");
    });

    it("puts @Name and its pick in the draft from Mention (#7590)", async () => {
      const setDraft = vi.fn();
      const setDraftPicks = vi.fn();
      state.chat = { ...state.chat, draft: "hey", setDraft, setDraftPicks };
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.mention);
      expect(setDraft).toHaveBeenCalledWith("hey @Jordan Ellis ");
      const change = setDraftPicks.mock.calls[0]?.[0] as (held: {
        people: unknown[];
        links: unknown[];
      }) => { people: unknown[] };
      expect(change({ people: [], links: [] }).people).toEqual([
        { user_id: "u1", label: "Jordan Ellis" },
      ]);
    });

    it("says who is typing under the last message, as the thread does", async () => {
      state.chat = { ...state.chat, typingUsers: ["u1"] };
      await draw();
      const row = tree!.root.find(
        (node) => node.props.testID === "typing-row.row",
      );
      expect(row.props.accessibilityLabel).toBe("Jordan Ellis is typing");
      // In the list's foot, so it scrolls with the messages, not over them.
      const foot = tree!.root.find(
        (node) => node.props.testID === "conversation-foot",
      );
      expect(
        foot.findAll((node) => node.props.testID === "typing-row.row"),
      ).toHaveLength(0);
      expect(
        row.findAll((node) => node.props.testID === "typing-row.dot"),
      ).toHaveLength(3);
    });

    // Paul, 2026-12-22: a line held open for typing left a gap over the
    // composer that never closed, and less fit with the keyboard up.
    it("leaves no gap over the composer while nobody types", async () => {
      await draw();
      const row = () =>
        tree!.root.find((node) => node.props.testID === "typing-row.row");
      expect(row().props.accessible).toBe(false);
      expect(
        row().findAll((node) => node.props.testID === "typing-row.dot"),
      ).toHaveLength(0);
      const empty = flatStyle(row().props.style);
      for (const takes of [
        "height",
        "minHeight",
        "padding",
        "paddingVertical",
        "paddingTop",
        "paddingBottom",
        "margin",
        "marginTop",
        "marginBottom",
      ])
        expect(empty[takes as keyof typeof empty] ?? 0).toBe(0);
    });

    it("opens the typing row's line while someone types", async () => {
      state.chat = { ...state.chat, typingUsers: ["u1"] };
      await draw();
      const row = tree!.root.find(
        (node) => node.props.testID === "typing-row.row",
      );
      expect(flatStyle(row.props.style).minHeight).toBeGreaterThan(0);
      // It opens inside the list, at its foot, so the list itself keeps the
      // newest message in sight for a member who is there. Native does that
      // from this prop alone; there is no other code to follow the row.
      const list = tree!.root
        .findAll((node) => (node.type as unknown) === "FlatList")
        .find((node) => node.props.inverted);
      expect(
        list!.findAll((node) => node.props.testID === "typing-row.row").length,
      ).toBeGreaterThan(0);
      // Once the messages are taller than the screen (#9180).
      await act(async () => list!.props.onContentSizeChange(402, 2000));
      expect(list!.props.maintainVisibleContentPosition).toEqual({
        minIndexForVisible: 0,
        autoscrollToTopThreshold: FOLLOW_ARRIVALS_WITHIN,
      });
    });

    it("gives someone who can time out and mute those rows beside Report (#7590)", async () => {
      state.permissions = ["members:timeout", "members:mute"];
      await draw();
      await holdOn("Who's driving Friday?");
      await press("Report, time out, mute or block");
      expect(rows().slice(-4)).toEqual([
        MESSAGE_MENU_WORDS.report,
        "Time out",
        "Mute…",
        "Block Jordan Ellis",
      ]);
    });

    it("offers only Copy text and Delete on one whose photos are still going up, and Delete stops it at once (#9543)", async () => {
      const going = message("u2", "From the lake", "2026-12-04T18:06:00Z", {
        _status: "pending",
        _uploading: true,
      } as Partial<ChatMessage>);
      state.chat = {
        ...state.chat,
        messages: [...(state.chat.messages as ChatMessage[]), going],
      };
      await draw();
      await holdOn("From the lake");
      expect(rows()).toEqual([
        MESSAGE_MENU_WORDS.copyText,
        MESSAGE_MENU_WORDS.delete,
      ]);
      await press(MESSAGE_MENU_WORDS.delete);
      expect(state.chat.discard).toHaveBeenCalledWith(going.client_message_id);
      expect(state.chat.remove).not.toHaveBeenCalled();
    });

    it("closes that menu once the photos are in, and never turns it into another (#9543)", async () => {
      const shown = state.chat.messages as ChatMessage[];
      const become = (entry: Partial<ChatMessage>) => {
        state.chat = {
          ...state.chat,
          messages: [
            ...shown,
            message("u2", "From the lake", "2026-12-04T18:06:00Z", entry),
          ],
        };
      };
      become({ _status: "pending", _uploading: true });
      await draw();
      await holdOn("From the lake");
      expect(rows()).toHaveLength(2);
      become({ _status: "pending" });
      await act(async () => state.rerender());
      expect(rows()).toEqual([]);
      become({ _status: "confirmed" });
      await act(async () => state.rerender());
      expect(rows()).toEqual([]);
    });

    it("gives a moderator Pin and Delete on their own", async () => {
      state.permissions = ["channels:manage"];
      await draw();
      await holdOn("Count me in");
      expect(rows()).toEqual([
        // Edit on their own, where someone else's has Reply (#6990).
        MESSAGE_MENU_WORDS.edit,
        MESSAGE_MENU_WORDS.replyInThread,
        MESSAGE_MENU_WORDS.forward,
        MESSAGE_MENU_WORDS.copyText,
        MESSAGE_MENU_WORDS.pin,
        MESSAGE_MENU_WORDS.remindMe,
        MESSAGE_MENU_WORDS.copyLink,
        MESSAGE_MENU_WORDS.delete,
      ]);
    });

    /** #7038: Remind me, with web's times and words. */
    describe("Remind me", () => {
      it("opens web's times in a sheet of their own, then a day and time under a line", async () => {
        await draw();
        await holdOn("Who's driving Friday?");
        await press(MESSAGE_MENU_WORDS.remindMe);
        // The message's own sheet has closed: only the times are listed.
        expect(rows()).toEqual([
          ...MESSAGE_REMINDER_PRESETS.map((preset) => preset.label),
          MESSAGE_MENU_WORDS.remindPick,
        ]);
        expect(screenText(tree!)).toContain(REMINDER_WORDS.title);
      });

      it("reminds at the time a preset names, worked out as it is pressed", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
        await draw();
        await holdOn("Who's driving Friday?");
        await press(MESSAGE_MENU_WORDS.remindMe);
        // Pressed ten minutes after the sheet opened.
        vi.setSystemTime(new Date(2026, 10, 14, 15, 10));
        await press("In 20 minutes");
        expect(state.setReminder).toHaveBeenCalledWith(
          "m1",
          new Date(2026, 10, 14, 15, 30),
        );
        expect(rows()).toEqual([]);
        vi.useRealTimers();
      });

      it("opens a day and time of your own, and sets tomorrow at 9:00 AM from it", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
        await draw();
        await holdOn("Who's driving Friday?");
        await press(MESSAGE_MENU_WORDS.remindMe);
        await press(MESSAGE_MENU_WORDS.remindPick);
        expect(rows()).toEqual([]);
        await press(REMINDER_WORDS.set);
        expect(state.setReminder).toHaveBeenCalledWith(
          "m1",
          new Date(2026, 10, 15, 9, 0),
        );
        // Set closes the sheet.
        expect(screenText(tree!)).not.toContain(REMINDER_WORDS.set);
        vi.useRealTimers();
      });

      it("has no way in on a deleted message, which can't be held at all", async () => {
        // `canOpenMessageActions` refuses a deleted row before the sheet's
        // rows are worked out, so this pins the way in, not `canRemind`.
        const messages = state.chat.messages as ChatMessage[];
        state.chat.messages = messages.map((message) =>
          message.id === "m3" ? { ...message, is_deleted: true } : message,
        );
        await draw();
        // A face opens its sender's page, and holds as its row does; only
        // the rows are counted.
        const holdable = pressables().filter(
          (node) =>
            typeof node.props.onLongPress === "function" &&
            node.props.testID !== "sender-face",
        );
        expect(holdable).toHaveLength(messages.length - 1);
        await expect(holdOn("Count me in")).rejects.toThrow();
      });
    });

    it("pushes the message's thread from Reply in a thread, and offers none in a direct conversation", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.replyInThread);
      expect(vi.mocked(expoRouter.useRouter)().push).toHaveBeenCalledWith(
        "/thread?channel=ch1&thread=m1",
      );
      act(() => tree?.unmount());
      state.channels = [{ id: "ch1", name: "Sam Rivera", type: "DM" }];
      await draw();
      await holdOn("Who's driving Friday?");
      expect(rows()).not.toContain(MESSAGE_MENU_WORDS.replyInThread);
    });

    it("saves a message's photos to Photos, dated from when it was sent (#7567)", async () => {
      const photos = message("u1", "From Saturday", "2026-12-04T18:00:00Z", {
        attachment_count: 2,
      });
      state.chat = { ...state.chat, messages: [photos] };
      state.attachments = {
        [photos.id]: [
          {
            id: "a1",
            message_id: photos.id,
            filename: "IMG_1.jpg",
            content_type: "image/jpeg",
            download_url: "https://storage.example.test/a1",
          },
          {
            id: "a2",
            message_id: photos.id,
            filename: "notes.pdf",
            content_type: "application/pdf",
            download_url: "https://storage.example.test/a2",
          },
        ],
      };
      await draw();
      await holdOn("From Saturday");
      const listed = rows();
      // After Copy text and Copy Image, before Save; the PDF isn't a photo.
      expect(listed.indexOf("Save to Photos")).toBe(
        listed.indexOf(MESSAGE_MENU_WORDS.copyText) + 2,
      );
      // Held on the PDF, there is no picture to copy (#8634).
      const pdf = tree!.root.findAll(
        (node) =>
          node.props.testID === "message-files.file" &&
          typeof node.props.onLongPress === "function",
      )[0]!;
      await act(async () => pdf.props.onLongPress());
      expect(rows()).toContain("Save to Photos");
      expect(rows()).not.toContain(PHOTOS_COPY.copyImage);
      await press("Save to Photos");
      expect(state.savedPhotos).toEqual([
        {
          id: "a1",
          url: "https://storage.example.test/a1",
          filename: "IMG_1.jpg",
          contentType: "image/jpeg",
          sentAt: "2026-12-04T18:00:00Z",
        },
      ]);
      expect(state.toasts).toContain("Saved to Photos");
    });

    it("offers no Save to Photos or Copy Image on a message without photos", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      expect(rows().join()).not.toContain("Photos");
      expect(rows()).not.toContain(PHOTOS_COPY.copyImage);
    });

    it("copies a message's only photo, or the one of several that was held (#8634)", async () => {
      const sent = (id: string, count: number) => ({
        [id]: Array.from({ length: count }, (_, i) => ({
          id: `${id}-${i + 1}`,
          message_id: id,
          filename: `IMG_${i + 1}.jpg`,
          content_type: "image/jpeg",
          download_url: `https://storage.example.test/${id}-${i + 1}`,
        })),
      });
      const one = message("u1", "The one photo", "2026-12-04T18:00:00Z", {
        attachment_count: 1,
      });
      const two = message("u1", "From Saturday", "2026-12-04T18:01:00Z", {
        attachment_count: 2,
      });
      state.chat = { ...state.chat, messages: [one, two] };
      state.attachments = { ...sent(one.id, 1), ...sent(two.id, 2) };
      await draw();

      await holdOn("The one photo");
      expect(rows().indexOf(PHOTOS_COPY.copyImage)).toBe(
        rows().indexOf(MESSAGE_MENU_WORDS.copyText) + 1,
      );
      await press(PHOTOS_COPY.copyImage);
      expect(state.copiedPhotos).toEqual([`${one.id}-1`]);

      // Held on its words, a message with two photos has no one to copy.
      await holdOn("From Saturday");
      expect(rows()).not.toContain(PHOTOS_COPY.copyImage);
      const held = tree!.root.findAll(
        (node) =>
          node.props.testID === "message-files.photo" &&
          typeof node.props.onLongPress === "function" &&
          typeof node.type === "string",
      );
      expect(held).toHaveLength(3);
      // The list draws the newest message first, so this is its second photo.
      await act(async () => held[1]!.props.onLongPress());
      await press(PHOTOS_COPY.copyImage);
      expect(state.copiedPhotos).toEqual([`${one.id}-1`, `${two.id}-2`]);
    });

    it("copies the message's link and says so", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.copyLink);
      expect(state.copied[0]).toContain("m1");
      expect(state.toasts).toContain(MESSAGE_MENU_WORDS.linkCopied);
    });

    it("marks unread from the message", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.markUnread);
      expect(state.markUnread).toHaveBeenCalledWith("m1");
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

    describe("Close sign-ups, Close form and Close Find a time (#7590)", () => {
      const withSignup = (sender: string) =>
        (state.chat.messages as ChatMessage[]).push(
          message(sender, "Car wash", "2026-12-04T18:06:00Z", {
            kind: "signup",
            payload: {
              title: "Car wash",
              slots: [{ id: "s1", label: "Friday", capacity: 2 }],
            },
            actions: [],
          } as Partial<ChatMessage>),
        );
      // A card's press-and-hold is the card's own (`kit.openActions`).
      const holdCard = async () => {
        const card = (state.chat.messages as ChatMessage[]).at(-1)!;
        const kit = state.cardKits[state.cardKits.length - 1]!;
        await act(async () =>
          (kit.openActions as (message: ChatMessage) => void)(card),
        );
      };

      it("gives the poster Close sign-ups, which asks in today's words, then closes", async () => {
        state.chat.closeCard = vi.fn(async () => undefined);
        withSignup("u2");
        await draw();
        await holdCard();
        expect(rows()).toContain(CLOSE_SIGNUP_LABEL);
        await press(CLOSE_SIGNUP_LABEL);
        expect(state.chat.closeCard).not.toHaveBeenCalled();
        expect(screenText(tree!)).toContain(CLOSE_SIGNUP_CONFIRM_TITLE);
        expect(screenText(tree!)).toContain(CLOSE_SIGNUP_CONFIRM_BODY);
        await press(CLOSE_SIGNUP_CONFIRM_LABEL);
        const card = (state.chat.messages as ChatMessage[]).at(-1)!;
        expect(state.chat.closeCard).toHaveBeenCalledWith(card.id, "signup");
      });

      it("says why a close was refused", async () => {
        state.chat.closeCard = vi.fn(async () => {
          throw new MemberFacingError("This sign-up is already closed.");
        });
        withSignup("u2");
        await draw();
        await holdCard();
        await press(CLOSE_SIGNUP_LABEL);
        await press(CLOSE_SIGNUP_CONFIRM_LABEL);
        expect(state.toasts).toEqual([
          "Couldn't close sign-ups. This sign-up is already closed.",
        ]);
      });

      it("is a manager's on someone else's card, never another member's", async () => {
        state.chat.closeCard = vi.fn(async () => undefined);
        withSignup("u1");
        await draw();
        await holdCard();
        expect(rows()).not.toContain(CLOSE_SIGNUP_LABEL);
        act(() => tree?.unmount());

        state.permissions = ["channels:manage"];
        await draw();
        await holdCard();
        expect(rows()).toContain(CLOSE_SIGNUP_LABEL);
      });

      it("offers none in an archived conversation", async () => {
        state.chat.closeCard = vi.fn(async () => undefined);
        state.channels = [
          {
            id: "ch1",
            name: "Trip",
            type: "GROUP_DM",
            can_post: false,
            member_ids: ["u1"],
            archived_at: "2026-11-17T00:00:00.000Z",
          },
        ];
        withSignup("u2");
        await draw();
        await holdCard();
        expect(rows()).not.toContain(CLOSE_SIGNUP_LABEL);
      });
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

    it("opens the same picker from the chips' + (#6967)", async () => {
      const held = message("u1", "Dues are in", "2026-12-04T18:07:00Z", {
        reactions: { "reaction:👍": ["u1"] },
      } as Partial<ChatMessage>);
      state.chat = { ...state.chat, messages: [held] };
      await draw();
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
          handlers.onSuccess({
            alreadyReported: false,
            report: { to: state.reportTo },
          }),
      );
      await draw();
      await holdOn("Who's driving Friday?");
      await about();
      await press(MESSAGE_MENU_WORDS.report);
      expect(screenText(tree!)).toContain(REPORT_FORM_PROMPT);
      const reason = REPORT_REASON_OPTIONS[0]!;
      await press(reason.label);
      await press(REPORT_SEND_LABEL);
      expect(state.report).toHaveBeenCalledWith(
        { messageId: "m1", reason: reason.reason, details: "" },
        expect.anything(),
      );
      expect(
        state.toasts.some((line) => line.startsWith(REPORT_SENT_TITLE)),
      ).toBe(true);
      expect(screenText(tree!)).not.toContain(REPORT_FORM_PROMPT);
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
      expect(rows()).toContain("Report or block");
    });
  });

  it("says when a channel has nothing in it yet", async () => {
    state.chat = { ...state.chat, messages: [] };
    await draw();
    expect(screenText(tree!)).toContain(EMPTY_PLACES.channel.line);
  });

  it("doesn't ask someone to say something where they can't post (#9088)", async () => {
    state.channels = [
      { id: "ch1", name: "general", type: "TEXT", can_post: false },
    ];
    state.chat = { ...state.chat, messages: [] };
    await draw();
    expect(screenText(tree!)).not.toContain(EMPTY_PLACES.channel.line);
    expect(screenText(tree!)).toContain(EMPTY_PLACES.quietChannel.line);
  });

  it("says who is writing the first message of an empty conversation", async () => {
    state.chat = { ...state.chat, messages: [], typingUsers: ["u1"] };
    await draw();
    expect(screenText(tree!)).toContain(EMPTY_PLACES.channel.line);
    const row = tree!.root.find(
      (node) => node.props.testID === "typing-row.row",
    );
    expect(row.props.accessibilityLabel).toBe("Jordan Ellis is typing");
  });

  it("draws this phone's density, and the channel's own over it", async () => {
    setChatDensity("compact");
    await draw();
    // Compact draws no face at all, where Cozy draws one per run.
    expect(bubblesOf(tree!.root, "own")).toHaveLength(0);
    expect(tree!.root.findAllByType(Face)).toHaveLength(0);
    act(() => tree?.unmount());

    setChannelDensity("ch1", "bubbles");
    await draw();
    // The viewer (u2) sent "Count me in": their own bubble, on the right.
    expect(bubblesOf(tree!.root, "own")).toHaveLength(1);
    expect(bubblesOf(tree!.root, "theirs")).toHaveLength(2);
  });

  /**
   * Forward (#7028), as web's Forward cases in `conversation.spec` (#6524):
   * the sheet's row asks only where, and the message waits above the
   * composer of the conversation picked.
   */
  /** #6990: Reply and Edit stage the message above the composer. */
  describe("Reply and Edit from the sheet", () => {
    const holdOn = async (words: string) => {
      const row = pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes(words),
      );
      if (!row) throw new Error(`No row holding "${words}"`);
      await act(async () => row.props.onLongPress());
    };
    const field = () =>
      tree!.root.find((node) => (node.type as unknown) === "TextInput");
    /** The rows of the open sheet. */
    const held = () =>
      pressables()
        .filter((node) => node.props.accessibilityRole === "menuitem")
        .map((node) => node.props.accessibilityLabel as string);
    beforeEach(() => {
      state.channels = [
        { id: "ch1", name: "general", type: "TEXT", can_post: true },
      ];
      state.chat = {
        ...state.chat,
        draft: "On my way",
        edit: vi.fn(async () => undefined),
      };
    });

    it("stages a reply to a reply, sends it to that reply, and takes it out of the box (#8205)", async () => {
      const messages = state.chat.messages as ChatMessage[];
      // A reply to a reply quotes the reply it answers, not its thread's root.
      const answered = message("u1", "Me too", "2026-12-04T18:06:00Z", {
        reply_to_id: messages[0]!.id,
      } as Partial<ChatMessage>);
      messages.push(answered);
      await draw();
      await holdOn("Me too");
      await press(MESSAGE_MENU_WORDS.reply);
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.replyingTo);
      expect(screenText(tree!)).toContain("Jordan Ellis");
      await press(COMPOSER_WORDS.send);
      expect(state.chat.send).toHaveBeenCalledWith("On my way", {
        replyToId: answered.id,
        mentionPicks: null,
        rolePicks: null,
        restoreText: "On my way",
        clientMessageId: expect.any(String),
        onRefused: expect.any(Function),
      });
      expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.replyingTo);
    });

    it("puts the reply back when the outbox refuses the send", async () => {
      state.chat = { ...state.chat, send: vi.fn(async () => false) };
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.reply);
      await press(COMPOSER_WORDS.send);
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.replyingTo);
      // Send again carries it.
      await press(COMPOSER_WORDS.send);
      const root = (state.chat.messages as ChatMessage[])[0]!.id;
      expect(
        vi
          .mocked(state.chat.send as (...args: unknown[]) => unknown)
          .mock.calls.map(
            (call) => (call[1] as { replyToId: string }).replyToId,
          ),
      ).toEqual([root, root]);
    });

    it("gives up a waiting forward when a reply is started", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.forward);
      await press("#general");
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.forwardingFrom);
      await holdOn("I can take four");
      await press(MESSAGE_MENU_WORDS.reply);
      const said = screenText(tree!);
      expect(said).not.toContain(COMPOSER_WORDS.forwardingFrom);
      expect(said).toContain(COMPOSER_WORDS.replyingTo);
      await press(COMPOSER_WORDS.send);
      expect(state.forwardSend).not.toHaveBeenCalled();
    });

    it("lets a forward arriving replace a staged reply", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.reply);
      await holdOn("I can take four");
      await press(MESSAGE_MENU_WORDS.forward);
      await press("#general");
      const said = screenText(tree!);
      expect(said).toContain(COMPOSER_WORDS.forwardingFrom);
      expect(said).not.toContain(COMPOSER_WORDS.replyingTo);
    });

    it("opens the viewer's own message for editing and saves through the channel", async () => {
      await draw();
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.edit);
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.editing);
      expect(field().props.value).toBe("Count me in");
      await act(async () => field().props.onChangeText("Count me out"));
      await press(COMPOSER_WORDS.saveEdit);
      const own = (state.chat.messages as ChatMessage[])[2]!;
      expect(state.chat.edit).toHaveBeenCalledWith(
        own.id,
        "Count me out",
        [],
        [],
      );
      expect(state.chat.send).not.toHaveBeenCalled();
      // The draft comes back once the edit has saved.
      expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.editing);
      expect(field().props.value).toBe("On my way");
    });

    it("gives up a waiting forward when an edit is started, and a forward arriving replaces the edit", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.forward);
      await press("#general");
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.edit);
      expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.forwardingFrom);
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.editing);
      await holdOn("I can take four");
      await press(MESSAGE_MENU_WORDS.forward);
      await press("#general");
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.forwardingFrom);
      expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.editing);
      expect(field().props.value).toBe("On my way");
    });

    it("offers no Reply, Edit or Forward while a forward is on its way", async () => {
      let land = () => undefined as void;
      state.forwardSend = vi.fn(
        () =>
          new Promise<unknown>(
            (resolve) => (land = () => resolve({ id: "f1" })),
          ),
      );
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.forward);
      await press("#general");
      await press(COMPOSER_WORDS.send);
      await holdOn("I can take four");
      const offered = held();
      expect(offered).not.toContain(MESSAGE_MENU_WORDS.reply);
      expect(offered).not.toContain(MESSAGE_MENU_WORDS.forward);
      expect(offered).toContain(MESSAGE_MENU_WORDS.copyText);
      expect(offered).not.toContain(MESSAGE_MENU_WORDS.mention);
      await press(MESSAGE_MENU_WORDS.copyText);
      await holdOn("Count me in");
      expect(held()).toContain(MESSAGE_MENU_WORDS.copyText);
      expect(held()).not.toContain(MESSAGE_MENU_WORDS.edit);
      await act(async () => land());
    });

    it("offers no Reply while an edit is saving, and no Mention while one is open", async () => {
      let land = () => undefined as void;
      state.chat = {
        ...state.chat,
        edit: vi.fn(() => new Promise<void>((resolve) => (land = resolve))),
      };
      await draw();
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.edit);
      await holdOn("I can take four");
      expect(held()).toContain(MESSAGE_MENU_WORDS.reply);
      expect(held()).not.toContain(MESSAGE_MENU_WORDS.mention);
      await press(MESSAGE_MENU_WORDS.copyText);
      await act(async () => field().props.onChangeText("Count me out"));
      await press(COMPOSER_WORDS.saveEdit);
      await holdOn("I can take four");
      expect(held()).not.toContain(MESSAGE_MENU_WORDS.reply);
      await act(async () => land());
      expect(held()).toContain(MESSAGE_MENU_WORDS.reply);
      expect(held()).toContain(MESSAGE_MENU_WORDS.mention);
    });

    it("offers no Reply in the photo viewer either while an edit is saving", async () => {
      let land = () => undefined as void;
      const photo = message("u1", "The dock", "2026-12-04T18:07:00Z", {
        attachment_count: 1,
      });
      state.chat = {
        ...state.chat,
        messages: [...(state.chat.messages as ChatMessage[]), photo],
        edit: vi.fn(() => new Promise<void>((resolve) => (land = resolve))),
      };
      state.attachments = {
        [photo.id]: [
          {
            id: "a1",
            message_id: photo.id,
            filename: "IMG_1.jpg",
            content_type: "image/jpeg",
            download_url: "https://storage.example.test/a1",
          },
        ],
      };
      await draw();
      const viewerReply = () =>
        tree!.root.findAll((node) => node.props.photos && node.props.onGoTo)[0]!
          .props.onReply as unknown;
      expect(viewerReply()).toBeTypeOf("function");
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.edit);
      await act(async () => field().props.onChangeText("Count me out"));
      await press(COMPOSER_WORDS.saveEdit);
      expect(viewerReply()).toBeUndefined();
      await act(async () => land());
      expect(viewerReply()).toBeTypeOf("function");
    });

    it("keeps a GIF as a card with nothing waiting", async () => {
      await draw();
      let staged = false;
      await act(async () => {
        staged = gifWire.stage!({
          provider: "giphy",
          id: "g1",
          title: "Dancing",
          url: "https://media.example.test/g1.gif",
          width: 200,
          height: 100,
          token: "t",
        } as never);
      });
      expect(staged).toBe(true);
    });

    it("sends a GIF as the staged reply, giving the reply back if it couldn't queue", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.reply);
      // One waiting means the GIF goes now, rather than waiting as a card.
      expect(gifWire.stage!({} as never)).toBe(false);
      let taken: ReturnType<NonNullable<typeof gifWire.takeReply>> = null;
      await act(async () => {
        taken = gifWire.takeReply!();
      });
      expect(taken!.replyToId).toBe(
        (state.chat.messages as ChatMessage[])[0]!.id,
      );
      expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.replyingTo);
      await act(async () => taken!.giveBack());
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.replyingTo);
    });

    it("drops a reply when its message is deleted underneath it", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.reply);
      const messages = state.chat.messages as ChatMessage[];
      state.chat = {
        ...state.chat,
        messages: [
          { ...messages[0]!, is_deleted: true } as ChatMessage,
          ...messages.slice(1),
        ],
      };
      await act(async () => state.rerender());
      expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.replyingTo);
    });
  });

  describe("an answer waiting to be posted here (#7370)", () => {
    afterEach(() => {
      askWire.askPost = null;
      askWire.failure = null;
      askWire.cancel.mockReset();
    });

    it("empties the box once the answer posted, and sends its note", async () => {
      const setDraft = vi.fn();
      const setDraftPicks = vi.fn();
      state.chat = { ...state.chat, setDraft, setDraftPicks };
      await draw();
      await act(async () => {
        askWire.posted!.clearDraft();
        askWire.posted!.sendNote("See you there", []);
      });
      expect(setDraft).toHaveBeenCalledExactlyOnceWith("");
      const change = setDraftPicks.mock.calls[0]?.[0] as () => unknown;
      expect(change()).toEqual(NO_DRAFT_PICKS);
      expect(state.chat.send).toHaveBeenLastCalledWith("See you there", {
        mentionPicks: [],
        keepDraft: true,
      });
    });

    it("says in an error toast that it couldn't be posted", async () => {
      askWire.failure = { line: "Couldn't check who can see it", retry: true };
      await draw();
      expect(state.toasts).toContain("Couldn't check who can see it");
    });

    it("waits in the composer, Send posts it, and its remove gives it up", async () => {
      const post = vi.fn();
      askWire.askPost = {
        lines: ["Not everyone here can open: Cabinet."],
        warned: true,
        posting: false,
        post,
      };
      await draw();
      await act(async () =>
        askWire.setTarget!({
          kind: "ask",
          turnId: "t1",
          question: "when is formal",
          text: "Formal is Saturday.",
        }),
      );
      const said = screenText(tree!);
      expect(said).toContain("Formal is Saturday.");
      expect(said).toContain("Not everyone here can open: Cabinet.");
      const send = tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "send-button.frame",
      );
      expect(send.props.accessibilityLabel).toBe(ASK_POST_COPY.post_anyway);
      await act(async () => send.props.onPress());
      expect(post).toHaveBeenCalledOnce();
      await press(ASK_POST_COPY.cancel);
      expect(askWire.cancel).toHaveBeenCalledOnce();
    });
  });

  describe("Forward from the sheet", () => {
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
    const push = () => vi.mocked(expoRouter.useRouter)().push;
    const send = () =>
      pressables().find(
        (node) => node.props.accessibilityLabel === COMPOSER_WORDS.send,
      )!;
    const strip = () =>
      pressables().filter(
        (node) =>
          node.props.accessibilityLabel === COMPOSER_WORDS.stopForwarding,
      );
    beforeEach(() => {
      state.channels = [
        { id: "ch1", name: "general", type: "TEXT", can_post: true },
        { id: "ch2", name: "rides", type: "TEXT", can_post: true },
      ];
    });
    const pickFor = async (words: string, destination: string) => {
      await holdOn(words);
      await press(MESSAGE_MENU_WORDS.forward);
      expect(screenText(tree!)).toContain(FORWARD_SHEET_TITLE);
      await press(destination);
    };

    it("offers no Forward on a message that can't be passed on", async () => {
      const messages = state.chat.messages as ChatMessage[];
      state.chat = {
        ...state.chat,
        messages: [
          ...messages,
          // An imported archive row: the API has nothing to forward.
          message("u1", "From the old server", "2026-12-04T18:06:00Z", {
            kind: "imported",
          } as Partial<ChatMessage>),
        ],
      };
      await draw();
      await holdOn("From the old server");
      expect(rows()).not.toContain(MESSAGE_MENU_WORDS.forward);
    });

    it("picked for this conversation, the message waits above the composer without leaving", async () => {
      await draw();
      await pickFor("Who's driving Friday?", "#general");
      expect(push()).not.toHaveBeenCalled();
      const said = screenText(tree!);
      expect(said).toContain(COMPOSER_WORDS.forwardingFrom);
      expect(said).toContain("Jordan Ellis");
      expect(strip()).toHaveLength(1);
      // The picker has closed; nothing is sent until Send.
      expect(said).not.toContain(FORWARD_SHEET_TITLE);
      expect(state.forwardSend).not.toHaveBeenCalled();
    });

    it("is removed by its own button, and nothing is forwarded", async () => {
      await draw();
      await pickFor("Who's driving Friday?", "#general");
      await press(COMPOSER_WORDS.stopForwarding);
      expect(strip()).toHaveLength(0);
      expect(state.forwardSend).not.toHaveBeenCalled();
    });

    it("picked for another conversation, that one is pushed and takes the message as it opens", async () => {
      await draw();
      await pickFor("Who's driving Friday?", "#rides");
      expect(push()).toHaveBeenCalledWith(channelPath("ch2"));
      // Not here: this conversation keeps its plain composer.
      expect(strip()).toHaveLength(0);
      act(() => tree?.unmount());

      await draw({ channelId: "ch2" });
      expect(strip()).toHaveLength(1);
      expect(screenText(tree!)).toContain("Who's driving Friday?");
      act(() => tree?.unmount());

      // Taken once: opening it again finds nothing waiting.
      await draw({ channelId: "ch2" });
      expect(strip()).toHaveLength(0);
    });

    it("lets a forward go when a conversation it wasn't picked for opens", async () => {
      await draw();
      await pickFor("Who's driving Friday?", "#rides");
      act(() => tree?.unmount());
      await draw();
      act(() => tree?.unmount());
      await draw({ channelId: "ch2" });
      expect(strip()).toHaveLength(0);
    });

    it("sends with the note through one request, joins the timeline and says Forwarded", async () => {
      state.chat = { ...state.chat, draft: "For Friday" };
      await draw();
      await pickFor("Who's driving Friday?", "#general");
      await press(COMPOSER_WORDS.send);
      expect(state.forwardSend).toHaveBeenCalledTimes(1);
      expect(state.forwardSend.mock.calls[0]![0]).toMatchObject({
        messageId: "m1",
        channelId: "ch1",
        content: "For Friday",
        mentionPicks: [],
      });
      // Never the outbox: a forward is its own request.
      expect(state.chat.send).not.toHaveBeenCalled();
      // The row the server answered joins a loaded timeline at once (and a
      // conversation with nothing loaded is left for its own read), and
      // the list goes to it.
      expect(state.merged).toEqual([chatMessagesKey("ch1")]);
      expect(state.mergedInto).toEqual([
        { cache: { loaded: true }, row: { id: "f1" } },
        undefined,
      ]);
      expect(tree!.root.findByType(Timeline).props.follow).toBe(1);
      expect(state.toasts).toContain(FORWARD_DONE_ANNOUNCEMENT);
      expect(state.chat.setDraft).toHaveBeenCalledWith("");
      expect(strip()).toHaveLength(0);
      // The tasks its note links are read again once it landed (#7062).
      expect(state.refreshedMentions).toContain("For Friday");
    });

    it("stays waiting when it fails, and Send again reuses its key until the note changes", async () => {
      state.forwardSend = vi.fn(async () => {
        throw Object.assign(new Error("down"), { status: 503 });
      });
      state.chat = { ...state.chat, draft: "For Friday" };
      await draw();
      await pickFor("Who's driving Friday?", "#general");
      await press(COMPOSER_WORDS.send);
      await press(COMPOSER_WORDS.send);
      expect(strip()).toHaveLength(1);
      expect(state.merged).toEqual([]);
      const keys = state.forwardSend.mock.calls.map(
        ([input]) => input.clientMessageId,
      );
      expect(keys[0]).toBeTruthy();
      expect(keys[1]).toBe(keys[0]);

      state.chat = { ...state.chat, draft: "For Saturday" };
      await act(async () => state.rerender());
      await press(COMPOSER_WORDS.send);
      expect(state.forwardSend.mock.calls[2]![0].clientMessageId).not.toBe(
        keys[0],
      );
    });

    it("forwards the same message with the same note again as a new forward, once the first has landed", async () => {
      await draw();
      await pickFor("Who's driving Friday?", "#general");
      await press(COMPOSER_WORDS.send);
      await pickFor("Who's driving Friday?", "#general");
      await press(COMPOSER_WORDS.send);
      const keys = state.forwardSend.mock.calls.map(
        ([input]) => input.clientMessageId,
      );
      expect(keys).toHaveLength(2);
      expect(keys[1]).not.toBe(keys[0]);
    });

    it("forwards nothing when the picker is closed without a pick", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      await press(MESSAGE_MENU_WORDS.forward);
      // The sheet's X.
      await press(CONTROL_WORDS.close);
      expect(screenText(tree!)).not.toContain(FORWARD_SHEET_TITLE);
      expect(strip()).toHaveLength(0);
      expect(push()).not.toHaveBeenCalled();
      const box = vi.fn();
      receiveStagedForward("ch2", box)();
      expect(box).not.toHaveBeenCalled();
      expect(state.forwardSend).not.toHaveBeenCalled();
    });

    it("lets a forward go when its conversation never took it and this one comes back to the front", async () => {
      await draw();
      await pickFor("Who's driving Friday?", "#rides");
      // The pushed conversation never drew (it didn't load); Back.
      act(() => blur());
      act(() => refocus());
      expect(strip()).toHaveLength(0);
      const box = vi.fn();
      receiveStagedForward("ch2", box)();
      expect(box).not.toHaveBeenCalled();
    });

    it("doesn't name the author of a copy the member's block list hides", async () => {
      stageForward("ch1", {
        messageId: "m9",
        preview: {
          message_id: "m8",
          channel_id: "ch2",
          sender_id: "u3",
          author_name: "Ava Stone",
          content: "Rides leave at six",
          gif: null,
          attachment_count: 0,
          created_at: "2026-12-04T18:00:00Z",
          deleted: false,
          sender_blocked: false,
        },
        hidden: "Blocked message",
      });
      await draw();
      const said = screenText(tree!);
      expect(strip()).toHaveLength(1);
      expect(said).toContain(COMPOSER_WORDS.forwarding);
      expect(said).not.toContain(COMPOSER_WORDS.forwardingFrom);
      expect(said).not.toContain("Ava Stone");
      expect(said).toContain("Blocked message");
      expect(said).not.toContain("Rides leave at six");
    });

    it("is held offline with a line saying so, since a forward has no outbox", async () => {
      state.offline = true;
      await draw();
      await pickFor("Who's driving Friday?", "#general");
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.forwardOffline);
      expect(send().props.disabled).toBe(true);
    });

    it("says so where the conversation has no composer for it to wait above", async () => {
      state.channels = [
        { id: "ch1", name: "general", type: "TEXT", can_post: false },
      ];
      await draw();
      // The picker offers nowhere here, so the message arrives staged, as
      // from a conversation whose list was a moment stale.
      stageForward("ch1", {
        messageId: "m9",
        preview: {
          message_id: "m9",
          channel_id: "ch2",
          sender_id: "u1",
          author_name: null,
          content: "Rides leave at six",
          gif: null,
          attachment_count: 0,
          created_at: "2026-12-04T18:00:00Z",
          deleted: false,
          sender_blocked: false,
        },
        hidden: null,
      });
      act(() => tree?.unmount());
      await draw();
      expect(state.toasts).toContain(FORWARD_UNAVAILABLE_BODY);
      expect(strip()).toHaveLength(0);
    });
  });

  it("shows who moved in, in the default channel alone (#6560)", async () => {
    state.house = {
      members: [
        {
          id: "mem-9",
          display_name: "Zoe Park",
          joined_at: new Date(Date.now() - 60_000).toISOString(),
        },
      ],
    };
    const general = { id: "ch1", name: "general", type: "TEXT" };
    state.channels = [general];
    await draw();
    expect(tree!.root.findByType(Timeline).props.movedIn).toBeUndefined();
    act(() => tree?.unmount());
    state.channels = [{ ...general, is_default: true }];
    await draw();
    expect(tree!.root.findByType(Timeline).props.movedIn).toMatchObject([
      { id: "mem-9", name: "Zoe Park" },
    ]);
  });

  /**
   * #8187: a task, event or document sent here from its own menu waits in
   * the box as a card, already made: Open goes to it, never a form.
   */
  describe("an item sent here with Send in chat", () => {
    const BYLAWS = () =>
      sharedDocumentCard({ id: "doc-1", name: "Bylaws", folder: "Exec" });

    it("waits in the box of the conversation it was sent to", async () => {
      stageCard("ch1", BYLAWS());
      await draw();
      const said = screenText(tree!);
      expect(said).toContain("Bylaws");
      expect(said).toContain(COMPOSER_CARD_WORDS.placeholder);
    });

    it("is let go by any other conversation opening", async () => {
      stageCard("ch2", BYLAWS());
      await draw();
      expect(screenText(tree!)).not.toContain("Bylaws");
      const box = vi.fn();
      receiveStagedCard("ch2", box)();
      expect(box).not.toHaveBeenCalled();
    });

    it("says how many here can't open a document", async () => {
      reach.value = { members: 30, cant_open: 2 };
      stageCard("ch1", BYLAWS());
      await draw();
      expect(screenText(tree!)).toContain(COMPOSER_CARD_WORDS.cantOpen(2, 30));
      reach.value = undefined;
    });

    it("says who here an event leaves out, and Invite opens the sheet (#8279)", async () => {
      eventReach.value = {
        members: 2,
        left_out: ["u2"],
        can_invite: true,
        can_require: true,
      };
      stageCard(
        "ch1",
        sharedEventCard(
          {
            id: "ev-1",
            name: "Work Week Day 1",
            start_time: "2027-01-09T17:00:00.000Z",
            end_time: "2027-01-09T23:00:00.000Z",
          },
          new Date(),
        ),
      );
      await draw();
      expect(screenText(tree!)).toContain("isn't invited.");
      expect(invite.props).toMatchObject({ open: false, eventId: "ev-1" });
      await press(COMPOSER_CARD_WORDS.invite);
      expect(invite.props).toMatchObject({ open: true, eventId: "ev-1" });
      eventReach.value = undefined;
      invite.props = null;
    });

    const send = () =>
      pressables().find(
        (node) => node.props.accessibilityLabel === COMPOSER_WORDS.send,
      )!;
    const waits = () => screenText(tree!).includes("Bylaws");

    it("goes with the words under it, and leaves the box only once it is sent", async () => {
      const sendCard = vi
        .fn()
        .mockResolvedValueOnce({ ok: false, error: "No" })
        .mockResolvedValueOnce({ ok: true });
      state.chat = { ...state.chat, sendCard, draft: "Read this" };
      stageCard("ch1", BYLAWS());
      await draw();
      await press(COMPOSER_WORDS.send);
      expect(sendCard).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: "document", recordId: "doc-1" }),
        { content: "Read this", mentionPicks: [] },
      );
      expect(waits()).toBe(true);
      await press(COMPOSER_WORDS.send);
      expect(sendCard).toHaveBeenCalledTimes(2);
      expect(waits()).toBe(false);
    });

    it("is taken out of the box by its remove", async () => {
      stageCard("ch1", BYLAWS());
      await draw();
      await press(
        COMPOSER_CARD_WORDS.remove(COMPOSER_CARD_WORDS.thing.document),
      );
      expect(waits()).toBe(false);
    });

    it("is held offline, since it has no outbox, but a reply over it isn't", async () => {
      state.offline = true;
      state.chat = { ...state.chat, draft: "Six works" };
      stageCard("ch1", BYLAWS());
      await draw();
      expect(send().props.disabled).toBe(true);
      const row = pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes(
            "Who's driving Friday?",
          ),
      )!;
      await act(async () => row.props.onLongPress());
      await press(MESSAGE_MENU_WORDS.reply);
      expect(waits()).toBe(false);
      expect(send().props.disabled).toBeFalsy();
    });

    it("waits for this conversation to be the one in front", async () => {
      await draw();
      act(() => blur());
      stageCard("ch1", BYLAWS());
      stageWords("ch1", "https://forms.gle/abc");
      await act(async () => state.rerender());
      expect(waits()).toBe(false);
      expect(state.chat.setDraft).not.toHaveBeenCalled();
      await act(async () => refocus());
      expect(waits()).toBe(true);
      expect(state.chat.setDraft).toHaveBeenCalledWith("https://forms.gle/abc");
    });

    it("says so where the member can't post", async () => {
      state.channels = [
        { id: "ch1", name: "general", type: "TEXT", can_post: false },
      ];
      stageCard("ch1", BYLAWS());
      await draw();
      expect(waits()).toBe(false);
      expect(state.toasts).toContain(COMPOSER_CARD_WORDS.unavailable);
    });

    it("opens the document's own screen from its card", async () => {
      stageCard("ch1", BYLAWS());
      await draw();
      await press(COMPOSER_CARD_WORDS.open(COMPOSER_CARD_WORDS.thing.document));
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
        "/resource-file?id=doc-1&opened=chat",
      );
    });
  });

  describe("a link sent here from a Frapp Intelligence answer (#8555)", () => {
    const LINK = "https://forms.gle/abc";

    it("goes after the saved draft, once that is in the box", async () => {
      const setDraft = vi.fn();
      state.chat = { ...state.chat, draftReady: false, setDraft };
      stageWords("ch1", LINK);
      await draw();
      expect(setDraft).not.toHaveBeenCalled();
      state.chat = {
        ...state.chat,
        draft: "Please fill this out:",
        draftReady: true,
      };
      await act(async () =>
        tree!.update(
          <FrappUi>
            <ChannelScreen channelId="ch1" />
          </FrappUi>,
        ),
      );
      expect(setDraft).toHaveBeenCalledExactlyOnceWith(
        `Please fill this out: ${LINK}`,
      );
    });

    it("says so where the member can't post", async () => {
      const setDraft = vi.fn();
      state.chat = { ...state.chat, setDraft };
      state.channels = [
        { id: "ch1", name: "general", type: "TEXT", can_post: false },
      ];
      stageWords("ch1", LINK);
      await draw();
      expect(setDraft).not.toHaveBeenCalled();
      expect(state.toasts).toContain(COMPOSER_CARD_WORDS.unavailable);
    });
  });

  describe("minutes sent here with Send in chat (#7285, #8187)", () => {
    const MINUTES = () =>
      minutesComposerCard(
        {
          id: "meeting-1",
          event_name: "Chapter",
          event_start_time: "2026-11-29T23:00:00Z",
          content: { decisions: [{}, {}], action_items: [{}] },
        },
        "UTC",
      );

    it("wait in the box as a card with their day and what they hold", async () => {
      stageCard("ch1", MINUTES());
      await draw();
      const said = screenText(tree!);
      expect(said).toContain("Chapter");
      expect(said).toContain("Sunday, November 29 · 2 decisions · 1 task");
      const box = vi.fn();
      receiveStagedCard("ch1", box)();
      expect(box).not.toHaveBeenCalled();
    });

    it("open the minutes from their card", async () => {
      stageCard("ch1", MINUTES());
      await draw();
      await press(COMPOSER_CARD_WORDS.open(COMPOSER_CARD_WORDS.thing.minutes));
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
        minutesArrivalRoute("meeting-1"),
      );
    });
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
      return (flatStyle(node.props.style) as { color?: string }).color;
    };
    const DAY = dayDividerLabel("2026-12-04T18:00:00Z");

    it("draws none on plain, and the day's line keeps the on-wash ink (#6909)", async () => {
      await draw();
      expect(behind("chat-background-midnight")).toHaveLength(0);
      expect(colourOf(DAY)).toBe(CONVERSATION_QUIET_INK);
    });

    it("sits behind the messages, which run under the floating composer (#7834)", async () => {
      state.background = { ch1: { paint: "midnight", photo_url: null } };
      await draw();
      const [drawn] = behind("chat-background-midnight");
      expect(drawn).toBeDefined();
      // The composer floats in the conversation's foot, over the messages
      // and their background: the background is never inside the foot, and
      // it is drawn before it, so it stays behind.
      const [foot] = tree!.root.findAll(
        (each) => each.props.testID === "conversation-foot",
      );
      expect(foot).toBeDefined();
      expect(
        foot!.findAll((each) => (each.type as unknown) === "TextInput"),
      ).toHaveLength(1);
      expect(
        foot!.findAll(
          (each) => each.props.testID === "chat-background-midnight",
        ),
      ).toHaveLength(0);
      let holder = drawn!.parent;
      while (holder && !holder.findAll((each) => each === foot).length) {
        holder = holder.parent;
      }
      expect(screenText({ root: holder } as never)).toContain("Count me in");
      const order = holder!.findAll(
        (each) =>
          each === foot || each.props.testID === "chat-background-midnight",
      );
      expect(order[0]?.props.testID).toBe("chat-background-midnight");
    });

    it("keeps the quiet words in the on-wash ink over it too (#6971, #6909)", async () => {
      state.background = { ch1: { paint: "holiday", photo_url: null } };
      state.held = 2;
      state.chat = { ...state.chat, hasOlder: true, olderError: true };
      await draw();
      expect(colourOf(DAY)).toBe(CONVERSATION_QUIET_INK);
      expect(colourOf(MESSAGE_WORDS.hiddenCount(2))).toBe(
        CONVERSATION_QUIET_INK,
      );
      expect(colourOf(CHANNEL_VIEW_WORDS.olderFailed)).toBe(
        CONVERSATION_QUIET_INK,
      );
    });
  });

  it("says why new messages are held while the block list can't load, with Retry (#7870)", async () => {
    state.held = 2;
    state.blockList = { ...state.blockList, status: "unavailable" };
    await draw();
    const said = screenText(tree!);
    expect(said).toContain("Couldn't load your block list");
    expect(said).toContain("2 new messages are held until it loads");
    // The count is said once, by the line, not again over the messages.
    expect(said).not.toContain(MESSAGE_WORDS.hiddenCount(2));
    const retry = tree!.root.find(
      (node) =>
        node.props.label === CONTROL_WORDS.retry &&
        typeof node.props.onPress === "function",
    );
    act(() => retry.props.onPress());
    expect(state.blockList.retry).toHaveBeenCalled();
  });

  it("waits for the network instead of offering Retry while offline (#7870)", async () => {
    state.blockList = {
      ...state.blockList,
      status: "unavailable",
      isPaused: true,
    };
    await draw();
    const said = screenText(tree!);
    expect(said).toContain(BLOCK_LIST_WAITING_FOR_NETWORK);
    expect(
      tree!.root.findAll((node) => node.props.label === CONTROL_WORDS.retry),
    ).toHaveLength(0);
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
    const corners = bubblesOf(tree!.root, "theirs").map((node) =>
      flatStyle(node.props.style),
    );
    for (const each of corners) {
      expect(each.borderBottomLeftRadius).toBeUndefined();
      expect(each.borderRadius).toBe(radius.bubble);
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
    expect(bubblesOf(tree!.root, "own")).toHaveLength(0);
    expect(bubblesOf(tree!.root, "theirs")).toHaveLength(0);
    expect(count("Jordan Ellis")).toBe(1);
    expect(count("Sam Rivera")).toBe(1);
  });

  describe("while the channel list hasn't arrived (#8037)", () => {
    const drawn = (id: string) =>
      tree!.root.findAll(
        (node) => typeof node.type === "string" && node.props.testID === id,
      );

    it("draws the channel's own read behind the loading conversation", async () => {
      state.channels = undefined;
      state.background = { ch1: { paint: "letters", photo_url: null } };
      await draw();
      expect(drawn("chat-background-letters")).toHaveLength(1);
    });

    it("loads in the density the conversation will have", async () => {
      state.channels = undefined;
      setChatDensity("compact");
      await draw();
      // Compact's loading rows have a time where Cozy's have a face.
      expect(drawn("conversation-skeleton.time").length).toBeGreaterThan(0);
    });

    it("draws nothing before the read, so a direct conversation never flashes the chapter default", async () => {
      state.channels = undefined;
      state.chapterDefault = { paint: "letters", photo_url: null };
      await draw();
      expect(
        tree!.root.findAll(
          (node) =>
            typeof node.type === "string" &&
            typeof node.props.testID === "string" &&
            node.props.testID.startsWith("chat-background"),
        ),
      ).toHaveLength(0);
    });
  });

  describe("a channel the list held lacks", () => {
    let answer: () => void;
    /** The list's read ends, as the query would say it. */
    const listRead = async (
      channels: typeof state.channels,
      failed = false,
    ) => {
      state.channels = channels;
      state.channelsFailed = failed;
      await act(async () => {
        answer();
        tree!.update(
          <FrappUi>
            <ChannelScreen channelId="ch1" />
          </FrappUi>,
        );
      });
    };
    beforeEach(async () => {
      state.refetchChannels = vi.fn(
        () => new Promise<void>((resolve) => (answer = resolve)),
      );
      state.channels = [];
      await draw();
      // The list held may only be older than the conversation.
      expect(state.refetchChannels).toHaveBeenCalledTimes(1);
      expect(screenText(tree!)).not.toContain(CHANNEL_VIEW_WORDS.gone);
    });

    it("opens once the list read again has it, one just made say (#6989)", async () => {
      await listRead([
        { id: "ch1", name: "general", type: "TEXT", can_post: true },
      ]);
      expect(screenText(tree!)).not.toContain(CHANNEL_VIEW_WORDS.gone);
      expect(count("Count me in")).toBe(1);
    });

    it("is said to be gone once a list read again lacks it too", async () => {
      await listRead([]);
      expect(screenText(tree!)).toContain(CHANNEL_VIEW_WORDS.gone);
    });

    it("isn't when that read fails: it offers Try again (#8993)", async () => {
      await listRead([], true);
      expect(screenText(tree!)).toContain(CHANNEL_LIST_WORDS.failed);
      expect(screenText(tree!)).not.toContain(CHANNEL_VIEW_WORDS.gone);
      await press(CHANNEL_VIEW_WORDS.tryAgain);
      expect(state.refetchChannels).toHaveBeenCalledTimes(2);
    });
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
    expect(screenText(tree!)).not.toContain(EMPTY_PLACES.channel.line);
  });

  it("says a channel the member can no longer read is gone, with no composer", async () => {
    state.chat = { ...state.chat, unavailable: true };
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(CHANNEL_UNAVAILABLE_TITLE);
    expect(text).toContain(CHANNEL_UNAVAILABLE_BODY);
    expect(text).not.toContain("Count me in");
    // The way back is there all the same.
    expect(
      pressables().filter((node) =>
        /^Back/.test(String(node.props.accessibilityLabel)),
      ),
    ).toHaveLength(1);
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toEqual([]);
  });

  it("opens the channel's details from its name's menu, and a direct conversation has none", async () => {
    await draw();
    await press(moreLabel("general"), { nativeEvent: { pageX: 0, pageY: 0 } });
    await press(CHANNEL_DETAILS_LABEL);
    expect(vi.mocked(expoRouter.useRouter)().push).toHaveBeenCalledWith(
      "/channel-details?channel=ch1",
    );
    act(() => tree!.unmount());
    state.channels = [{ id: "ch1", name: "Sam Rivera", type: "DM" }];
    await draw();
    await press(moreLabel("Sam Rivera"), {
      nativeEvent: { pageX: 0, pageY: 0 },
    });
    expect(
      pressables().filter(
        (node) => node.props.accessibilityLabel === CHANNEL_DETAILS_LABEL,
      ),
    ).toHaveLength(0);
  });

  it("pushes a message's thread from its summary, and keeps the channel under it", async () => {
    const asked = message("u1", "Who has the keys?", "2026-12-04T18:10:00Z", {
      thread: {
        reply_count: 3,
        last_reply_at: "2026-12-04T19:00:00Z",
        recent_sender_ids: ["u2"],
      },
    } as Partial<ChatMessage>);
    (state.chat.messages as ChatMessage[]).push(asked);
    await draw();
    const summary = tree!.root.find(
      (node) => node.props.testID === "thread-summary.frame",
    );
    expect(screenText(tree!)).toContain(MESSAGE_WORDS.replies(3));
    await act(async () => summary.props.onPress());
    expect(vi.mocked(expoRouter.useRouter)().push).toHaveBeenCalledWith(
      `/thread?channel=ch1&thread=${asked.id}`,
    );
  });

  it("offers no thread in a direct conversation, as web", async () => {
    state.channels = [{ id: "ch1", name: "Sam Rivera", type: "DM" }];
    (state.chat.messages as ChatMessage[]).push(
      message("u1", "Who has the keys?", "2026-12-04T18:10:00Z", {
        thread: { reply_count: 3, last_reply_at: null, recent_sender_ids: [] },
      } as Partial<ChatMessage>),
    );
    await draw();
    expect(
      tree!.root.findAll(
        (node) => node.props.testID === "thread-summary.frame",
      ),
    ).toHaveLength(0);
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
    beforeEach(() => {
      state.levels = [{ channel_id: "ch1", level: "all" }];
    });
    afterEach(() => {
      state.levels = [];
    });
    it("says under your last message whether it was read", async () => {
      state.channels = [oneToOne];
      const [, , mine] = state.chat.messages as ChatMessage[];
      state.receipt = { messageId: mine!.id, status: "read" };
      await draw();
      const marks = tree!.root.findAllByProps({ testID: "read-mark.line" });
      expect(marks).toHaveLength(1);
      expect(screenText(tree!)).toContain(CONVERSATION_READ_STATUS_LABEL.read);
      state.receipt = null;
    });
    const menuRows = () =>
      tree!.root
        .findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            node.props.accessibilityRole === "menuitem",
        )
        .map((node) => node.props.accessibilityLabel as string);

    it("says nothing about signing in, as a channel does over its box", async () => {
      const cards = () =>
        tree!.root.findAll((node) => (node.type as unknown) === "SignedInCard");
      await draw();
      expect(cards()).toHaveLength(1);
      act(() => tree?.unmount());
      state.channels = [oneToOne];
      await draw();
      expect(cards()).toHaveLength(0);
    });

    it("goes by the name Messages shows, with the way back to Chat", async () => {
      state.channels = [oneToOne];
      await draw();
      const text = screenText(tree!);
      expect(text).toContain("Jordan Ellis");
      expect(
        pressables().some(
          (node) =>
            node.props.accessibilityLabel === backLabel(SHELL_WORDS.chat),
        ),
      ).toBe(true);
      const field = tree!.root.find(
        (node) => (node.type as unknown) === "TextInput",
      );
      expect(field.props.accessibilityLabel).toBe(
        COMPOSER_WORDS.personPlaceholder("Jordan Ellis"),
      );
    });

    it("says beside Back how much is new in the other chats", async () => {
      state.channels = [oneToOne];
      state.counts = { pings: 1, conversations: 2 };
      await draw();
      state.counts = { pings: 0, conversations: 0 };
      const back = pressables().find((node) =>
        node.props.accessibilityLabel?.startsWith(backLabel(SHELL_WORDS.chat)),
      )!;
      expect(back.props.accessibilityLabel).toBe(
        `${backLabel(SHELL_WORDS.chat)}, ${TAB_COUNT_WORDS.new(3)}`,
      );
      expect(drawnText(back)).toBe("3");
      // The one that is open is not one of them.
      expect(state.countsBut).toBe("ch1");
    });

    it("offers a one-to-one's rows in the shared order, Hide last (#7899)", async () => {
      state.channels = [oneToOne];
      await draw();
      await openMore("Jordan Ellis");
      expect(menuRows()).toEqual([
        SIDE_PANE_WORDS.search,
        NOTIFY_ROW,
        CONVERSATION_MENU_WORDS.pinnedMessages,
        CONVERSATION_MENU_WORDS.pinToTop,
        COPY_CHANNEL_LINK_LABEL,
        HIDE_CONVERSATION_LABEL,
      ]);
    });

    it("offers a group's Leave last, and Unpin once it is pinned", async () => {
      state.channels = [group];
      state.pinnedIds = new Set(["ch1"]);
      await draw();
      await openMore("Jordan Ellis, Ava Stone");
      expect(menuRows()).toEqual([
        SIDE_PANE_WORDS.search,
        CONVERSATION_MENU_WORDS.name,
        CONVERSATION_MENU_WORDS.people,
        NOTIFY_ROW,
        CONVERSATION_MENU_WORDS.pinnedMessages,
        CONVERSATION_MENU_WORDS.unpinFromTop,
        COPY_CHANNEL_LINK_LABEL,
        CONVERSATION_MENU_WORDS.leave,
      ]);
      await press(CONVERSATION_MENU_WORDS.unpinFromTop);
      expect(state.pinToTop).toHaveBeenCalledWith({
        channelId: "ch1",
        pinned: false,
      });
    });

    it("opens a group's people from People (#7899)", async () => {
      state.channels = [group];
      await draw();
      await openMore("Jordan Ellis, Ava Stone");
      await press(CONVERSATION_MENU_WORDS.people);
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
        membersPath("ch1"),
      );
    });

    it("mutes for a while from the levels' sheet, or ends a mute (#7899)", async () => {
      state.channels = [oneToOne];
      state.levels = [{ channel_id: "ch1", level: "all", muted_until: null }];
      await draw();
      await openMore("Jordan Ellis");
      await press(NOTIFY_ROW);
      expect(screenText(tree!)).toContain(MUTE_FOR_A_WHILE_LABEL);
    });

    it("says a mute for a while on its row, and offers to end it", async () => {
      state.channels = [oneToOne];
      const until = new Date(Date.now() + 60 * 60_000).toISOString();
      state.levels = [{ channel_id: "ch1", level: "all", muted_until: until }];
      await draw();
      await openMore("Jordan Ellis");
      const row = menuRows().find((label) =>
        label.startsWith(`${CHANNEL_NOTIFICATIONS_LABEL}. `),
      );
      expect(row).toBeDefined();
      expect(row).not.toBe(NOTIFY_ROW);
      await press(row!);
      expect(screenText(tree!)).toContain(END_MUTE_LABEL);
    });

    it("names a group from its first row, and says a refusal as a sentence (#7220)", async () => {
      state.channels = [{ ...group, name: "group-dm-1" }];
      await draw();
      await openMore("Jordan Ellis, Ava Stone");
      await press(CONVERSATION_MENU_WORDS.name);
      const field = () =>
        tree!.root.find(
          (node) =>
            (node.type as unknown) === "TextInput" &&
            node.props.placeholder === CONVERSATION_MENU_WORDS.namePlaceholder,
        );
      // A group named for its people opens empty, with no name to remove.
      expect(field().props.value).toBe("");
      expect(
        pressables().some(
          (node) =>
            node.props.accessibilityLabel ===
            CONVERSATION_MENU_WORDS.nameRemove,
        ),
      ).toBe(false);
      await act(async () => field().props.onChangeText(" Formal crew "));
      await press(CONVERSATION_MENU_WORDS.nameSave);
      expect(state.rename).toHaveBeenCalledWith(
        { id: "ch1", name: "Formal crew" },
        expect.anything(),
      );
      const sent = state.rename.mock.calls[0]![1] as {
        onError: (error: unknown) => void;
      };
      await act(async () => sent.onError({ statusCode: 400 }));
      expect(screenText(tree!)).toContain(CONVERSATION_MENU_WORDS.nameArchived);
    });

    it("takes a group's own name off", async () => {
      state.channels = [{ ...group, name: "Formal crew" }];
      await draw();
      await openMore("Formal crew");
      await press(CONVERSATION_MENU_WORDS.name);
      await press(CONVERSATION_MENU_WORDS.nameRemove);
      expect(state.rename).toHaveBeenCalledWith(
        { id: "ch1", name: null },
        expect.anything(),
      );
    });

    it("asks before hiding, then goes back to Messages", async () => {
      state.channels = [oneToOne];
      state.leave.mockImplementation(async (_id, on) => on?.onSuccess?.());
      await draw();
      await openMore("Jordan Ellis");
      await press(HIDE_CONVERSATION_LABEL);
      expect(state.leave).not.toHaveBeenCalled();
      expect(screenText(tree!)).toContain(
        hideConversationConfirmTitle("Jordan Ellis"),
      );
      await press(HIDE_CONVERSATION_CONFIRM_ACTION);
      expect(state.leave).toHaveBeenCalledWith("ch1", expect.anything());
      expect(useRouter().dismissTo).toHaveBeenCalledWith("/messages");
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
      state.leave.mockRejectedValue(down);
      state.channels = [oneToOne];
      await draw();
      await openMore("Jordan Ellis");
      await press(HIDE_CONVERSATION_LABEL);
      await press(HIDE_CONVERSATION_CONFIRM_ACTION);
      expect(state.toasts).toEqual([`${HIDE_CONVERSATION_FAILED_TITLE}.`]);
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

    it("says a group couldn't be left after its screen has gone", async () => {
      let refuse!: (error: unknown) => void;
      state.leave.mockReturnValue(
        new Promise((_resolve, reject) => (refuse = reject)),
      );
      state.channels = [group];
      await draw();
      await openMore("Jordan Ellis, Ava Stone");
      await press(CONVERSATION_MENU_WORDS.leave);
      await press(CONVERSATION_MENU_WORDS.leave);
      act(() => tree?.unmount());
      await act(async () => refuse({ statusCode: 500 }));
      expect(state.toasts).toEqual([CONVERSATION_MENU_WORDS.leaveFailed]);
    });

    it("names the conversation's messages by its title, not its stored name", async () => {
      state.channels = [oneToOne];
      await draw();
      const timeline = tree!.root.find(
        (node) => node.props.kit !== undefined && "heldCount" in node.props,
      );
      expect(timeline.props.name).toBe("Jordan Ellis");
    });

    it("names what is really under it, after a link replaced the conversation", async () => {
      state.channels = [oneToOne];
      const stack = (page: string | null) => ({
        getState: () => ({
          type: "stack",
          routes: [
            {
              key: "tabs",
              name: "(tabs)",
              state: { index: 0, routes: [{ name: "chat" }] },
            },
            ...(page
              ? [{ key: "page", name: page, params: { request: REQUESTS_ALL } }]
              : []),
            { key: "here", name: "channel" },
          ],
        }),
        // The screen in front, which the header's status marks ask.
        isFocused: () => true,
        addListener: () => () => {},
      });
      for (const [page, to] of [
        [null, SHELL_WORDS.chat],
        ["messages", MESSAGES_PAGE_WORDS.title],
        ["message-request", BETWEEN_WORDS.requests],
      ] as const) {
        await act(async () => {
          tree = create(
            <NavigationContext.Provider value={stack(page) as never}>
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

  it("hands the list the same viewability pairs when a message lands (#7169)", async () => {
    // FlatList compares the array itself and throws when it changes after
    // mount, which took the whole conversation down to the error fallback.
    await draw();
    const pairs = () =>
      tree!.root.find(
        (node) =>
          node.props.inverted === true &&
          Array.isArray(node.props.viewabilityConfigCallbackPairs),
      ).props.viewabilityConfigCallbackPairs as unknown[];
    const first = pairs();
    state.chat = {
      ...state.chat,
      messages: [
        ...(state.chat.messages as ChatMessage[]),
        {
          ...message("u1", "One more seat", "2026-12-04T18:05:00Z"),
          id: "m-new",
        } as ChatMessage,
      ],
    };
    await act(async () => state.rerender());
    expect(screenText(tree!)).toContain("One more seat");
    expect(pairs()).toBe(first);
  });

  describe("the floating day (#7870)", () => {
    type DayPair = {
      onViewableItemsChanged: (info: {
        viewableItems: { index: number; key: string; item: unknown }[];
      }) => void;
    };
    const shown = (messages: ChatMessage[]) =>
      messages.map((entry, index) => ({
        index,
        key: entry.client_message_id,
        item: { row: { message: entry, visibility: "visible" } },
      }));
    const report = (top: ChatMessage[], whole: ChatMessage[]) => {
      const pairs = tree!.root.find(
        (node) =>
          node.props.inverted === true &&
          Array.isArray(node.props.viewabilityConfigCallbackPairs),
      ).props.viewabilityConfigCallbackPairs as DayPair[];
      act(() => {
        pairs[1]!.onViewableItemsChanged({ viewableItems: shown(top) });
        pairs[2]!.onViewableItemsChanged({ viewableItems: shown(whole) });
      });
    };
    const list = () =>
      tree!.root.find((node) => node.props.inverted === true).props;
    /** The member's drag, then the list's own moves after it. */
    const drag = () =>
      act(() => {
        list().onScrollBeginDrag();
        list().onScroll(scrolledTo(0));
        list().onScrollEndDrag();
      });
    const floating = () =>
      tree!.root.findAll((node) => node.props.testID === "day-line.float");
    const DAY = dayDividerLabel("2026-12-04T18:00:00Z");
    afterEach(() => {
      state.important.total = 0;
      vi.useRealTimers();
    });

    it("floats the top row's day once its own day line has scrolled away, while the list moves", async () => {
      await draw();
      vi.useFakeTimers();
      const [first] = state.chat.messages as ChatMessage[];
      report([first!], []);
      // At rest it would lie over the message under it (#9021), and a list
      // making room for a new message is no scroll of the member's.
      act(() => list().onScroll(scrolledTo(0)));
      expect(floating()).toHaveLength(0);
      drag();
      expect(floating()).toHaveLength(1);
      expect(screenText({ root: floating()[0]! } as never)).toBe(DAY);
      act(() => {
        vi.advanceTimersByTime(LIST_RESTS_AFTER_MS);
      });
      expect(floating()).toHaveLength(0);
    });

    it("floats nothing while the day's own line is on screen", async () => {
      await draw();
      const [first] = state.chat.messages as ChatMessage[];
      report([first!], [first!]);
      drag();
      expect(floating()).toHaveLength(0);
    });

    it("gives way to the Important line", async () => {
      state.important.total = 1;
      state.important.next = {
        id: "m1",
        created_at: "2026-12-04T18:00:00Z",
        flagged_at: "2026-12-04T18:05:00Z",
        sender_id: "u2",
        author_name: null,
        excerpt: "Dues are due Friday",
      };
      await draw();
      const [first] = state.chat.messages as ChatMessage[];
      report([first!], []);
      drag();
      expect(floating()).toHaveLength(0);
    });
  });

  /**
   * The swipe left on the Chat list brings a conversation back where the
   * member left it (#7155), as today's thread does (`useThreadPlace`).
   */
  describe("the place the swipe brings back (#7155)", () => {
    beforeEach(() => resetThreadPlacesForTests());
    type Pair = {
      onViewableItemsChanged: (info: {
        viewableItems: {
          index: number | null;
          key: string;
          item?: { row: { message: { id: string } } };
        }[];
      }) => void;
    };
    const timelineList = () =>
      tree!.root.find(
        (node) =>
          node.props.inverted === true &&
          Array.isArray(node.props.viewabilityConfigCallbackPairs),
      );
    const report = (shown: { index: number; id: string }[]) => {
      const pairs = timelineList().props
        .viewabilityConfigCallbackPairs as Pair[];
      act(() =>
        pairs[0]!.onViewableItemsChanged({
          viewableItems: shown.map(({ index, id }) => ({
            index,
            key: id,
            item: { row: { message: { id } } },
          })),
        }),
      );
    };

    it("opens at the message the member left at the top of the screen, without a scroll to watch", async () => {
      rememberThreadPlace("ch1", "m1");
      await draw({ resume: true });
      expect(state.scrolledTo).toEqual(["m1"]);
      // `viewPosition: 1` is the top of the screen on the inverted list.
      // At the top of what shows: under the name, not behind it
      // (#7834).
      expect(state.placements).toEqual([
        { viewPosition: 1, animated: false, viewOffset: expect.any(Number) },
      ]);
      const [placed] = state.placements as { viewOffset: number }[];
      expect(placed!.viewOffset).toBeLessThan(0);
    });

    it("opens at the place rather than on the New line", async () => {
      // Unread from "I can take four" (m2) on; the place is older (m1).
      state.mark = { lastReadAt: "2026-12-04T18:00:30Z", count: 2 };
      state.chat = { ...state.chat, viewerId: "u9" };
      rememberThreadPlace("ch1", "m1");
      await draw({ resume: true });
      expect(state.scrolledTo).toEqual(["m1"]);
      // The line still draws.
      expect(screenText(tree!)).toContain(MESSAGE_WORDS.newDivider);
    });

    it("never scrolls to the place once the member has dragged", async () => {
      // The place's row isn't loaded yet when the conversation opens.
      rememberThreadPlace("ch1", "m-old");
      await draw({ resume: true });
      act(() => timelineList().props.onScrollBeginDrag());
      const older = {
        ...message("u1", "From last week", "2026-11-28T18:00:00Z"),
        id: "m-old",
      } as ChatMessage;
      state.chat = {
        ...state.chat,
        messages: [older, ...(state.chat.messages as ChatMessage[])],
      };
      await act(async () => state.rerender());
      expect(state.scrolledTo).not.toContain("m-old");
    });

    it("marks the drag that can pull the keyboard down, from its start to its end (#8028, #8533)", async () => {
      await draw();
      keyboardDrag.onScrollBeginDrag.mockClear();
      keyboardDrag.onScrollEndDrag.mockClear();
      act(() => timelineList().props.onScrollBeginDrag());
      expect(keyboardDrag.onScrollBeginDrag).toHaveBeenCalledOnce();
      expect(keyboardDrag.onScrollEndDrag).not.toHaveBeenCalled();
      act(() => timelineList().props.onScrollEndDrag());
      expect(keyboardDrag.onScrollEndDrag).toHaveBeenCalledOnce();
    });

    it("opens as any open does from a tap on the list", async () => {
      rememberThreadPlace("ch1", "m1");
      await draw();
      expect(state.scrolledTo).not.toContain("m1");
    });

    it("keeps the message at the top of the screen when the member leaves", async () => {
      await draw();
      // Newest first on the inverted list: index 2 is the top of the screen.
      report([
        { index: 1, id: "m2" },
        { index: 2, id: "m1" },
      ]);
      act(() => blur());
      expect(threadPlaceFor("ch1")).toBe("m1");
    });

    it("keeps no place when the newest message was on screen", async () => {
      rememberThreadPlace("ch1", "m1");
      await draw();
      report([
        { index: 0, id: "m3" },
        { index: 1, id: "m2" },
      ]);
      act(() => blur());
      expect(threadPlaceFor("ch1")).toBeNull();
    });
  });

  describe("Search, Pinned and going to a message (#6993)", () => {
    const litRows = () =>
      tree!.root
        .findAll(
          (node) =>
            // The row itself, not the sent message it draws inside it.
            [
              (node.type as { name?: string }).name,
              (node.type as { type?: { name?: string } }).type?.name,
            ].includes("MessageRow") &&
            node.props.lit === true &&
            (node.props.message as ChatMessage | undefined)?.id !== undefined,
        )
        .map((node) => (node.props.message as ChatMessage).id);
    const openChannelMore = async () => {
      const node = pressables().find(
        (each) => each.props.accessibilityLabel === moreLabel("general"),
      );
      if (!node) throw new Error("No More for the channel");
      await act(async () =>
        node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
      );
    };

    it("goes to the message a reply's quote names, on a tap (#8205)", async () => {
      const messages = state.chat.messages as ChatMessage[];
      const answered = messages[0]!;
      messages.push(
        message("u1", "Me too", "2026-12-04T18:06:00Z", {
          reply_to_id: answered.id,
        } as Partial<ChatMessage>),
      );
      await draw();
      const [quote] = tree!.root.findAll(
        (node) =>
          node.props.testID === "reply-quote.quote" &&
          typeof node.props.onPress === "function",
      );
      expect(quote).toBeDefined();
      expect(quote!.props.disabled).toBe(false);
      state.scrolledTo.length = 0;
      await act(async () => quote!.props.onPress());
      expect(state.scrolledTo).toContain(answered.id);
    });

    it("pushes a search inside the channel from the first row of its More (Paul's pick, 2026-12-14)", async () => {
      await draw();
      await openChannelMore();
      expect(channelMenuRows()[0]).toBe(SIDE_PANE_WORDS.search);
      await press(SIDE_PANE_WORDS.search);
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
        channelSearchPath("ch1"),
      );
    });

    const channelMenuRows = () =>
      tree!.root
        .findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            node.props.accessibilityRole === "menuitem",
        )
        .map((node) => node.props.accessibilityLabel as string);

    it("starts a thread with the channel attached from its More, after Search (#7997)", async () => {
      askAccess.current = "yes";
      try {
        await draw();
        await openChannelMore();
        expect(channelMenuRows().slice(0, 2)).toEqual([
          SIDE_PANE_WORDS.search,
          ASK_ROW_COPY.ask_here,
        ]);
        await press(ASK_ROW_COPY.ask_here);
        expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
          askThreadPath("t-new"),
        );
        expect(startThread).toHaveBeenCalledWith({
          from: { kind: "channel", id: "ch1" },
        });
      } finally {
        askAccess.current = "no";
      }
    });

    it("holds a channel's own menu in its More, the row menu's order (#7899)", async () => {
      await draw();
      await openChannelMore();
      expect(channelMenuRows()).toEqual([
        SIDE_PANE_WORDS.search,
        CHANNEL_DETAILS_LABEL,
        CHANNEL_NOTIFICATIONS_LABEL,
        CONVERSATION_MENU_WORDS.pinnedMessages,
        CONVERSATION_MENU_WORDS.pinToTop,
        COPY_CHANNEL_LINK_LABEL,
      ]);
    });

    it("opens the album the channel keeps from its More (#6438)", async () => {
      state.channels = [
        {
          id: "ch1",
          name: "general",
          type: "TEXT",
          can_post: true,
          photo_album_id: "album-1",
        },
      ];
      await draw();
      await openChannelMore();
      await press(CHANNEL_ALBUM_WORDS.open);
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
        albumPath("album-1"),
      );
    });

    it("gives an officer Edit channel in place of details, and Delete last (#7899)", async () => {
      state.permissions = ["channels:manage", "channels:create"];
      await draw();
      await openChannelMore();
      const rows = channelMenuRows();
      expect(rows[0]).toBe(SIDE_PANE_WORDS.search);
      expect(rows[1]).toBe(EDIT_CHANNEL_LABEL);
      expect(rows).not.toContain(CHANNEL_DETAILS_LABEL);
      // New channel is the list's, not a conversation's.
      expect(rows.some((label) => label.startsWith("New channel"))).toBe(false);
      expect(rows.at(-1)).toBe(DELETE_CHANNEL_LABEL);
    });

    it("takes an officer back to the Chat tab once they delete the channel from its More", async () => {
      state.permissions = ["channels:manage", "channels:create"];
      state.deleteChannel.mockResolvedValue(undefined);
      const { dismissTo } = expoRouter.useRouter() as unknown as {
        dismissTo: ReturnType<typeof vi.fn>;
      };
      dismissTo.mockClear();
      await draw();
      await openChannelMore();
      await press(DELETE_CHANNEL_LABEL);
      const field = tree!.root.find(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.autoCapitalize === "none" &&
          node.props.returnKeyType === "done",
      );
      await act(async () => field.props.onChangeText("general"));
      const confirm = pressables().filter(
        (each) => each.props.accessibilityLabel === DELETE_CHANNEL_LABEL,
      );
      await act(async () => confirm.at(-1)!.props.onPress());
      expect(state.deleteChannel).toHaveBeenCalledWith("ch1");
      expect(dismissTo).toHaveBeenCalledWith(TABS.chat.path);
    });

    it("pushes the channel's pinned messages from its More", async () => {
      await draw();
      await openChannelMore();
      await press(CONVERSATION_MENU_WORDS.pinnedMessages);
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
        channelPinnedPath("ch1"),
      );
    });

    it("pushes a new poll's form from the composer's plus (4g2)", async () => {
      state.permissions = ["polls:create"];
      await draw();
      const plus = pressables().find(
        (each) => each.props.accessibilityLabel === COMPOSER_WORDS.add,
      );
      expect(plus).toBeDefined();
      await act(async () =>
        plus!.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
      );
      await press("Poll");
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
        createPath("ch1", "poll"),
      );
    });

    it("shows the channel's next meeting as a line under its name, which opens it (#7689)", async () => {
      meetingState.meeting = {
        id: "e1",
        name: "Recording committee",
        start_time: "2026-12-06T23:30:00.000Z",
        end_time: "2026-12-07T00:30:00.000Z",
        agenda: [],
      };
      await draw();
      await press(CHANNEL_MEETING_WORDS.opens("Recording committee"));
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(eventPath("e1"));
      meetingState.meeting = null;
    });

    it("adds a held message to the next meeting's agenda from its sheet (#7689)", async () => {
      meetingState.meeting = {
        id: "e1",
        name: "Recording committee",
        start_time: "2099-12-06T23:30:00.000Z",
        end_time: "2099-12-07T00:30:00.000Z",
        agenda: [],
      };
      meetingState.add.mockClear();
      await draw();
      const row = pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes(
            "Who's driving Friday?",
          ),
      );
      await act(async () => row!.props.onLongPress());
      await press(MESSAGE_MENU_WORDS.addToAgenda);
      expect(meetingState.add).toHaveBeenCalledWith(
        expect.objectContaining({ id: expect.any(String) }),
        "Who's driving Friday?",
      );
      meetingState.meeting = null;
    });

    it("marks the channel's name as a door to its menu", async () => {
      await draw();
      const cues = drawnSymbols(tree!.root).map((symbol) => symbol.name);
      expect(cues.filter((name) => name === "expand")).toHaveLength(1);
      expect(cues.filter((name) => name === "open")).toHaveLength(0);
    });

    it("goes to a loaded message the route names, lights it, and takes the name off", async () => {
      const settled = vi.fn();
      await draw({ messageId: "m2", onMessageSettled: settled });
      expect(litRows()).toEqual(["m2"]);
      // Scrolled to once, not again on the redraws that follow.
      expect(state.scrolledTo).toEqual(["m2"]);
      expect(settled).toHaveBeenCalledTimes(1);
      // It was loaded: nothing read for it.
      expect(state.chat.loadNewer).not.toHaveBeenCalled();
      expect(state.chat.loadOlder).not.toHaveBeenCalled();
    });

    it("ends a tapped notification's timing at its message, or as the screen closes without it (#8982)", async () => {
      recordRows();
      const spans = vi.mocked(Sentry.startInactiveSpan);
      spans.mockClear();
      const outcomes = () =>
        spans.mock.calls.map(
          ([span]) => span.attributes?.["notification_open.outcome"],
        );
      const tapped = (messageId: string) =>
        startTapTiming(
          messageId,
          () => ({
            id: messageId,
            category: "chat",
            was: "open",
            promises: null,
          }),
          { messageId, inThread: false },
        );
      tapped("m2");
      await draw({ messageId: "m2", onMessageSettled: vi.fn() });
      expect(outcomes()).toEqual(["shown"]);
      act(() => tree!.unmount());

      // A channel the member can't open never draws a conversation to end it.
      tapped("m3");
      await draw({ channelId: "not-theirs", messageId: "m3" });
      act(() => tree!.unmount());
      expect(outcomes()).toEqual(["shown", "left"]);

      tapped("elsewhere");
      (state.chat as { loadNewer: () => Promise<number> }).loadNewer = vi.fn(
        () => new Promise<number>(() => undefined),
      );
      await draw({ messageId: "elsewhere", onMessageSettled: vi.fn() });
      act(() => tree!.unmount());
      expect(outcomes()).toEqual(["shown", "left", "left"]);

      // They send before it is there: it comes all the same, under theirs.
      state.chat = { ...state.chat, viewerId: "u9", draft: "On my way" };
      tapped("elsewhere");
      await draw({ messageId: "elsewhere", onMessageSettled: vi.fn() });
      await press(COMPOSER_WORDS.send);
      expect(outcomes()).toHaveLength(3);
      state.chat = {
        ...state.chat,
        messages: [
          ...(state.chat.messages as ChatMessage[]),
          message("u1", "Bring ice", "2026-12-04T18:20:00Z", {
            id: "elsewhere",
          }),
        ],
      };
      await act(async () => state.rerender());
      expect(outcomes()).toEqual(["shown", "left", "left", "shown"]);
      setRecorder(null);
    });

    it("says it is looking while it reads for a message that isn't loaded", async () => {
      (state.chat as { loadNewer: () => Promise<number> }).loadNewer = vi.fn(
        () => new Promise<number>(() => undefined),
      );
      await draw({ messageId: "elsewhere", onMessageSettled: vi.fn() });
      expect(screenText(tree!)).toContain(JUMP_SEEKING_COPY);
    });

    it("reads forward first, then pages back within the bound, then says it is further back", async () => {
      state.chat.hasOlder = true;
      const settled = vi.fn();
      await draw({ messageId: "elsewhere", onMessageSettled: settled });
      for (let i = 0; i <= JUMP_MAX_OLDER_PAGES; i += 1) {
        await act(async () => undefined);
      }
      expect(state.chat.loadNewer).toHaveBeenCalledTimes(1);
      expect(state.chat.loadOlder).toHaveBeenCalledTimes(JUMP_MAX_OLDER_PAGES);
      expect(screenText(tree!)).toContain(UNREACHABLE_COPY.far);
      expect(settled).toHaveBeenCalled();
    });

    it("says a message is gone when the history runs out without it, and Dismiss clears it", async () => {
      await draw({ messageId: "elsewhere", onMessageSettled: vi.fn() });
      await act(async () => undefined);
      expect(screenText(tree!)).toContain(UNREACHABLE_COPY.missing);
      await press(CONTROL_WORDS.dismiss);
      expect(screenText(tree!)).not.toContain(UNREACHABLE_COPY.missing);
    });

    it("keeps the New line from scrolling over a jump", async () => {
      // Unread from Sam's message on: the New line would be landed on.
      state.mark = { lastReadAt: "2026-12-04T18:02:00Z", count: 1 };
      state.chat = { ...state.chat, viewerId: "u9" };
      await draw({ messageId: "m1", onMessageSettled: vi.fn() });
      expect(screenText(tree!)).toContain(MESSAGE_WORDS.newDivider);
      expect(state.scrolledTo).toEqual(["m1"]);
    });

    it("says a failed forward read failed, and leaves the channel's own load alone", async () => {
      (state.chat as { loadNewer: () => Promise<null> }).loadNewer = vi.fn(
        async () => null,
      );
      await draw({ messageId: "elsewhere", onMessageSettled: vi.fn() });
      await act(async () => undefined);
      expect(screenText(tree!)).toContain(UNREACHABLE_COPY.error);
      expect(screenText(tree!)).not.toContain(UNREACHABLE_COPY.unloaded);
    });

    it("takes an ask only while it is the screen in front", async () => {
      await draw();
      act(() => blur());
      await act(async () => requestJump("ch1", "m2"));
      expect(litRows()).toEqual([]);
      await act(async () => refocus());
      expect(litRows()).toEqual(["m2"]);
    });

    it("takes an ask once: drawn again, it doesn't go there again", async () => {
      requestJump("ch1", "m3");
      await draw();
      expect(litRows()).toEqual(["m3"]);
      act(() => tree?.unmount());
      await draw();
      expect(litRows()).toEqual([]);
    });

    it("goes to a message a screen over it asked for, and only this channel's", async () => {
      await draw();
      await act(async () => requestJump("other", "m1"));
      expect(litRows()).toEqual([]);
      await act(async () => requestJump("ch1", "m1"));
      expect(litRows()).toEqual(["m1"]);
    });

    it("takes an ask left before it was drawn", async () => {
      requestJump("ch1", "m3");
      await draw();
      expect(litRows()).toEqual(["m3"]);
    });

    const follow = () => tree!.root.findByType(Timeline).props.follow;

    it("goes to the newest once back from a form that put a card here", async () => {
      await draw();
      act(() => blur());
      await act(async () => requestNewest("other"));
      await act(async () => refocus());
      expect(follow()).toBe(0);
      act(() => blur());
      await act(async () => requestNewest("ch1"));
      expect(follow()).toBe(0);
      await act(async () => refocus());
      expect(follow()).toBe(1);
    });

    it("opened afresh, starts where it opens, whatever was put here before", async () => {
      requestNewest("ch1");
      await draw();
      expect(follow()).toBe(0);
    });
  });
  describe("the album offer after a burst (#6892)", () => {
    // Sent after the app opened: an older burst is never offered.
    const soon = (minutes: number) =>
      new Date(Date.now() + minutes * 60_000).toISOString();
    // Ids no other test uses: a dismissed burst stays dismissed while the
    // app is open, so each test sends its own.
    let burstSeq = 0;
    /** One of the viewer's (u2) messages carrying `count` photos. */
    const photos = (count: number, words: string, minutes: number) => {
      burstSeq += 1;
      return message("u2", words, soon(minutes), {
        id: `burst-${burstSeq}`,
        client_message_id: `burst-c${burstSeq}`,
        attachment_count: count,
        attachment_photos: Array.from({ length: count }, () => ({
          width: 800,
          height: 600,
          thumbhash: null,
        })),
      });
    };
    const OPEN = {
      channel_id: "ch1",
      open: true,
      can_keep: true,
      following: false,
      album: null,
    };
    let first: ChatMessage;
    let last: ChatMessage;
    beforeEach(() => {
      albumState.album = OPEN;
      albumState.keep.mockReset();
      albumState.dialog = null;
      albumState.toastAction = null;
      first = photos(2, "first of the burst", 1);
      last = photos(2, "last of the burst", 2);
      state.chat = {
        ...state.chat,
        messages: [
          message("u1", "Who's driving Friday?", "2026-12-04T18:00:00Z"),
          first,
          last,
          // Someone answers after it: the newest row isn't the burst's.
          message("u1", "Great shots", soon(3)),
        ],
      };
    });
    afterEach(() => {
      albumState.album = null;
    });
    const offerLines = () =>
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "message-line.row",
      );
    /** The words of the row each drawn offer sits in. */
    const rowsWithOffer = () =>
      offerLines().map((line) => {
        let node = line.parent;
        while (node && !node.props.onLongPress) node = node.parent;
        return node ? drawnText(node) : "";
      });

    it("draws the offer under the burst's last row with photos, and no other", async () => {
      await draw();
      expect(rowsWithOffer()).toEqual([
        expect.stringContaining("last of the burst"),
      ]);
      // Keep is only for someone with channels:manage.
      expect(screenText(tree!)).not.toContain(ALBUM_OFFER_WORDS.keep);
    });

    it("offers nothing in a channel that keeps an album, a direct conversation or the audit log", async () => {
      albumState.album = { ...OPEN, following: true };
      await draw();
      expect(offerLines()).toHaveLength(0);
      act(() => tree?.unmount());
      albumState.album = OPEN;
      state.channels = [
        {
          id: "ch1",
          name: "",
          type: "DM",
          member_ids: ["u1", "u2"],
          can_post: true,
        },
      ];
      await draw();
      expect(offerLines()).toHaveLength(0);
      act(() => tree?.unmount());
      state.channels = [
        {
          id: "ch1",
          name: "audit-log",
          type: "TEXT",
          can_post: false,
          is_audit_log: true,
        },
      ];
      await draw();
      expect(offerLines()).toHaveLength(0);
    });

    it("offers it in a locked channel too, and hands the dialog the channel's name", async () => {
      albumState.album = { ...OPEN, open: false };
      await draw();
      expect(offerLines()).toHaveLength(1);
      await press(ALBUM_OFFER_WORDS.make);
      expect(albumState.dialog?.burst?.messageIds).toEqual([first.id, last.id]);
      expect(albumState.dialog?.channelName).toBe("general");
    });

    it("dismissing takes it down for good", async () => {
      await draw();
      await press(ALBUM_OFFER_WORDS.dismiss);
      expect(offerLines()).toHaveLength(0);
      act(() => tree?.unmount());
      await draw();
      expect(offerLines()).toHaveLength(0);
    });

    it("making the album opens the dialog, and once made retires it and offers the album", async () => {
      await draw();
      expect(albumState.dialog?.burst).toBeNull();
      await press(ALBUM_OFFER_WORDS.make);
      expect(albumState.dialog?.burst).toMatchObject({
        key: first.id,
        messageIds: [first.id, last.id],
      });
      expect(albumState.dialog?.channelId).toBe("ch1");
      await act(async () =>
        albumState.dialog?.onMade({ id: "album-1", title: "Spring formal" }),
      );
      expect(albumState.dialog?.burst).toBeNull();
      expect(offerLines()).toHaveLength(0);
      expect(state.toasts.at(-1)).toBe(albumMadeLine("Spring formal"));
      expect(albumState.toastAction?.label).toBe(ALBUM_OFFER_WORDS.openAlbum);
      const push = vi.mocked(expoRouter.useRouter)().push;
      act(() => albumState.toastAction?.onAction());
      expect(push).toHaveBeenCalledWith(albumPath("album-1"));
    });

    it("keeping the channel's album turns it on, then retires the offer; a refusal leaves it", async () => {
      state.permissions = ["channels:manage"];
      await draw();
      await press(ALBUM_OFFER_WORDS.keep);
      expect(albumState.keep).toHaveBeenCalledOnce();
      const [input, handlers] = albumState.keep.mock.calls[0]!;
      expect(input).toEqual({ channelId: "ch1", following: true });
      // A refusal is said, and the offer stays.
      await act(async () => handlers.onError(new Error("nope")));
      expect(state.toasts.at(-1)).toContain(ALBUM_OFFER_WORDS.keepFailed);
      expect(offerLines()).toHaveLength(1);
      await act(async () =>
        handlers.onSuccess({
          following: true,
          open: true,
          album: { title: "general" },
        }),
      );
      expect(offerLines()).toHaveLength(0);
      expect(state.toasts.at(-1)).toBe(
        channelAlbumLine({
          following: true,
          open: true,
          albumTitle: "general",
        }),
      );
    });
  });

  // The rules, and all that could cry wolf: `conversation-checks.spec.tsx`.
  describe("what it checks about itself", () => {
    const newest = vi.fn();
    let recorded: ReturnType<typeof recordRows>;
    beforeEach(() => {
      vi.useFakeTimers({ now: Date.parse("2026-12-05T12:00:00Z") });
      recorded = recordRows();
      state.chat = {
        ...state.chat,
        draft: "On my way",
        sendGif: vi.fn(async () => ({ ok: true })),
        sendCard: vi.fn(async () => ({ ok: true })),
      };
    });
    afterEach(() => {
      setRecorder(null);
      heldNames.current = {};
      vi.useRealTimers();
    });
    const drawMeasured = () =>
      act(async () => {
        tree = create(
          <FrappUi>
            <ChannelScreen channelId="ch1" />
          </FrappUi>,
          {
            // Every row is drawn where it can be seen.
            createNodeMock: (view) => ({
              scrollToOffset: newest,
              focus: vi.fn(),
              measureInWindow: (
                done: (x: number, y: number, w: number, h: number) => void,
              ) =>
                (view.props as { testID?: string }).testID === "timeline"
                  ? done(0, 0, 402, 700)
                  : done(0, 500, 402, 50),
            }),
          },
        );
      });
    const messages = (next: ChatMessage[]) =>
      act(async () => {
        state.chat = { ...state.chat, messages: next };
        state.rerender();
      });
    const told = async () => {
      let rows: Awaited<ReturnType<typeof recorded.rows>> = [];
      await act(async () => {
        rows = await recorded.rows();
      });
      return rows.map(({ name, code }) => `${name}: ${code}`);
    };
    const loaded = () => state.chat.messages as ChatMessage[];
    const lands = (id: string, more: Partial<ChatMessage> = {}) =>
      messages([
        ...loaded(),
        message("u2", "On my way", "2026-12-04T18:06:00Z", {
          client_message_id: id,
          ...more,
        }),
      ]);
    const lastCall = (name: string) =>
      (state.chat[name] as ReturnType<typeof vi.fn>).mock.lastCall!;
    const GIF = {
      provider: "giphy",
      id: "g1",
      title: "Dancing",
      url: "https://media.example.test/g1.gif",
      width: 200,
      height: 100,
      token: "t",
    } as never;
    /** Each way a message leaves this box, and the id it goes by. */
    const ways: [string, () => Promise<string>][] = [
      [
        "words",
        async () => {
          await press(COMPOSER_WORDS.send);
          return lastCall("send")[1].clientMessageId;
        },
      ],
      [
        "a GIF",
        async () => {
          await act(async () => void gifWire.send!(GIF));
          return lastCall("sendGif")[1].clientMessageId;
        },
      ],
      [
        "a GIF that waited in the box as a card",
        async () => {
          await act(async () => void gifWire.stage!(GIF));
          await press(COMPOSER_WORDS.send);
          return lastCall("sendCard")[2];
        },
      ],
    ];
    it.each(ways)("looks for %s in the list", async (_what, go) => {
      await drawMeasured();
      // It never gets there.
      await go();
      expect(await told()).toEqual(["mine-on-screen: not-drawn"]);
    });
    it.each(ways)("finds %s there", async (_what, go) => {
      await drawMeasured();
      await lands(await go());
      expect(await told()).toEqual([]);
    });

    it("lets go of one the outbox refused, and of one that failed and was discarded", async () => {
      state.chat = { ...state.chat, send: vi.fn(async () => false) };
      await drawMeasured();
      await press(COMPOSER_WORDS.send);
      await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));

      state.chat = { ...state.chat, send: vi.fn(async () => true) };
      const before = loaded();
      await messages(before);
      await press(COMPOSER_WORDS.send);
      await lands(lastCall("send")[1].clientMessageId, { _status: "failed" });
      await press(MESSAGE_WORDS.discard);
      expect(state.chat.discard).toHaveBeenCalled();
      await messages(before);
      expect(await told()).toEqual([]);
    });

    it("lets go of one the outbox refused after they had started on the next, which the composer is told went", async () => {
      const refused = vi.fn(
        async (_words: string, options: { onRefused?: () => void }) => {
          await Promise.resolve();
          options.onRefused?.();
          return true;
        },
      );
      state.chat = { ...state.chat, send: refused };
      await drawMeasured();
      await press(COMPOSER_WORDS.send);
      expect(refused).toHaveBeenCalledOnce();
      expect(await told()).toEqual([]);
    });

    it("says nothing of one that was sent and deleted at once", async () => {
      // As the app has it: a deleted message's row goes.
      state.hideDeleted = true;
      await drawMeasured();
      await press(COMPOSER_WORDS.send);
      const { clientMessageId } = lastCall("send")[1];
      await lands(clientMessageId);
      await messages(
        loaded().map((each) => ({
          ...each,
          is_deleted: each.client_message_id === clientMessageId,
        })),
      );
      expect(await told()).toEqual([]);
    });

    it("takes the list to the newest for a card too, and looks for none the server writes", async () => {
      stageCard(
        "ch1",
        sharedDocumentCard({ id: "doc-1", name: "Bylaws", folder: "Exec" }),
      );
      await drawMeasured();
      newest.mockClear();
      await press(COMPOSER_WORDS.send);
      expect(lastCall("sendCard")).toHaveLength(2);
      expect(newest).toHaveBeenCalledWith({ offset: 0, animated: false });
      expect(await told()).toEqual([]);
    });

    it("looks only while it is the screen in front, with its messages", async () => {
      await drawMeasured();
      await act(async () => blur());
      await messages([...loaded()].reverse());
      expect(await told()).toEqual([]);
      state.chat = { ...state.chat, isLoading: true };
      await act(async () => refocus());
      expect(await told()).toEqual([]);
      state.chat = { ...state.chat, isLoading: false };
      await act(async () => state.rerender());
      expect(await told()).toEqual(["messages-in-order: out-of-order"]);
    });

    it("holds the names it draws to the ones the app has, over a message and typing", async () => {
      heldNames.current = { u3: "Ava Stone", u4: "Nia Cole" };
      state.chat = {
        ...state.chat,
        messages: [message("u3", "Hello", "2026-12-04T18:06:00Z")],
      };
      await drawMeasured();
      expect(await told()).toEqual(["real-names: message"]);
      act(() => tree!.unmount());

      state.chat = {
        ...state.chat,
        messages: [message("u1", "Hello", "2026-12-04T18:06:00Z")],
        typingUsers: ["u4"],
      };
      await drawMeasured();
      expect((await told()).at(-1)).toEqual("real-names: typing");
    });

    it("holds a reply's quote to them too", async () => {
      heldNames.current = { u3: "Ava Stone" };
      // Deleted, so it has no row, and only the quote names who wrote it.
      state.hideDeleted = true;
      const answered = message("u3", "", "2026-12-04T18:06:00Z", {
        is_deleted: true,
      });
      const answer = message("u1", "Hi", "2026-12-04T18:07:00Z", {
        reply_to_id: answered.id,
      });
      state.chat = { ...state.chat, messages: [answered, answer] };
      await drawMeasured();
      expect(await told()).toEqual(["real-names: quote"]);
    });

    it("looks again when a name is learned", async () => {
      state.chat = {
        ...state.chat,
        messages: [message("u3", "Hello", "2026-12-04T18:06:00Z")],
      };
      await drawMeasured();
      expect(await told()).toEqual([]);
      heldNames.current = { u3: "Ava Stone" };
      await act(async () => state.rerender());
      expect(await told()).toEqual(["real-names: message"]);
    });
  });

  it("hands the messages the platform's way of putting the keyboard away (#8028)", async () => {
    const dismissModes = () =>
      tree!.root
        .findAll((node) => node.props.keyboardDismissMode !== undefined)
        .map((node) => node.props.keyboardDismissMode as string);
    await draw();
    expect(dismissModes()).toContain("interactive");
    act(() => tree?.unmount());
    const platform = Platform as { OS: string };
    platform.OS = "android";
    try {
      await draw();
      expect(dismissModes()).toContain("on-drag");
      expect(dismissModes()).not.toContain("interactive");
    } finally {
      platform.OS = "ios";
    }
  });

  // People from several chapters are in it (`between-chapters.md`): nothing
  // that belongs to one chapter is offered, and nobody is on a roster.
  describe("a conversation between chapters", () => {
    const people = {
      chapters: [
        { id: "a", name: "Alpha Test", mark_text: "ΑΤ", color: "#1F4E79" },
        { id: "b", name: "Beta Test", mark_text: "ΒΤ", color: "#6C2D7E" },
      ],
      people: [
        sharedPersonFixture("u2", { name: "Sam Rivera", chapter_id: "a" }),
        sharedPersonFixture("kai", { name: "Kai Brooks", chapter_id: "b" }),
      ],
    };
    const drawBetween = async (
      channel: Parameters<typeof sharedConversationFixture>[1] = {},
      get = async (): Promise<{ data?: unknown; error?: unknown }> => ({
        data: people,
      }),
    ) => {
      state.channels = [
        {
          ...sharedConversationFixture("ch1", {
            name: "presidents",
            ...channel,
          }),
          council: { id: "ifc", name: "State IFC" },
        },
      ];
      const Around = await peopleAround(get);
      await act(async () => {
        tree = create(
          <Around>
            <FrappUi>
              <ChannelScreen channelId="ch1" />
            </FrappUi>
          </Around>,
        );
      });
      await act(() => new Promise((answered) => setTimeout(answered)));
    };
    const rowOf = (words: string) =>
      pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes(words),
      )!;
    const menu = () =>
      pressables()
        .filter((node) => node.props.accessibilityRole === "menuitem")
        .map((node) => node.props.accessibilityLabel as string);
    const fields = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput");
    const chip = () =>
      pressables().find(
        (node) =>
          node.props.accessibilityLabel === MESSAGE_WORDS.reactedWith(1, "👍"),
      )!;
    const dates = () =>
      message("kai", "Dates by Friday", "2026-12-04T18:07:00Z", {
        from_chapter_id: "b",
        reactions: { "reaction:👍": ["kai"] },
      } as Partial<ChatMessage>);

    beforeEach(() => {
      liveRoster.on = true;
      state.chat = { ...state.chat, messages: [dates()] };
    });
    afterEach(() => {
      liveRoster.on = false;
      askAccess.current = "no";
    });

    it("says who is in it under its name, which opens them", async () => {
      await drawBetween();
      const line = "17 presidents, 2 council officers";
      expect(screenText(tree!).split("\n")).toContain(line);
      await press(line);
      expect(expoRouter.useRouter().push).toHaveBeenCalledWith(
        membersPath("ch1"),
      );
    });

    it("names someone from another chapter, with their chapter and job, and opens their card", async () => {
      await drawBetween();
      const lines = screenText(tree!).split("\n");
      expect(lines).toEqual(
        expect.arrayContaining(["Kai Brooks", "ΒΤ", "President"]),
      );
      const name = tree!.root.find(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.props.children === "Kai Brooks",
      );
      const { push } = expoRouter.useRouter();
      vi.mocked(push).mockClear();
      await act(async () => name.props.onPress());
      expect(push).toHaveBeenCalledExactlyOnceWith(
        otherPersonPath("kai", "b", { openIn: "ch1" }),
      );
    });

    it("lists who reacted, and opens the card of someone at another chapter", async () => {
      await drawBetween();
      await act(async () => chip().props.onLongPress());
      expect(screenText(tree!)).toContain(REACTORS_WORDS.title);
      const row = tree!.root.findByProps({ testID: "reactor-row-kai" });
      expect(drawnText(row)).toContain("Kai Brooks");
      const door = row.find((node) => (node.type as unknown) === "Pressable");
      await act(async () => door.props.onPress());
      expect(expoRouter.useRouter().push).toHaveBeenLastCalledWith(
        otherPersonPath("kai", "b", { openIn: "ch1" }),
      );
    });

    it("waits for who wrote it, so no name changes once it is drawn", async () => {
      let answer: (value: { data: unknown }) => void = () => undefined;
      await drawBetween({}, () => new Promise((resolve) => (answer = resolve)));
      expect(screenText(tree!)).not.toContain("Dates by Friday");
      await act(async () => answer({ data: people }));
      await act(() => new Promise((answered) => setTimeout(answered)));
      expect(screenText(tree!)).toContain("Dates by Friday");
      expect(screenText(tree!)).toContain("Kai Brooks");
    });

    it("draws the messages though who is in it can't be read", async () => {
      await drawBetween({}, async () => ({ error: { message: "down" } }));
      expect(screenText(tree!)).toContain("Dates by Friday");
    });

    it("holds in its More only what is the member's own", async () => {
      askAccess.current = "yes";
      await drawBetween();
      await press(moreLabel("presidents"), {
        nativeEvent: { pageX: 0, pageY: 0 },
      });
      expect(menu()).toEqual([
        SIDE_PANE_WORDS.search,
        "People",
        "Notifications",
        "Copy link",
      ]);
    });

    it("offers nothing on a message that a chapter keeps to itself", async () => {
      state.permissions = ["*"];
      await drawBetween();
      await act(async () => rowOf("Dates by Friday").props.onLongPress());
      expect(menu()).toEqual([
        MESSAGE_MENU_WORDS.reply,
        MESSAGE_MENU_WORDS.replyInThread,
        MESSAGE_MENU_WORDS.copyText,
        MESSAGE_MENU_WORDS.mention,
        MESSAGE_MENU_WORDS.markUnread,
        MESSAGE_MENU_WORDS.copyLink,
        "Report or block",
      ]);
    });

    it("lets the council take someone's message down", async () => {
      await drawBetween({ can_remove: true });
      await act(async () => rowOf("Dates by Friday").props.onLongPress());
      expect(menu()).toContain(MESSAGE_MENU_WORDS.delete);
    });

    it("says Frapp reads a report of it", async () => {
      state.reportTo = "frapp";
      state.report.mockImplementation((_input, handlers) =>
        handlers.onSuccess({
          alreadyReported: false,
          report: { to: state.reportTo },
        }),
      );
      try {
        await drawBetween();
        await act(async () => rowOf("Dates by Friday").props.onLongPress());
        await press("Report or block");
        await press(MESSAGE_MENU_WORDS.report);
        await press(REPORT_REASON_OPTIONS[0]!.label);
        await press(REPORT_SEND_LABEL);
        expect(state.toasts.join()).toContain(BETWEEN_WORDS.reportSent);
      } finally {
        state.reportTo = "officers";
      }
    });

    it("leaves Send later and the sign-in card out of the composer", async () => {
      scheduled.line = "Roses at 5, on Friday";
      await drawBetween();
      expect(fields()).toHaveLength(1);
      expect(screenText(tree!)).not.toContain("Roses at 5, on Friday");
      expect(tree!.root.findAllByType("SignedInCard" as never)).toEqual([]);
    });

    it("lets a chapter read and react to what its council announces, not write", async () => {
      await drawBetween({
        type: "COUNCIL_ANNOUNCEMENTS",
        job: null,
        name: "announcements",
        can_post: false,
      });
      expect(fields()).toEqual([]);
      expect(screenText(tree!)).toContain(BETWEEN_WORDS.onlyCouncil);
      await act(async () => chip().props.onPress());
      expect(state.chat.react).toHaveBeenCalled();
    });

    it("says why the council can't write while Frapp has stopped them, and gives it back after", async () => {
      state.isCouncil = true;
      state.hold = {
        kind: "stop",
        title: BETWEEN_WORDS.stopped,
        detail: "Until December 9",
        label: `${BETWEEN_WORDS.stopped}, until December 9`,
        endsAt: null,
      } as ComposerHold;
      await drawBetween({
        type: "COUNCIL_ANNOUNCEMENTS",
        job: null,
        can_post: false,
      });
      const said = screenText(tree!);
      expect(said).toContain(BETWEEN_WORDS.stopped);
      expect(said).not.toContain(BETWEEN_WORDS.onlyCouncil);
      expect(fields()).toEqual([]);
      expect(chip().props.onPress).toBeUndefined();

      act(() => tree!.unmount());
      state.hold = null;
      await drawBetween({
        type: "COUNCIL_ANNOUNCEMENTS",
        job: null,
        can_post: false,
      });
      expect(fields()).toHaveLength(1);
      expect(screenText(tree!)).not.toContain(BETWEEN_WORDS.onlyCouncil);
    });

    it("gives a job's channel its composer back the moment a stop ends", async () => {
      await drawBetween({ can_post: false });
      expect(fields()).toHaveLength(1);
      expect(screenText(tree!)).not.toContain(BETWEEN_WORDS.onlyCouncil);
    });
  });

  // One of the viewer's and one other officer, at two chapters.
  describe("a conversation with someone at another chapter", () => {
    const drawDirect = async (
      over: Parameters<typeof directFixture>[1] = {},
    ) => {
      const row = directFixture("ch1", over);
      // As the list holds it, by their name.
      state.channels = [{ ...row, name: row.person.name }];
      const Around = await peopleAround(async () => ({
        data: {
          chapters: [
            { id: "a", name: "Alpha Test", mark_text: "ΑΤ", color: "#1F4E79" },
            row.chapter,
          ],
          people: [
            sharedPersonFixture("u2", { name: "Sam Rivera", chapter_id: "a" }),
            sharedPersonFixture("kai", {
              name: "Kai Reyes",
              chapter_id: "delta",
            }),
          ],
        },
      }));
      await act(async () => {
        tree = create(
          <Around>
            <FrappUi>
              <ChannelScreen channelId="ch1" />
            </FrappUi>
          </Around>,
        );
      });
      await act(() => new Promise((answered) => setTimeout(answered)));
    };
    const LINE = "President, Delta Nu Rho";
    const line = () =>
      pressables().find((node) => node.props.accessibilityLabel === LINE);
    const fields = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput");
    const plus = () =>
      pressables().filter(
        (node) => node.props.accessibilityLabel === COMPOSER_WORDS.add,
      );
    const menu = () =>
      pressables()
        .filter((node) => node.props.accessibilityRole === "menuitem")
        .map((node) => node.props.accessibilityLabel as string);

    beforeEach(() => {
      liveRoster.on = true;
      vi.mocked(expoRouter.useRouter().push).mockClear();
      state.chat = {
        ...state.chat,
        messages: [
          message("kai", "Dates by Friday", "2026-12-04T18:07:00Z", {
            from_chapter_id: "delta",
          } as Partial<ChatMessage>),
        ],
      };
    });
    afterEach(() => {
      liveRoster.on = false;
      state.hold = null;
    });

    it("says their job and chapter under their name, which opens their card", async () => {
      await drawDirect();
      expect(screenText(tree!).split("\n")).toEqual(
        expect.arrayContaining(["Kai Reyes", LINE]),
      );
      await act(async () => line()!.props.onPress());
      expect(expoRouter.useRouter().push).toHaveBeenCalledExactlyOnceWith(
        otherPersonPath("kai", "delta", { openIn: "ch1" }),
      );
    });

    it("never says whether they are around or typing", async () => {
      state.chat = { ...state.chat, typingUsers: ["kai"] };
      await drawDirect();
      expect(tree!.root.findAllByType(TypingRow)).toEqual([]);
      expect(
        tree!.root
          .findAllByType(Face)
          .filter(({ props }) => props.away !== undefined),
      ).toEqual([]);
    });

    it("takes only text until they write back, then everything", async () => {
      await drawDirect({ texts_left: 2 });
      expect(fields()).toHaveLength(1);
      expect(plus()).toEqual([]);
      act(() => tree!.unmount());
      await drawDirect({ texts_left: null });
      expect(plus()).toHaveLength(1);
    });

    it("holds the box once the texts are used", async () => {
      state.hold = {
        kind: "wait",
        title: BETWEEN_WORDS.textsUsed,
        detail: null,
        label: BETWEEN_WORDS.textsUsed,
        endsAt: null,
      } as unknown as ComposerHold;
      await drawDirect({ texts_left: 0 });
      expect(fields()).toEqual([]);
      expect(screenText(tree!)).toContain(BETWEEN_WORDS.textsUsed);
    });

    it("closes for good once either can't read it, and their name opens nothing", async () => {
      await drawDirect({ closed: "gone", can_post: false });
      expect(fields()).toEqual([]);
      expect(screenText(tree!)).toContain(BETWEEN_WORDS.closed);
      expect(screenText(tree!)).toContain(LINE);
      expect(line()).toBeUndefined();
    });

    it("hides and reports it from its menu", async () => {
      await drawDirect();
      await press(moreLabel("Kai Reyes"), {
        nativeEvent: { pageX: 0, pageY: 0 },
      });
      expect(menu()).toEqual([
        SIDE_PANE_WORDS.search,
        "Notifications",
        "Copy link",
        HIDE_CONVERSATION_LABEL,
        BETWEEN_WORDS.report,
      ]);
      await press(BETWEEN_WORDS.report);
      await press(REPORT_REASON_OPTIONS[0]!.label);
      await press(REPORT_SEND_LABEL);
      expect(state.reportConversation).toHaveBeenCalledWith(
        expect.objectContaining({ of: { channelId: "ch1" } }),
        expect.anything(),
      );
    });

    it("has nothing to report until they have written", async () => {
      await drawDirect({ can_report: false });
      await press(moreLabel("Kai Reyes"), {
        nativeEvent: { pageX: 0, pageY: 0 },
      });
      expect(menu()).toContain(HIDE_CONVERSATION_LABEL);
      expect(menu()).not.toContain(BETWEEN_WORDS.report);
    });
  });

  // The viewer, one more of their chapter, and an officer of another.
  describe("a group between chapters", () => {
    const drawGroup = async (
      over: Parameters<typeof sharedGroupFixture>[1] = {},
    ) => {
      const row = sharedGroupFixture("ch1", { name: "Mixer plan", ...over });
      state.channels = [
        {
          ...row,
          name: row.name ?? "",
          member_ids: row.people.map((person) => person.user_id),
        },
      ];
      const Around = await peopleAround(async () => ({
        data: {
          chapters: row.chapters,
          people: [
            sharedPersonFixture("u2", { name: "Sam Rivera" }),
            sharedPersonFixture("reid", { name: "Reid Miller", title: null }),
            sharedPersonFixture("kai", {
              name: "Kai Reyes",
              chapter_id: "delta",
            }),
          ],
        },
      }));
      await act(async () => {
        tree = create(
          <Around>
            <FrappUi>
              <ChannelScreen channelId="ch1" />
            </FrappUi>
          </Around>,
        );
      });
      await act(() => new Promise((answered) => setTimeout(answered)));
    };
    const LINE = "3 people, 2 chapters";
    const fields = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput");
    const menu = async (name: string) => {
      await press(moreLabel(name), { nativeEvent: { pageX: 0, pageY: 0 } });
      return pressables()
        .filter((node) => node.props.accessibilityRole === "menuitem")
        .map((node) => node.props.accessibilityLabel as string);
    };

    beforeEach(() => {
      liveRoster.on = true;
      vi.mocked(expoRouter.useRouter().push).mockClear();
      vi.mocked(expoRouter.useRouter().dismissTo).mockClear();
      state.leave.mockReset();
      state.chat = {
        ...state.chat,
        messages: [
          message("reid", "our house or a venue", "2026-12-04T18:06:00Z", {
            from_chapter_id: "chapter-1",
          } as Partial<ChatMessage>),
          message("kai", "we can do the 16th", "2026-12-04T18:07:00Z", {
            from_chapter_id: "delta",
          } as Partial<ChatMessage>),
        ],
      };
    });
    afterEach(() => {
      liveRoster.on = false;
      state.hold = null;
    });

    it("says how many are in it under its name, which opens them", async () => {
      await drawGroup();
      expect(screenText(tree!).split("\n")).toEqual(
        expect.arrayContaining(["Mixer plan", LINE]),
      );
      await press(LINE);
      expect(expoRouter.useRouter().push).toHaveBeenCalledExactlyOnceWith(
        membersPath("ch1"),
      );
    });

    it("goes by its people until it is named", async () => {
      await drawGroup({ name: null });
      expect(screenText(tree!)).toContain("Kai Reyes, Reid Miller");
      expect(fields()[0]!.props.accessibilityLabel).toBe(
        COMPOSER_WORDS.personPlaceholder("Kai Reyes, Reid Miller"),
      );
    });

    it("tags only whoever is at another chapter", async () => {
      await drawGroup();
      const lines = screenText(tree!).split("\n");
      expect(lines.filter((line) => line === "ΔΝΡ")).toHaveLength(1);
      expect(lines[lines.indexOf("Kai Reyes") + 1]).toBe("ΔΝΡ");
      expect(lines).toContain("Reid Miller");
    });

    it("never says who is typing or starts a thread", async () => {
      state.chat = { ...state.chat, typingUsers: ["kai"] };
      await drawGroup();
      expect(tree!.root.findAllByType(TypingRow)).toEqual([]);
      const row = pressables().find(
        (node) =>
          typeof node.props.onLongPress === "function" &&
          String(node.props.accessibilityLabel).includes("we can do the 16th"),
      )!;
      await act(async () => row.props.onLongPress());
      const offered = pressables().map((node) => node.props.accessibilityLabel);
      expect(offered).toContain(MESSAGE_MENU_WORDS.reply);
      expect(offered).not.toContain(MESSAGE_MENU_WORDS.replyInThread);
      expect(offered).not.toContain(MESSAGE_MENU_WORDS.delete);
    });

    it("is named, listed and left from its menu, and leaving asks first", async () => {
      state.leave.mockImplementation(async (_id, on) => on?.onSuccess?.());
      await drawGroup();
      expect(await menu("Mixer plan")).toEqual([
        SIDE_PANE_WORDS.search,
        CONVERSATION_MENU_WORDS.name,
        CONVERSATION_MENU_WORDS.people,
        "Notifications",
        COPY_CHANNEL_LINK_LABEL,
        CONVERSATION_MENU_WORDS.leave,
      ]);
      await press(CONVERSATION_MENU_WORDS.leave);
      expect(state.leave).not.toHaveBeenCalled();
      expect(screenText(tree!)).toContain(CONVERSATION_MENU_WORDS.leaveTitle);
      await press(CONVERSATION_MENU_WORDS.leave);
      expect(state.leave).toHaveBeenCalledWith("ch1", expect.anything());
      expect(expoRouter.useRouter().dismissTo).toHaveBeenCalledWith(
        "/messages",
      );
    });

    it("takes only text, and no name, until another chapter writes", async () => {
      await drawGroup({ texts_left: 3 });
      expect(fields()).toHaveLength(1);
      expect(
        pressables().filter(
          (node) => node.props.accessibilityLabel === COMPOSER_WORDS.add,
        ),
      ).toEqual([]);
      expect(await menu("Mixer plan")).not.toContain(
        CONVERSATION_MENU_WORDS.name,
      );
    });

    it("keeps what was said once everyone else has left, with nothing to write in", async () => {
      await drawGroup({
        name: null,
        closed: "gone",
        can_post: false,
        people: [],
        chapters: sharedGroupFixture("ch1").chapters.slice(0, 1),
      });
      const lines = screenText(tree!).split("\n");
      expect(lines).toEqual(
        expect.arrayContaining([
          "Group message",
          "1 person",
          "we can do the 16th",
          BETWEEN_WORDS.closed,
        ]),
      );
      expect(fields()).toEqual([]);
      const rows = await menu("Group message");
      expect(rows).not.toContain(CONVERSATION_MENU_WORDS.name);
      expect(rows.at(-1)).toBe(CONVERSATION_MENU_WORDS.leave);
    });
  });
});

/**
 * #8028: a drag down the messages takes the keyboard away on both phones.
 * React Native reads `interactive` as `none` on Android, where scrolling a
 * channel left the keyboard up however far the member went.
 */
describe("putting the keyboard away from the messages", () => {
  it("follows the finger on iOS and goes as the drag starts on Android", () => {
    expect(keyboardDismissFor("ios")).toBe("interactive");
    expect(keyboardDismissFor("android")).toBe("on-drag");
  });
});
