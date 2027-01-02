import { useMentionChips } from "@repo/hooks/mention-chips";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  isValidElement,
  useContext,
  useEffect,
  useReducer,
  useState,
  type ComponentProps,
  type ComponentType,
  type ContextType,
  type ReactElement,
  type ReactNode,
} from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  FrappClientProvider,
  newMessagesPillLabel,
  type MemberDisplayNames,
} from "@repo/hooks";
import { rosterQueryKey } from "@repo/hooks/use-members";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNEL_MEETING_WORDS } from "@repo/hooks/channel-meeting";
import { BLOCK_LIST_WAITING_FOR_NETWORK } from "@repo/chat-core/block-copy";
import {
  CLOSE_POLL_CONFIRM_LABEL,
  CLOSE_POLL_CONFIRM_TITLE,
  CLOSE_POLL_LABEL,
} from "@repo/chat-core/polls";
import {
  CLOSE_SIGNUP_CONFIRM_BODY,
  CLOSE_SIGNUP_CONFIRM_LABEL,
  CLOSE_SIGNUP_CONFIRM_TITLE,
  CLOSE_SIGNUP_LABEL,
} from "@repo/chat-core/signups";
import {
  stageForward,
  receiveStagedForward,
} from "@repo/chat-core/staged-forward";
import {
  chatMessagesKey,
  normalizeRow,
  type ChatMessage,
} from "@repo/chat-core/types";
import {
  FORWARD_DONE_ANNOUNCEMENT,
  FORWARD_UNAVAILABLE_BODY,
} from "@repo/hooks/forward-destinations";
import {
  HIDE_CONVERSATION_FAILED_TITLE,
  HIDE_CONVERSATION_LABEL,
} from "@repo/hooks/hide-conversation";
import {
  CHANNEL_DETAILS_LABEL,
  CHANNEL_NOTIFICATIONS_LABEL,
  COPY_CHANNEL_LINK_LABEL,
  DELETE_CHANNEL_LABEL,
  EDIT_CHANNEL_LABEL,
  MARK_AS_READ_LABEL,
} from "@repo/hooks/channel-row-actions";
import {
  BETWEEN_WORDS,
  SYSTEM_SENDER_ID,
  ALBUM_OFFER_WORDS,
  albumMadeLine,
  ARCHIVED_CHANNEL_LINE,
  ASK_COPY,
  CHANNEL_ALBUM_WORDS,
  backLabel,
  CONTROL_WORDS,
  COMPOSER_WORDS,
  CONVERSATION_MENU_WORDS,
  CREATE_CARD_WORDS,
  FIRST_MESSAGE_WORDS,
  SLASH_WORDS,
  MESSAGE_MENU_WORDS,
  memberFallbackLabel,
  minutesWebHref,
  MUTE_FOR_A_WHILE_LABEL,
  NO_DRAFT_PICKS,
  SIDE_PANE_WORDS,
  moreLabel,
  COMPOSER_CARD_WORDS,
  EMPTY_PLACES,
} from "@repo/validation";
import {
  setRecorder,
  type createRecorder,
} from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { forgetCreateDrafts } from "@repo/hooks/create-drafts";
import type { ComposerSent } from "@repo/hooks/use-composer";
import {
  sharedDocumentCard,
  sharedEventCard,
  sharedTaskCard,
} from "@repo/hooks/composer-form-cards";
import { stageCard, receiveStagedCard } from "@repo/chat-core/staged-card";
import { stageWords } from "@repo/chat-core/staged-words";
import {
  minutesComposerCard,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { FIND_TIME_FORM_WORDS } from "@repo/chat-core/find-time-draft";
import { JUMP_SEEKING_COPY } from "@repo/chat-core/jump";
import { PLUS_MENU_RECONNECT } from "@repo/chat-core/plus-menu";
import { TaskBesideContext, type SuggestedTaskForm } from "../ask/task-beside";
import { taskPagePath } from "../tasks/task-paths";
import { closeBox, readBox } from "../shell/box";
import {
  PaneFrameContext,
  PanesCoveredContext,
  usePaneFrame,
} from "../ui/pane-frame";
import { PaneHeader } from "../ui/pane-header";
import { ConversationFrame } from "./conversation-frame";
import { resetChatDensityForTests } from "@/lib/chat/chat-density";
import {
  CHAT_DENSITY_STORAGE_KEY,
  setChannelLocked,
} from "@repo/chat-core/density";
import {
  sharedConversationFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Link } from "@repo/ui/web/page-move";
import type { ComposerCreate } from "./composer-plus";
import type { ComposerSlash } from "./use-composer-slash";
import type { Composer } from "./composer";
import type { ComposerHold } from "@repo/chat-core/composer-hold";
import type { DispatchResult } from "@repo/chat-core/dispatch";
import { getSlashCommand } from "@repo/chat-core/integrations";
import { emptyPollDraft } from "@repo/chat-core/poll-draft";
import { goBack, goForward, inShell, spotOf } from "@/tests/in-shell";
import { setAddress } from "@/tests/address-search-params";
import { groupRow, outsideRow } from "@/tests/outside-row";
import { Conversation } from "./conversation";
import { chatAddress, useOpenPane } from "../shell/open-channel";
import {
  hasNewMessageDraft,
  keepNewMessageDraft,
  readNewMessageDraft,
  stageFirstMessage,
} from "@repo/chat-core/first-message";
import type { RowKit } from "./message-row";
import type { ThreadTools } from "./thread-pane";
import { emojiSources, notoPath } from "@/tests/emoji";

/**
 * The conversation's own wiring (#6450): which symbols its header draws and
 * in what order, which pane each opens, where a search result or a pin
 * goes, and what a narrow window does with them. What each pane draws is
 * its own spec's; here they are stand-ins that say they are open and hand
 * back what the conversation gave them.
 */
const presence = vi.hoisted(() => ({
  isReady: true,
  status: "online" as "online" | "idle" | "offline",
}));
const page = vi.hoisted(() => ({
  typingUsers: [] as string[],
  params: new URLSearchParams(),
  send: vi.fn<(text: string, opts?: unknown) => Promise<void>>(
    async () => undefined,
  ),
  sendGif: vi.fn<(gif: unknown, opts?: unknown) => Promise<void>>(
    async () => undefined,
  ),
  composer: null as Record<string, unknown> | null,
  /** What holds the composer (`useComposerHold`, #8299), and the box drawn for it. */
  hold: null as ComposerHold | null,
  heldBox: null as { hold: ComposerHold } | null,
  closedLine: null as string | null,
  /** The conversation's composer, as `useChatChannel` holds it. */
  draft: "hi",
  /** Who is signed in, as `useChatViewerId` answers. */
  viewer: "u1" as string | null,
  toast: vi.fn(),
  retryUnconfirmed: vi.fn(),
  /** Close sign-ups, form and Find a time (#7590). */
  closeCard: vi.fn<(...args: unknown[]) => Promise<void>>(
    async () => undefined,
  ),
  /** Find a time's link of a made event (#7590). */
  linkFindTime: vi.fn<(args: unknown) => Promise<void>>(async () => undefined),
  /** The New event a Schedule opened, as the conversation drew it. */
  eventPane: null as null | Record<string, unknown>,
  leave: vi.fn<(id: string) => Promise<unknown>>(() => Promise.resolve()),
  rename: vi.fn(),
  setLevel: vi.fn(),
  pinToTop: vi.fn(),
  pinnedIds: new Set<string>(),
  markRead: vi.fn(),
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  form: "wide" as "wide" | "narrow",
  /** The shell's panel, for a conversation that closes it. */
  panel: { close: vi.fn() },
  permissions: [] as string[],
  /** The channel whose people the conversation is drawn inside. */
  peopleOf: null as string | null,
  /** That read, as it stands. */
  people: {} as Record<string, unknown>,
  /** The people of the conversation between chapters around what is drawn. */
  around: null as unknown,
  isCouncil: false,
  /** Whether a chapter channel's readers were asked for. */
  membersAsked: true,
  scheduledLine: false,
  importantFor: null as string | null,
  backgroundFor: null as string | null,
  messages: [] as unknown[],
  loading: false,
  hasOlder: false,
  loadError: null as Error | null,
  isCatchingUp: false,
  loadOlder: (() => undefined) as (...args: unknown[]) => unknown,
  /** Whether the block list draws the loaded messages (deleted ones it doesn't). */
  drawn: true,
  /** Who the viewer's block list hides. */
  blockedIds: [] as string[],
  /** New messages the block list holds back, and the list's own read. */
  held: 0,
  blockList: {
    status: "ready" as "ready" | "loading" | "unavailable",
    retry: vi.fn(),
    isRetrying: false,
    isPaused: false,
  },
  /** `useImportantMessages`' answer for the open channel. */
  important: {
    total: 0,
    next: null as null | {
      id: string;
      created_at: string;
      flagged_at: string;
      sender_id: string | null;
      author_name: string | null;
      excerpt: string;
    },
    markSeen: vi.fn(),
    reportVisible: vi.fn(),
    dismiss: vi.fn(),
  },
  /** The channel's resolved background, as `useChatBackground` selects it. */
  background: undefined as
    | undefined
    | {
        background: string;
        source: string;
        photo_url: string | null;
        paint: string;
      },
  mark: null as null | { lastReadAt: string; count: number },
  kit: null as unknown,
  /** `useMentionChips` as a row under the conversation reads it. */
  chips: null as
    null | (((token: string) => boolean) & { names?: readonly string[] }),
  roster: [
    { user_id: "u2", display_name: "Maya Kim" },
    { user_id: "u3", display_name: "Sam Whitlock" },
  ],
  mentionRoles: [{ name: "New Member" }],
  threadTools: null as unknown,
  /** What a suggested task's card in the timeline opens its form with. */
  openSuggestedTask: null as ContextType<typeof TaskBesideContext>,
  /** Who the details pane was told may set Always formal and a background. */
  detailsLook: null as null | {
    canLockDisplay?: boolean;
    canSetBackground?: boolean;
  },
  /** What the thread pane was given to seek, and how it lets it go. */
  threadSeek: undefined as
    | undefined
    | {
        seek: string | null;
        onSought?: (id: string) => void;
        onClose?: () => void;
      },
  edit: vi.fn(async () => undefined),
  /** The channel's saved draft has been read (`useChannelDraft`). */
  draftReady: true,
  /** The channel draft's picks, as `useChatChannel` keeps them (#6844). */
  draftPicks: { people: [], links: [] } as unknown,
  setDraftPicks: (() => undefined) as (picks: unknown) => void,
  /** What `useComposerMentions` answers: who `@` offers here. */
  mentions: { members: [], roles: [] } as unknown,
  /** Who can read the conversation (`useConversationReaders`). */
  readers: ["u1", "u2"],
  act: vi.fn(async () => undefined),
  react: vi.fn(async () => undefined),
  unreact: vi.fn(async () => undefined),
  closePoll: vi.fn(async () => undefined),
  flag: vi.fn(async () => undefined),
  removePreview: vi.fn(async () => undefined),
  setDraft: vi.fn(),
  toggleGif: vi.fn(),
  modules: {} as Record<string, boolean>,
  sendPoll: vi.fn(async () => ({ ok: true as const })),
  sendCard: vi.fn(async () => ({ ok: true as const })),
  dispatchSlash: vi.fn(async (): Promise<DispatchResult> => ({ ok: true })),
  channels: [] as unknown[],
  timeline: null as null | {
    heldCount?: number;
    landing: unknown;
    jumping: boolean;
    follow: number;
    hasOlder?: boolean;
    albumOffer?: {
      anchorId: string;
      kit: {
        onMake: () => void;
        onKeep: (() => void) | null;
        keeping: boolean;
        onDismiss: () => void;
      };
    } | null;
  },
  forward: vi.fn<(input: Record<string, unknown>) => Promise<unknown>>(
    async () => ({}),
  ),
  offline: false,
  setQueryData: vi.fn(),
  /** The house's read, for "moved in" tiles, and whether it was asked. */
  house: undefined as unknown,
  houseAsked: [] as boolean[],
  movedIn: undefined as unknown,
  /** The channel's next meeting, and whether its read was asked for. */
  meeting: null as null | Record<string, unknown>,
  meetingAsked: [] as boolean[],
  /** What the channel's album read answers, and whether it was asked. */
  album: undefined as unknown,
  albumAsked: [] as boolean[],
  keepAlbum: vi.fn(),
  albumDialog: null as null | {
    channelId: string;
    channelName: string;
    burst: { key: string; messageIds: string[] } | null;
    onMade: (album: { id: string; title: string }) => void;
  },
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const real = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...real,
    useQueryClient: () =>
      liveRoster.on
        ? real.useQueryClient()
        : {
            refetchQueries: vi.fn(),
            setQueryData: page.setQueryData,
            // A made event's form reads its card here (`useFindTimeTaken`).
            getQueryCache: () => ({ subscribe: () => () => undefined }),
            getQueryData: () => undefined,
          },
  };
});
// Make the event reads the client for a press before the readers are known
// (`use-find-time-schedule.hook.spec`), which none here is.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => {
    const real =
      await importOriginal<
        typeof import("../../../../packages/hooks/src/use-frapp-client")
      >();
    return {
      ...real,
      useFrappClient: () => (liveRoster.on ? real.useFrappClient() : {}),
      useActiveChapterId: () =>
        liveRoster.on ? real.useActiveChapterId() : null,
    };
  },
);
// `useNotificationLevel` and the rename form (`useNameConversationForm`) read
// these inside `@repo/hooks`, so they are mocked where they import them from.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelLatestMessages: () => ({ data: undefined }),
  useChannelUnreadCounts: () => ({ data: page.unread, isError: false }),
  useChannelNotificationPreferences: () => ({
    data: ["c1", "d1", "g1"].map((channel_id) => ({
      channel_id,
      level: "all",
      source: "member_default",
      // A server from #7833 on, which offers a mute for a while.
      muted_until: null,
    })),
  }),
  useSetChannelMute: () => ({ mutate: vi.fn() }),
  useSetChannelNotificationLevel: () => ({ mutate: page.setLevel }),
  useNameGroupConversation: () => ({ mutate: page.rename, isPending: false }),
  // A forward's and minutes' Send go through `useChannelPass`
  // (`@repo/hooks/channel-pass`), which reads these from this module.
  useForwardMessage: () => ({ mutateAsync: page.forward }),
  // The header's ⋯ is the row menu (`useChannelRowMenus`, #7899), whose
  // model and category rows read and write these inside `@repo/hooks`.
  useMarkChannelRead: () => ({ mutate: page.markRead }),
  useCreateCategory: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateCategory: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteCategory: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useReorderCategories: () => ({ mutateAsync: vi.fn(), isPending: false }),
  // Who wrote each row (`useChatRowPeople`).
  useAuthorAvatars: () => ({ data: undefined }),
  useChannels: () => ({ data: page.channels }),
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
// Who is in a conversation between chapters has its own spec; here, which
// channel its names are read for.
vi.mock("@repo/hooks/conversation-people", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/conversation-people")>()),
  ConversationPeopleProvider: (props: {
    channel: { id: string };
    children: ReactNode;
  }) => {
    page.peopleOf = props.channel.id;
    return props.children;
  },
  useSharedPeople: () => page.people,
  useConversationPeople: () => page.around,
}));
vi.mock("@repo/hooks/tenant-kind", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/tenant-kind")>()),
  useIsCouncil: () => page.isCouncil,
}));
vi.mock("@repo/hooks/use-house", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-house")>()),
  useHouse: (options?: { enabled?: boolean }) => {
    page.houseAsked.push(options?.enabled !== false);
    return { data: options?.enabled === false ? undefined : page.house };
  },
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useMentionRoles: () => ({ data: page.mentionRoles }),
}));
vi.mock(
  "../../../../packages/hooks/src/use-chat-sidebar",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../../packages/hooks/src/use-chat-sidebar")
    >()),
    useSidebarPreferences: () => ({ pinnedIds: page.pinnedIds }),
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: page.pinToTop }),
  }),
);
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => page.permissions,
  useViewerUserId: () => "u1",
}));
// The questions the channel rows ask have their own specs
// (`delete-channel-dialog`, `new-channel-dialog`, `category-*`); here they
// only say they were asked.
vi.mock("./delete-channel-dialog", () => ({
  DeleteChannelDialog: ({ channel }: { channel: { name: string } | null }) =>
    channel ? (
      <div role="dialog" aria-label={`delete ${channel.name}`} />
    ) : null,
}));
vi.mock("./new-channel-dialog", () => ({ NewChannelDialog: () => null }));
vi.mock("./category-access-dialog", () => ({
  CategoryAccessDialog: () => null,
}));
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
// The background reads the API (`@repo/hooks/conversation-background`);
// `chat-background.spec.tsx` draws it.
vi.mock("@repo/hooks/use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-background")>()),
  // A loading conversation's chapter default: not read here.
  useChapterChatBackgroundWhile: () => ({ data: undefined }),
  useChatBackground: (channelId: string | null) => {
    page.backgroundFor = channelId;
    return { data: page.background };
  },
  // The season's flair reads the chapter (`row-people.spec.tsx`).
  useHolidayFlair: () => false,
  useHanukkahCandles: () => null,
}));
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
// The Invite dialog writes through the API; its props are what's checked.
const invite = vi.hoisted(() => ({
  props: null as { open: boolean; eventId: string; eventName: string } | null,
}));
vi.mock("./event-invite-dialog", () => ({
  EventInviteDialog: (props: {
    open: boolean;
    eventId: string;
    eventName: string;
  }) => {
    invite.props = props;
    return null;
  },
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({ data: undefined }),
}));
// Who is typing reads the roster's names and faces (`useTypingRow`): two
// members by name, one by a nickname, anyone else as "Person <id>".
const typistNames = vi.hoisted<Record<string, string>>(() => ({
  u2: "Maya Kim",
  u3: "Sam Whitlock",
  u4: "Big Mike",
}));
/** On, the names and the roster catch-up are the real hooks (#8288). */
const liveRoster = vi.hoisted(() => ({
  on: false,
  /** Whoever the app never comes to draw by name, though the roster has it. */
  unnamed: null as string | null,
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => {
  const withUnnamed = (names: MemberDisplayNames): MemberDisplayNames => {
    const { unnamed } = liveRoster;
    if (unnamed === null) return names;
    const { chatNameFor, typistLabelFor } = names;
    return {
      ...names,
      chatNameFor: (id) => (id === unnamed ? null : chatNameFor(id)),
      typistLabelFor: (id) =>
        id === unnamed ? memberFallbackLabel(id) : typistLabelFor(id),
    };
  };
  const real = await importOriginal<typeof import("@repo/hooks/use-members")>();
  return {
    ...real,
    // Who the roster holds, for the check of the names on the screen.
    useHeldRoster: () =>
      liveRoster.on
        ? real.useHeldRoster()
        : { nameOf: () => undefined, readAt: () => null },
    useMemberDisplayNames: () =>
      liveRoster.on
        ? withUnnamed(real.useMemberDisplayNames())
        : {
            byId: { u1: "Elias Brandt", u2: "Maya Kim", u3: "Sam Whitlock" },
            isPending: false,
            isError: false,
            nameFor: (id: string) => `Person ${id}`,
            chatNameFor: (id: string) => `Person ${id}`,
            roleColorFor: () => null,
            typistLabelFor: (id: string) => typistNames[id] ?? `Person ${id}`,
            nicknameFor: (id: string) => (id === "u4" ? "Big Mike" : null),
            avatarFor: () => null,
            avatarTintFor: () => null,
          },
    useRosterCatchUp: (...args: Parameters<typeof real.useRosterCatchUp>) => {
      if (liveRoster.on) real.useRosterCatchUp(...args);
    },
    useChapterRoster: () => ({ data: page.roster }),
  };
});
// What the post wiring is handed, and hands back (#7370).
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
vi.mock("@repo/hooks", async (importOriginal) => {
  return {
    ...(await importOriginal<typeof import("@repo/hooks")>()),
    // The Important line reads the API; `important-line.spec.tsx` draws it.
    useImportantMessages: (channelId: string | null) => {
      page.importantFor = channelId;
      return page.important;
    },
    // Send later's hook schedules through the API (`scheduled.spec.tsx`).
    useComposerSendLater: () => ({ offline: false, schedule: async () => {} }),
    // Asking Frapp from a channel has its own spec (`ask-in-channel.spec`).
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
      stage: () => undefined,
      cancel: () => undefined,
    }),
    useRemindMe: () => vi.fn(),
    useChannelMembers: (_id: string, options?: { enabled?: boolean }) => {
      page.membersAsked = options?.enabled !== false;
      return { data: [{ user_id: "u1" }, { user_id: "u2" }] };
    },
    useConversationReaders: () => page.readers,
    useCategories: () => ({ data: [] }),
    useComposerHold: () => page.hold,
    useMyPermissions: () => ({ data: { permissions: page.permissions } }),
    useCurrentChapter: () => ({
      data: { enabled_modules: page.modules },
      fetchStatus: "idle",
      isError: false,
      refetch: vi.fn(),
    }),
    useSidebarPreferences: () => ({ pinnedIds: page.pinnedIds }),
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: page.pinToTop }),
    useLeaveChannel: () => ({ mutateAsync: page.leave }),
    // Today's rows the new menu gained (#7590): the GIF star's reads and the
    // three moderation forms' hooks, which a closed form still calls.
    useGifAvailability: () => ({ available: true, provider: "Klipy" }),
    useGifFavorites: () => ({ isStarred: (id: string) => id === "starred" }),
    useToggleMessageGifFavorite: () => ({ mutate: page.toggleGif }),
    // The chapter a member's card is read against: the card is its own spec's.
    useDirectory: () => ({}),
    useMemberByUserId: () => ({ data: undefined }),
    useTimeOutMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useLiftChatTimeout: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useMuteMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useUnmuteMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useBlockMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
  };
});
vi.mock("@/lib/providers/network-provider", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/providers/network-provider")
  >()),
  useNetwork: () => ({ isOffline: page.offline }),
}));
vi.mock("./forward-picker", () => ({
  // A stand-in that says it is open and picks where it is told to: what
  // the picker lists is its own spec's.
  ForwardPicker: ({
    open,
    onPick,
    onClose,
  }: {
    open: boolean;
    onPick: (to: { id: string; label: string; direct: boolean }) => void;
    onClose: () => void;
  }) =>
    open ? (
      <div data-testid="forward-picker">
        <button
          onClick={() => onPick({ id: "c1", label: "#general", direct: false })}
        >
          to here
        </button>
        <button
          onClick={() => onPick({ id: "c2", label: "#rides", direct: false })}
        >
          to rides
        </button>
        <button
          onClick={() => onPick({ id: "d1", label: "Maya Kim", direct: true })}
        >
          to maya
        </button>
        <button onClick={onClose}>close picker</button>
      </div>
    ) : null,
}));
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  useChannelAlbum: (_channelId: string, options?: { enabled?: boolean }) => {
    page.albumAsked.push(options?.enabled !== false);
    return { data: options?.enabled === false ? undefined : page.album };
  },
  useSetChannelAlbum: () => ({ mutate: page.keepAlbum, isPending: false }),
}));
vi.mock("./album-offer", () => ({
  MakeAlbumDialog: (props: NonNullable<typeof page.albumDialog>) => {
    page.albumDialog = props;
    return null;
  },
}));
/** What the conversation said of itself when it was last drawn. */
const sight = vi.hoisted(() => ({
  reads: true,
  inFront: true,
  connection: null as unknown,
}));
const saw = (seen: Partial<typeof sight>) => void Object.assign(sight, seen);
vi.mock("@repo/hooks/open-chat-transport", () => ({
  useReportOpenChatTransport: (connection: unknown) => {
    saw({ connection });
  },
}));
vi.mock("@/lib/providers/chapter-presence-provider", () => ({
  useChapterPresenceContext: () => ({
    isReady: presence.isReady,
    statusOf: () => presence.status,
    lineOf: () => null,
  }),
}));
vi.mock("@/lib/chat/viewer-id", () => ({
  useChatViewerId: () => page.viewer,
}));
vi.mock("@/lib/chat/use-chat-channel", () => ({
  useChatChannel: () => ({
    messages: page.messages,
    isLoading: page.loading,
    loadError: page.loadError,
    isReadingNewest: false,
    isCatchingUp: page.isCatchingUp,
    hasOlder: page.hasOlder,
    isLoadingOlder: false,
    olderError: false,
    loadOlder: page.loadOlder,
    loadNewer: vi.fn(async () => 0),
    connection: "connected",
    draft: page.draft,
    draftReady: page.draftReady,
    setDraft: page.setDraft,
    draftPicks: page.draftPicks,
    setDraftPicks: page.setDraftPicks,
    typingUsers: page.typingUsers,
    emitTyping: vi.fn(),
    send: page.send,
    sendGif: page.sendGif,
    edit: page.edit,
    delete: vi.fn(async () => undefined),
    react: page.react,
    unreact: page.unreact,
    retry: vi.fn(),
    discard: vi.fn(),
    retryUnconfirmed: page.retryUnconfirmed,
    setPinned: vi.fn(async () => undefined),
    act: page.act,
    closePoll: page.closePoll,
    closeCard: page.closeCard,
    scheduleFindTime: page.linkFindTime,
    trackEventCard: vi.fn(),
    flag: page.flag,
    removePreview: page.removePreview,
    sendPoll: page.sendPoll,
    sendFindTime: vi.fn(async () => ({ ok: true as const })),
    sendCard: page.sendCard,
    dispatchSlash: page.dispatchSlash,
    postEvent: vi.fn(async () => ({ ok: true })),
    postTask: vi.fn(async () => ({ ok: true })),
  }),
}));
vi.mock("../tasks/task-form", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  AskTaskPane: ({
    seed,
    onClose,
  }: {
    seed: { title: string };
    onClose: () => void;
  }) => (
    <>
      <PaneHeader compact title="Edit task" />
      <div data-testid="pane">
        changing {seed.title}
        <button onClick={onClose}>not this task</button>
      </div>
    </>
  ),
}));
vi.mock("../events/event-form", () => ({
  NewEventPane: (props: Record<string, unknown>) => {
    page.eventPane = props;
    return (
      <>
        <PaneHeader compact title="New event" />
        <div data-testid="pane">new event</div>
      </>
    );
  },
}));
vi.mock("@/lib/chat/use-thread-block-list", () => ({
  useThreadBlockList: (messages: ChatMessage[]) => ({
    thread: {
      rows: page.drawn
        ? messages.map((message) => ({ message, visibility: "visible" }))
        : [],
      heldCount: page.held,
    },
    blockList: page.blockList,
    blockState: {
      status: "ready",
      ids: new Set(page.blockedIds),
      unblocked: new Set(),
      cleared: new Set(),
    },
  }),
}));
vi.mock("../shell/shell-panel", () => ({
  useShellPanel: () => page.panel,
  useShellPanelView: () => null,
}));
vi.mock("./read-cursor", () => ({
  useReadCursor: (_channelId: string, inSight: boolean) => {
    saw({ reads: inSight });
    return { markRead: vi.fn(), markUnread: vi.fn() };
  },
  useOpenMark: () => page.mark,
  useReceipt: () => null,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts((said: unknown) =>
    page.toast(said),
  ),
}));
vi.mock("./report-dialog", () => ({
  ReportDialog: () => null,
  ReportOutsideDialog: ({ of }: { of: { channelId: string } | null }) =>
    of ? <div role="dialog" aria-label={`report ${of.channelId}`} /> : null,
}));
vi.mock("@repo/hooks/composer-mentions", () => ({
  useComposerMentions: () => page.mentions,
}));
// The scheduled line and Send later read the API; `scheduled.spec.tsx`
// covers them.
vi.mock("./scheduled", () => ({
  ScheduledLine: () => {
    page.scheduledLine = true;
    return null;
  },
}));
// What signing in left to settle reads the account's devices (its own spec).
vi.mock("./signed-in-card", () => ({
  SignedInCard: () => <div data-testid="signed-in-card" />,
}));
// Who has Frapp Intelligence, and what the row does, is `ask-from.spec.tsx`'s.
const askRow = vi.hoisted(() => ({
  shown: false,
  start: vi.fn<(kind: string, id: string) => void>(),
}));
vi.mock("../ask/ask-from", () => ({
  useAskAboutRow: (kind: string, id: string | null) =>
    askRow.shown && id
      ? { label: ASK_COPY.ask_here, onSelect: () => askRow.start(kind, id) }
      : null,
}));
// `@Frapp` in the composer; asking itself is `ask-in-channel.spec.tsx`'s.
const channelAsk = vi.hoisted(() => ({
  value: null as {
    busy: boolean;
    send: (asked: Record<string, unknown>) => void;
  } | null,
}));
vi.mock("../ask/ask-in-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ask/ask-in-channel")>()),
  useChannelAsk: () => channelAsk.value,
}));
vi.mock("./composer", () => ({
  // Kept so a test can play the composer: what the conversation does with
  // a send, a GIF and a drop is its own wiring.
  Composer: (props: Record<string, unknown>) => {
    page.composer = props;
    return null;
  },
}));
vi.mock("./composer-held", () => ({
  ComposerClosed: (props: { line: string }) => {
    page.closedLine = props.line;
    return null;
  },
  ComposerHeld: (props: { hold: ComposerHold }) => {
    page.heldBox = props;
    return null;
  },
}));
/** What the list was last drawn with. */
const drew = (seen: Partial<typeof page>) => void Object.assign(page, seen);
/** On, the list is the real one, for what the conversation checks about it. */
const liveList = vi.hoisted(() => ({ on: false }));
vi.mock("./timeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("./timeline")>();
  type Props = ComponentProps<typeof real.Timeline>;
  const StandIn = (props: Props) => {
    saw({ inFront: props.inFront });
    drew({
      openSuggestedTask: useContext(TaskBesideContext),
      kit: props.kit,
      movedIn: props.movedIn,
      // What a row of this timeline would read its `@` words against.
      chips: useMentionChips({ mentions: ["u2"] }),
      timeline: {
        landing: props.landing,
        jumping: !!props.jumping,
        follow: props.follow,
        hasOlder: props.hasOlder,
        albumOffer: props.albumOffer,
        heldCount: props.heldCount,
      },
    });
    return <div data-testid="timeline">{props.footer}</div>;
  };
  return {
    Timeline: (props: Props) =>
      liveList.on ? <real.Timeline {...props} /> : <StandIn {...props} />,
  };
});
vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  useChannelMeeting: (_channelId: string, options?: { enabled?: boolean }) => {
    page.meetingAsked.push(options?.enabled !== false);
    return options?.enabled === false ? null : page.meeting;
  },
  useMessageToAgenda: () => ({ add: vi.fn(), addingFrom: null }),
}));
vi.mock("./meeting-pane", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./meeting-pane")>()),
  MeetingPane: ({ eventId }: { eventId: string }) => (
    <div data-testid="pane">meeting {eventId}</div>
  ),
}));
vi.mock("./members-pane", () => ({
  MembersPane: () => <div data-testid="pane">members</div>,
  SharedMembersPane: () => <div data-testid="pane">people</div>,
}));
vi.mock("./thread-pane", () => ({
  ThreadPane: (props: {
    rootId: string;
    tools: unknown;
    seek?: string | null;
    onSought?: (id: string) => void;
  }) => {
    const frame = usePaneFrame();
    page.threadTools = props.tools;
    page.threadSeek = {
      seek: props.seek ?? null,
      onSought: props.onSought,
      onClose: frame?.onClose ?? undefined,
    };
    return <div data-testid="pane">thread {props.rootId}</div>;
  },
}));
vi.mock("./details-pane", () => ({
  DetailsPane: ({
    onSeeMembers,
    onSeeLinks,
    canLockDisplay,
    canSetBackground,
  }: {
    onSeeMembers: () => void;
    onSeeLinks: () => void;
    canLockDisplay?: boolean;
    canSetBackground?: boolean;
  }) => {
    page.detailsLook = { canLockDisplay, canSetBackground };
    return (
      <div data-testid="pane">
        details<button onClick={onSeeMembers}>see all</button>
        <button onClick={onSeeLinks}>see links</button>
      </div>
    );
  },
}));
// A channel's Links has its own spec (`links-pane.spec.tsx`).
vi.mock("./links-pane", () => ({
  LinksPane: ({ channelId }: { channelId: string }) => (
    <>
      <PaneHeader compact title="Links" />
      <div data-testid="pane">links {channelId}</div>
    </>
  ),
}));
// What the pinned pane was handed, for who may unpin (#7042).
const pinnedProps = vi.hoisted(() => ({
  last: null as null | { canManage: boolean; isAuditLog?: boolean },
}));
vi.mock("./pinned-pane", () => ({
  PinnedPane: ({
    onGo,
    canManage,
    isAuditLog,
  }: {
    onGo: (id: string) => void;
    canManage: boolean;
    isAuditLog?: boolean;
  }) => {
    pinnedProps.last = { canManage, isAuditLog };
    return (
      <div data-testid="pane">
        pinned<button onClick={() => onGo("m1")}>go</button>
      </div>
    );
  },
}));
vi.mock("./search-pane", () => ({
  SearchPane: ({
    onOpen,
  }: {
    onOpen: (hit: { channelId: string; messageId: string }) => void;
  }) => (
    <>
      <PaneHeader compact title="Found" />
      <div data-testid="pane">
        search
        <button onClick={() => onOpen({ channelId: "c1", messageId: "m1" })}>
          hit here
        </button>
        <button onClick={() => onOpen({ channelId: "c2", messageId: "m9" })}>
          hit elsewhere
        </button>
      </div>
    </>
  ),
}));

const CHANNEL: ChatChannel = { id: "c1", name: "general", type: "PUBLIC" };
const DIRECT: ChatChannel = {
  id: "d1",
  name: "",
  type: "DM",
  member_ids: ["u1", "u2"],
};
const GROUP: ChatChannel = {
  id: "g1",
  name: "",
  type: "GROUP_DM",
  member_ids: ["u1", "u2", "u3"],
};

/** One between chapters, as `useAllChannels` lists it. */
const between = (over: Parameters<typeof sharedConversationFixture>[1] = {}) =>
  ({
    ...sharedConversationFixture("p1", { name: "presidents", ...over }),
    council: sharedListFixture([]).councils[0]!,
  }) as ChatChannel;
const PRESIDENTS = between();
const ANNOUNCEMENTS = between({
  type: "COUNCIL_ANNOUNCEMENTS",
  job: null,
  name: "announcements",
  can_post: false,
});

function message(id: string): ChatMessage {
  return normalizeRow({
    id,
    channel_id: "c1",
    sender_id: "u2",
    content: `words of ${id}`,
    created_at: "2026-11-28T19:02:00Z",
  } as Parameters<typeof normalizeRow>[0]);
}

/** A form, whose card opens it. Any other message's pane closes by itself. */
const FORM: ChatMessage = {
  ...message("m1"),
  kind: "form",
  payload: {
    title: "Formal RSVP",
    questions: [{ id: "q1", type: "short_answer", title: "Your date" }],
  },
};
/** What `FORM`'s pane reads: that the member hasn't answered it. */
const unanswered = () =>
  withRoster(
    vi.fn(async () => ({ data: { response: null } })),
    "chapter",
  );

/** The header's pane symbols, in the order they are drawn. */
function symbols(): string[] {
  const names: string[] = [
    SIDE_PANE_WORDS.search,
    SIDE_PANE_WORDS.pinned,
    SIDE_PANE_WORDS.members,
  ];
  return screen
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? "")
    .filter((name) => names.includes(name) || name.startsWith("More for #"));
}

/**
 * What is drawn now, and how the page that holds it is asked to draw again: a
 * spec changes what `page` holds, or the address, under a page already open.
 */
let drawn: ReactNode = null;
const redraws = new Set<() => void>();
function Live() {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    redraws.add(redraw);
    return () => void redraws.delete(redraw);
  }, []);
  return drawn;
}

/** The address of the conversation drawn, with what `page.params` adds. */
function here(ui: ReactNode): string {
  const channel =
    isValidElement<{ channel?: ChatChannel }>(ui) && ui.props.channel;
  const params = new URLSearchParams(page.params);
  if (channel) params.set("channel", channel.id);
  const direct = channel && /DM$/.test(channel.type);
  return `${direct ? "/messages" : "/chat"}?${params}`;
}

/**
 * The conversation in the shell's own panes, at its address. Anything opened
 * over it says its address and nothing else.
 */
function render(
  ui: ReactElement,
  { wrapper }: { wrapper?: ComponentType<{ children: ReactNode }> } = {},
) {
  drawn = ui;
  let at = here(ui);
  const [root] = at.split("?");
  const id = new URLSearchParams(at.split("?")[1]).get("channel");
  const view = inShell({
    at,
    form: page.form,
    wrapper,
    draw: ({ address }) =>
      address.startsWith(root!) &&
      !address.includes("responses=") &&
      new URLSearchParams(address.split("?")[1]).get("channel") === id ? (
        <Live />
      ) : (
        <p data-testid="opened">{address}</p>
      ),
  });
  return {
    container: view.container,
    unmount: view.unmount,
    /** The same, or another, over what `page` holds now. */
    rerender: (next: ReactNode) => {
      drawn = next;
      act(() => {
        if (here(next) !== at) setAddress((at = here(next)));
        redraws.forEach((redraw) => redraw());
      });
    },
  };
}
const address = () => `${window.location.pathname}${window.location.search}`;
/** What was opened from the conversation, and where it stands. */
const opened = () => {
  const over = screen.queryByTestId("opened");
  return over && { at: over.textContent, spot: spotOf(over) };
};

const pane = () =>
  screen
    .queryAllByTestId("pane")
    .find((each) => !each.closest('[class~="fr:hidden"]'))?.textContent ?? null;
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
/** Picks one top-level row of a message's menu. */
const pickRow = (label: string, on: ChatMessage = message("m1")) =>
  act(() =>
    (page.kit as RowKit)
      .menuOf(on)
      .flatMap((entry) => (entry === "separator" ? [] : [entry]))
      .find((entry) => entry.label === label)!.onSelect!(),
  );

/**
 * The open menu's rows and the lines between them, a row with a second line
 * (Notifications, what it is set to now) by its name alone.
 */
const menuEntries = (menu: HTMLElement = screen.getByRole("menu")) =>
  [...menu.querySelectorAll('[role^="menuitem"], [role="separator"]')].map(
    (row) => {
      if (row.getAttribute("role") === "separator") return "—";
      const words = row.textContent ?? "";
      return words.startsWith(CHANNEL_NOTIFICATIONS_LABEL)
        ? CHANNEL_NOTIFICATIONS_LABEL
        : words;
    },
  );

/**
 * A channel's details from its header's ⋯ (#7899): Channel details, or Edit
 * channel for whoever manages channels.
 */
const openChannelDetails = async (heading = "# general") => {
  await press(moreLabel(heading));
  const row =
    screen.queryByRole("menuitem", { name: CHANNEL_DETAILS_LABEL }) ??
    screen.getByRole("menuitem", { name: EDIT_CHANNEL_LABEL });
  await userEvent.click(row);
};

beforeEach(() => {
  askRow.shown = false;
  channelAsk.value = null;
  page.hold = null;
  page.heldBox = null;
  page.closedLine = null;
  page.composer = null;
  page.detailsLook = null;
  page.blockedIds = [];
  page.held = 0;
  page.blockList = {
    status: "ready",
    retry: vi.fn(),
    isRetrying: false,
    isPaused: false,
  };
  page.background = undefined;
  page.important = {
    total: 0,
    next: null,
    markSeen: vi.fn(),
    reportVisible: vi.fn(),
    dismiss: vi.fn(),
  };
  page.flag.mockClear();
  page.removePreview.mockClear();
  page.setDraft.mockClear();
  page.draft = "hi";
  page.viewer = "u1";
  page.toggleGif.mockClear();
  page.typingUsers = [];
  page.meeting = null;
  page.meetingAsked = [];
  page.house = undefined;
  page.houseAsked = [];
  page.movedIn = undefined;
  page.album = undefined;
  page.albumAsked = [];
  page.keepAlbum = vi.fn();
  page.albumDialog = null;
  page.react.mockClear();
  page.unreact.mockClear();
  page.closePoll.mockClear();
  page.closeCard.mockClear();
  page.linkFindTime.mockClear();
  page.eventPane = null;
  page.modules = {};
  page.sendPoll.mockClear();
  page.sendCard.mockClear();
  forgetCreateDrafts();
  page.params = new URLSearchParams();
  page.send = vi.fn<(text: string, opts?: unknown) => Promise<void>>(
    async () => undefined,
  );
  page.toast = vi.fn();
  page.leave.mockReset();
  page.rename = vi.fn();
  page.setLevel = vi.fn();
  page.pinToTop = vi.fn();
  page.pinnedIds = new Set();
  page.markRead = vi.fn();
  page.unread = [];
  page.form = "wide";
  page.permissions = [];
  page.isCouncil = false;
  page.people = { data: { people: [], chapters: [] }, fetchStatus: "idle" };
  page.around = null;
  page.scheduledLine = false;
  page.messages = [message("m1"), message("m2")];
  page.hasOlder = false;
  page.loadError = null;
  page.isCatchingUp = false;
  page.loadOlder = vi.fn(async () => "start");
  page.drawn = true;
  page.mark = null;
  page.kit = null;
  page.threadTools = null;
  page.threadSeek = undefined;
  page.act = vi.fn(async () => undefined);
  page.timeline = null;
  page.composer = null;
  page.dispatchSlash = vi.fn(async (): Promise<DispatchResult> => ({
    ok: true,
  }));
  page.channels = [];
  page.forward = vi.fn(async () => ({}));
  page.offline = false;
  page.setQueryData = vi.fn();
  // Nothing waits from the spec before.
  receiveStagedForward("none", () => {})();
  receiveStagedCard("none", () => {})();
  document.cookie = "frapp_chat_members_hidden=0; Path=/";
  presence.isReady = true;
  presence.status = "online";
});
afterEach(() => {
  cleanup();
  liveList.on = false;
});

const ROSTER = [{ user_id: "u2", display_name: "Maya Kim", avatar_url: null }];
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

describe("someone who joined after the roster loaded (#8288)", () => {
  const by = (id: string, sender: string): ChatMessage => ({
    ...message(id),
    sender_id: sender,
  });
  const nameAbove = (id: string) => {
    const kit = page.kit as { authorOf: (m: ChatMessage) => { name: string } };
    return kit.authorOf(
      (page.messages as ChatMessage[]).find((each) => each.id === id)!,
    ).name;
  };
  beforeEach(() => {
    liveRoster.on = true;
  });
  afterEach(() => {
    liveRoster.on = false;
  });

  it("is named above their message a moment after they post", async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce({ data: ROSTER, error: null })
      .mockResolvedValue({ data: [...ROSTER, JOINED], error: null });
    const { rerender } = render(<Conversation channel={CHANNEL} />, {
      wrapper: withRoster(get, "ch-joined"),
    });
    await waitFor(() => expect(nameAbove("m1")).toBe("Maya Kim"));
    expect(get).toHaveBeenCalledTimes(1);

    page.messages = [...page.messages, by("m3", "new-joiner")];
    rerender(<Conversation channel={CHANNEL} />);
    await waitFor(() => expect(nameAbove("m3")).toBe("Alex Kim"));
    expect(get).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["removed", []],
    ["removed and blocked", ["gone-member"]],
  ])(
    "re-reads the roster once for a %s member, however busy the channel is",
    async (_who, blocked: string[]) => {
      page.blockedIds = blocked;
      const get = vi.fn().mockResolvedValue({ data: ROSTER, error: null });
      page.messages = [message("m1"), by("m2", "gone-member")];
      const { rerender } = render(<Conversation channel={CHANNEL} />, {
        wrapper: withRoster(get, `ch-busy-${blocked.length}`),
      });
      await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
      for (let n = 3; n < 15; n += 1) {
        page.messages = [
          ...page.messages,
          by(`m${n}`, n % 2 ? "gone-member" : "u2"),
        ];
        rerender(<Conversation channel={CHANNEL} />);
        await act(() => new Promise((resolve) => setTimeout(resolve, 2)));
      }
      expect(get).toHaveBeenCalledTimes(2);
    },
  );
});

describe("the block list line (#7870)", () => {
  it("says why new messages are held while the list can't load, and retries", async () => {
    page.held = 2;
    page.blockList = { ...page.blockList, status: "unavailable" };
    render(<Conversation channel={CHANNEL} />);
    const line = screen.getByText(/Couldn't load your block list/);
    expect(line.closest(".ui-message-notice-frame")).toHaveTextContent(
      "2 new messages are held until it loads",
    );
    // The line says the count, so the timeline doesn't say it again.
    expect(page.timeline?.heldCount).toBe(0);
    await userEvent.click(
      screen.getByRole("button", { name: CONTROL_WORDS.retry }),
    );
    expect(page.blockList.retry).toHaveBeenCalled();
  });

  it("waits for the network instead of offering Retry while offline", () => {
    page.blockList = {
      ...page.blockList,
      status: "unavailable",
      isPaused: true,
    };
    render(<Conversation channel={CHANNEL} />);
    expect(
      screen.getByText(BLOCK_LIST_WAITING_FOR_NETWORK, { exact: false }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: CONTROL_WORDS.retry }),
    ).toBeNull();
  });

  it("says nothing once the list is read, and the timeline keeps its count", () => {
    page.held = 1;
    render(<Conversation channel={CHANNEL} />);
    expect(document.querySelector(".ui-message-notice-frame")).toBeNull();
    expect(page.timeline?.heldCount).toBe(1);
  });
});

describe("the conversation's header (R6Chat, R6DMs)", () => {
  it("draws a channel's symbols in the board's order: Search, Pinned, Members, the three dots", () => {
    render(<Conversation channel={CHANNEL} />);
    expect(symbols()).toEqual([
      SIDE_PANE_WORDS.search,
      SIDE_PANE_WORDS.pinned,
      SIDE_PANE_WORDS.members,
      moreLabel("# general"),
    ]);
  });

  it("says what signing in left to settle in a channel, never in a direct conversation", () => {
    render(<Conversation channel={CHANNEL} />);
    expect(screen.getByTestId("signed-in-card")).toBeInTheDocument();
    cleanup();
    render(<Conversation channel={DIRECT} />);
    expect(screen.queryByTestId("signed-in-card")).toBeNull();
  });

  it("dims the other person's face in a direct conversation and says the word, never while presence loads (#6680)", () => {
    presence.status = "offline";
    presence.isReady = false;
    render(<Conversation channel={DIRECT} />);
    expect(
      screen.getByRole("button", { name: "Maya Kim" }),
    ).toBeInTheDocument();
    cleanup();
    presence.isReady = true;
    render(<Conversation channel={DIRECT} />);
    expect(
      screen.getByRole("button", { name: "Maya Kim, Offline" }),
    ).toBeInTheDocument();
  });

  it("opens the other person's card from their name", async () => {
    render(<Conversation channel={DIRECT} />);
    await press("Maya Kim");
    expect(readBox()).toMatchObject({ kind: "person", userId: "u2" });
    closeBox();
  });

  it("gives a direct conversation Search and its own three dots, a menu (R6DMs, R15Messages)", () => {
    render(<Conversation channel={DIRECT} />);
    expect(symbols()).toEqual([SIDE_PANE_WORDS.search]);
    expect(
      screen.getByRole("button", { name: CONVERSATION_MENU_WORDS.more }),
    ).toBeInTheDocument();
    cleanup();
    render(<Conversation channel={GROUP} />);
    expect(symbols()).toEqual([SIDE_PANE_WORDS.search]);
  });
});

describe("a channel between chapters", () => {
  it("reads its people for its names, and says who is in it, with nothing to pin", () => {
    render(<Conversation channel={PRESIDENTS} />);
    expect(page.peopleOf).toBe("p1");
    expect(page.membersAsked).toBe(false);
    expect(
      screen.getByText("17 presidents, 2 council officers"),
    ).toBeInTheDocument();
    expect(symbols()).toEqual([
      SIDE_PANE_WORDS.search,
      SIDE_PANE_WORDS.members,
      moreLabel("# presidents"),
    ]);
    expect(pane()).toBe("people");
  });

  it("draws its first rows with their chapters, and doesn't wait for a read that failed", () => {
    const reading = { failureCount: 0, fetchStatus: "fetching" };
    page.people = reading;
    const { rerender } = render(<Conversation channel={PRESIDENTS} />);
    expect(screen.queryByTestId("timeline")).toBeNull();
    page.people = { ...reading, failureCount: 1 };
    rerender(<Conversation channel={PRESIDENTS} />);
    expect(screen.getByTestId("timeline")).toBeInTheDocument();
    // Read again, it never takes the rows away.
    page.people = reading;
    rerender(<Conversation channel={PRESIDENTS} />);
    expect(screen.getByTestId("timeline")).toBeInTheDocument();
  });

  it("leaves out what only a chapter's own channel has", () => {
    askRow.shown = true;
    channelAsk.value = { busy: false, send: vi.fn() };
    page.modules = { events: true, tasks: true };
    page.permissions = ["*"];
    render(<Conversation channel={PRESIDENTS} />);
    expect(screen.queryByTestId("signed-in-card")).toBeNull();
    expect(page.scheduledLine).toBe(false);
    expect(page.importantFor).toBeNull();
    expect(page.backgroundFor).toBeNull();
    expect(page.meetingAsked).not.toContain(true);
    expect(page.albumAsked).not.toContain(true);
    expect(page.composer).toMatchObject({
      ask: null,
      slash: null,
      sendLater: null,
    });
    const { context } = page.composer!.create as ComposerCreate;
    expect(context.forms.map((form) => form.command)).toEqual(["poll"]);
  });

  it("keeps its ⋯ to how it notifies and its link, for whoever manages channels too", async () => {
    page.permissions = ["*"];
    askRow.shown = true;
    render(<Conversation channel={PRESIDENTS} />);
    await press(moreLabel("# presidents"));
    expect(menuEntries().filter((entry) => entry !== "—")).toEqual([
      CHANNEL_NOTIFICATIONS_LABEL,
      COPY_CHANNEL_LINK_LABEL,
    ]);
  });

  it("lets who may remove a message come from the channel, not the member's own chapter", () => {
    const rows = (channel: ChatChannel) => {
      cleanup();
      render(<Conversation channel={channel} />);
      return JSON.stringify((page.kit as RowKit).menuOf(message("m1")));
    };
    page.permissions = ["*"];
    expect(rows(PRESIDENTS)).not.toContain(MESSAGE_MENU_WORDS.delete);
    page.permissions = [];
    expect(rows(between({ can_remove: true }))).toContain(
      MESSAGE_MENU_WORDS.delete,
    );
  });

  it("lets a chapter react to what its council announces, not write, there and in a thread", () => {
    page.params = new URLSearchParams("thread=m1");
    render(<Conversation channel={ANNOUNCEMENTS} />);
    expect(page.composer).toBeNull();
    expect(page.closedLine).toBe(BETWEEN_WORDS.onlyCouncil);
    expect(page.kit).toMatchObject({ canReply: false, canReact: true });
    expect(page.threadTools).toMatchObject({
      canReply: false,
      canReact: true,
      held: null,
      closedLine: BETWEEN_WORDS.onlyCouncil,
    });
  });

  it("gives a job's channel its composer back the moment a stop ends", () => {
    page.params = new URLSearchParams("thread=m1");
    render(<Conversation channel={between({ can_post: false })} />);
    expect(page.composer).not.toBeNull();
    expect(page.closedLine).toBeNull();
    expect(page.threadTools).toMatchObject({
      canReply: true,
      closedLine: null,
    });
  });

  it("puts the box in the composer's place for someone Frapp stopped", () => {
    page.hold = {
      kind: "stop",
      title: BETWEEN_WORDS.stopped,
      detail: null,
      label: BETWEEN_WORDS.stopped,
      endsAt: null,
    };
    page.params = new URLSearchParams("thread=m1");
    render(<Conversation channel={between({ can_post: false })} />);
    expect(page.composer).toBeNull();
    expect(page.heldBox?.hold.kind).toBe("stop");
    expect(page.kit).toMatchObject({ canReact: false });
    expect(page.threadTools).toMatchObject({
      canReply: false,
      canReact: false,
      held: page.hold,
    });
    // Nobody in a chapter posts in the announcements, stopped or not.
    cleanup();
    page.heldBox = null;
    render(<Conversation channel={ANNOUNCEMENTS} />);
    expect(page.heldBox).toBeNull();
    // The council does.
    cleanup();
    page.isCouncil = true;
    render(<Conversation channel={ANNOUNCEMENTS} />);
    expect(page.heldBox).not.toBeNull();
  });
});

describe("a conversation with someone at another chapter", () => {
  const KAI = outsideRow("d-kai") as ChatChannel;
  const card = () => {
    const box = readBox();
    return box?.kind === "person" && `${box.userId} of ${box.chapterId}`;
  };
  afterEach(closeBox);

  it("says who they are and their chapter, never whether they are online", () => {
    render(<Conversation channel={KAI} />);
    expect(
      screen.getByRole("heading", { name: "Kai Reyes" }),
    ).toBeInTheDocument();
    expect(screen.getByText("President, Delta Nu Rho")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Online|Offline/ })).toBeNull();
    expect(symbols()).toEqual([SIDE_PANE_WORDS.search]);
    expect(page.membersAsked).toBe(false);
  });

  it("opens their card from their name over it, and nothing once it has closed", async () => {
    const { unmount } = render(<Conversation channel={KAI} />);
    await press("Kai Reyes");
    expect(card()).toBe("kai of delta");
    unmount();
    page.composer = null;
    render(
      <Conversation
        channel={
          outsideRow("d-kai", {
            closed: "gone",
            can_post: false,
          }) as ChatChannel
        }
      />,
    );
    expect(screen.queryByRole("button", { name: "Kai Reyes" })).toBeNull();
    expect(page.composer).toBeNull();
    expect(page.closedLine).toBe(BETWEEN_WORDS.closed);
    expect(page.kit).toMatchObject({ canReply: false, canReact: false });
  });

  it("opens their card from their name beside a message", () => {
    page.around = {
      type: "SHARED_DM",
      viewerId: "u1",
      personById: new Map([["kai", { here: true, chapter_id: "delta" }]]),
    };
    page.messages = [message("m1")];
    render(<Conversation channel={KAI} />);
    const name = screen.getByRole("button", { name: "Kai Reyes" });
    act(() => (page.kit as RowKit).openProfile!("kai", name));
    expect(card()).toBe("kai of delta");
  });

  it("takes text alone until they write back, then what any conversation between chapters does", () => {
    const { rerender } = render(
      <Conversation
        channel={outsideRow("d-kai", { texts_left: 2 }) as ChatChannel}
      />,
    );
    expect(page.composer).toMatchObject({
      placeholder: COMPOSER_WORDS.personPlaceholder("Kai Reyes"),
      uploadTo: null,
      dropZone: undefined,
      onSendGif: undefined,
      create: undefined,
      card: { onStageGif: undefined },
    });
    rerender(<Conversation channel={KAI} />);
    expect(page.composer).toMatchObject({
      uploadTo: "d-kai",
      dropZone: expect.anything(),
      onSendGif: expect.any(Function),
      card: { onStageGif: expect.any(Function) },
      ask: null,
      slash: null,
      sendLater: null,
    });
    const { context } = page.composer!.create as ComposerCreate;
    expect(context.forms.map((form) => form.command)).toEqual(["poll"]);
  });

  it("draws nobody typing, there or in a council's channel", () => {
    page.typingUsers = ["u2"];
    for (const channel of [KAI, PRESIDENTS]) {
      const { container, unmount } = render(<Conversation channel={channel} />);
      expect(container.querySelector(".ui-typing-row-row")).toBeNull();
      unmount();
    }
  });

  it("waits for its people, as each message says who wrote it", () => {
    page.people = { failureCount: 0, fetchStatus: "fetching" };
    render(<Conversation channel={KAI} />);
    expect(screen.queryByTestId("timeline")).toBeNull();
  });

  it("is hidden or reported from its ⋯", async () => {
    render(<Conversation channel={KAI} />);
    await press(CONVERSATION_MENU_WORDS.more);
    expect(menuEntries()).toEqual([
      CHANNEL_NOTIFICATIONS_LABEL,
      COPY_CHANNEL_LINK_LABEL,
      "—",
      HIDE_CONVERSATION_LABEL,
      "—",
      BETWEEN_WORDS.report,
    ]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: BETWEEN_WORDS.report }),
    );
    expect(
      screen.getByRole("dialog", { name: "report d-kai" }),
    ).toBeInTheDocument();
  });
});

describe("a group between chapters", () => {
  const group = (over: Parameters<typeof groupRow>[1] = {}) =>
    groupRow("sg", over) as ChatChannel;
  const more = async () => {
    await press(CONVERSATION_MENU_WORDS.more);
    return menuEntries();
  };

  it("is called by its name, or by its people's own", () => {
    const { rerender } = render(<Conversation channel={group()} />);
    expect(
      screen.getByRole("heading", { name: "Kai Reyes, Reid Miller" }),
    ).toBeInTheDocument();
    rerender(<Conversation channel={group({ name: "Mixer plan" })} />);
    expect(
      screen.getByRole("heading", { name: "Mixer plan" }),
    ).toBeInTheDocument();
    expect(page.composer).toMatchObject({
      placeholder: COMPOSER_WORDS.personPlaceholder("Mixer plan"),
      ask: null,
      slash: null,
      sendLater: null,
    });
    // It opens on its messages, and has no threads.
    expect(pane()).toBeNull();
    expect((page.kit as RowKit).openThread).toBeNull();
  });

  it("lists its name, people, notifications and link, then Leave, and opens its people", async () => {
    render(<Conversation channel={group()} />);
    expect(await more()).toEqual([
      CONVERSATION_MENU_WORDS.name,
      CONVERSATION_MENU_WORDS.people,
      CHANNEL_NOTIFICATIONS_LABEL,
      COPY_CHANNEL_LINK_LABEL,
      "—",
      CONVERSATION_MENU_WORDS.leave,
    ]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: CONVERSATION_MENU_WORDS.people }),
    );
    expect(pane()).toBe("people");
  });

  it("takes text alone, and no name, until another chapter writes", async () => {
    render(<Conversation channel={group({ texts_left: 3 })} />);
    expect(page.composer).toMatchObject({
      uploadTo: null,
      dropZone: undefined,
      onSendGif: undefined,
      create: undefined,
    });
    expect(await more()).not.toContain(CONVERSATION_MENU_WORDS.name);
  });

  it("can be read and left once everyone else has", async () => {
    render(
      <Conversation
        channel={group({
          people: [],
          member_ids: [],
          closed: "gone",
          can_post: false,
        })}
      />,
    );
    expect(page.composer).toBeNull();
    expect(page.closedLine).toBe(BETWEEN_WORDS.closed);
    const rows = await more();
    expect(rows).not.toContain(CONVERSATION_MENU_WORDS.name);
    expect(rows.at(-1)).toBe(CONVERSATION_MENU_WORDS.leave);
  });

  it("asks before it is left, as nobody can be added back", async () => {
    page.leave.mockRejectedValue({ statusCode: 500 });
    render(<Conversation channel={group()} />);
    await more();
    await userEvent.click(
      screen.getByRole("menuitem", { name: CONVERSATION_MENU_WORDS.leave }),
    );
    const dialog = screen.getByRole("dialog", {
      name: CONVERSATION_MENU_WORDS.leaveTitle,
    });
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: CONVERSATION_MENU_WORDS.leave,
      }),
    );
    expect(page.leave).toHaveBeenCalledExactlyOnceWith("sg");
    expect(page.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: CONVERSATION_MENU_WORDS.leaveFailed }),
    );
  });

  it.each([
    ["a group", group()],
    ["a direct conversation", outsideRow("d-kai") as ChatChannel],
  ])(
    "offers whoever manages their own chapter's channels no Delete on another's message in %s",
    (_what, channel) => {
      page.permissions = ["*"];
      render(<Conversation channel={channel} />);
      expect(
        JSON.stringify((page.kit as RowKit).menuOf(message("m1"))),
      ).not.toContain(MESSAGE_MENU_WORDS.delete);
    },
  );
});

describe("a channel's three dots (#7899)", () => {
  const open = async () => {
    await press(moreLabel("# general"));
    return screen.getByRole("menu");
  };
  // The header has a Pinned symbol, so its ⋯ has no Pinned messages row;
  // New channel belongs to the list, not one channel.
  const MEMBER_ROWS = [
    CHANNEL_DETAILS_LABEL,
    CHANNEL_NOTIFICATIONS_LABEL,
    CONVERSATION_MENU_WORDS.pinToTop,
    COPY_CHANNEL_LINK_LABEL,
  ];

  it("is a menu, not a button to Details: a member's rows, in the shared order", async () => {
    page.permissions = [];
    render(<Conversation channel={CHANNEL} />);
    expect(menuEntries(await open())).toEqual(MEMBER_ROWS);
  });

  it("opens the channel's photo album, for a member of a locked channel too (#6438)", async () => {
    page.permissions = [];
    render(
      <Conversation
        channel={{ ...CHANNEL, type: "PRIVATE", photo_album_id: "al1" }}
      />,
    );
    const menu = await open();
    expect(menuEntries(menu)).toEqual([
      ...MEMBER_ROWS.slice(0, 2),
      CHANNEL_ALBUM_WORDS.open,
      ...MEMBER_ROWS.slice(2),
    ]);
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: CHANNEL_ALBUM_WORDS.open }),
    );
    expect(opened()?.at).toBe("/photos?album=al1");
  });

  it("starts with Ask Frapp Intelligence for a member who has it, about this channel (#8548)", async () => {
    askRow.shown = true;
    page.permissions = [];
    render(<Conversation channel={CHANNEL} />);
    const menu = await open();
    expect(menuEntries(menu)).toEqual([ASK_COPY.ask_here, "—", ...MEMBER_ROWS]);
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: ASK_COPY.ask_here }),
    );
    expect(askRow.start).toHaveBeenCalledWith("channel", "c1");
  });

  it("gives a chair who may make channels but not manage them a member's rows", async () => {
    page.permissions = ["channels:create", "messages:pin"];
    render(<Conversation channel={CHANNEL} />);
    expect(menuEntries(await open())).toEqual(MEMBER_ROWS);
  });

  it("gives whoever manages channels Edit channel first, and Delete last behind a line", async () => {
    page.permissions = ["channels:create", "channels:manage"];
    page.unread = [{ channel_id: "c1", unread_count: 1, mention_count: 0 }];
    render(<Conversation channel={CHANNEL} />);
    const menu = await open();
    expect(menuEntries(menu)).toEqual([
      EDIT_CHANNEL_LABEL,
      CHANNEL_NOTIFICATIONS_LABEL,
      MARK_AS_READ_LABEL,
      CONVERSATION_MENU_WORDS.pinToTop,
      COPY_CHANNEL_LINK_LABEL,
      "—",
      DELETE_CHANNEL_LABEL,
    ]);
    // Delete asks first.
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: DELETE_CHANNEL_LABEL }),
    );
    expect(
      screen.getByRole("dialog", { name: "delete general" }),
    ).toBeInTheDocument();
  });

  it("opens the details from Channel details and from Edit channel", async () => {
    render(<Conversation channel={CHANNEL} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CHANNEL_DETAILS_LABEL,
      }),
    );
    expect(pane()).toContain("details");
    cleanup();
    page.permissions = ["channels:manage"];
    render(<Conversation channel={CHANNEL} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", { name: EDIT_CHANNEL_LABEL }),
    );
    expect(pane()).toContain("details");
  });

  it("pins the channel to the top of the member's list", async () => {
    render(<Conversation channel={CHANNEL} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.pinToTop,
      }),
    );
    expect(page.pinToTop).toHaveBeenCalledWith({
      channelId: "c1",
      pinned: true,
    });
  });

  it("offers the levels and Mute for a while under Notifications", async () => {
    const user = userEvent.setup();
    render(<Conversation channel={CHANNEL} />);
    within(await open())
      .getByRole("menuitem", { name: /Notifications/ })
      .focus();
    await user.keyboard("{ArrowRight}");
    expect(
      await screen.findByRole("menuitemcheckbox", { name: /Every message/ }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("menuitem", { name: MUTE_FOR_A_WHILE_LABEL }),
    ).toBeInTheDocument();
  });
});

// The sidebar's menus and an old link to one channel's settings open a pane by
// its address (#6450, #7833, #7899).
describe("a pane the address names", () => {
  const at = (query: string, channel: ChatChannel = CHANNEL) => {
    page.params = new URLSearchParams(query);
    render(<Conversation channel={channel} />);
  };

  it("opens a channel's details and pinned messages", async () => {
    at("pane=details");
    expect(pane()).toContain("details");
    act(() => setAddress("/chat?channel=c1&pane=pinned"));
    expect(pane()).toContain("pinned");
  });

  it("hands the audit log's pinned list who may unpin, so an officer still can (#7042)", () => {
    page.permissions = ["channels:manage"];
    at("pane=pinned", { ...CHANNEL, is_audit_log: true });
    expect(pinnedProps.last).toEqual({ canManage: true, isAuditLog: true });
  });

  it("opens who is in a channel between chapters, and no details or pins there", () => {
    page.form = "narrow";
    at("pane=details", PRESIDENTS);
    expect(pane()).toBeNull();
    act(() => setAddress("/chat?channel=p1&pane=pinned"));
    expect(pane()).toBeNull();
    act(() => setAddress("/chat?channel=p1&pane=members"));
    expect(pane()).toBe("people");
  });

  it("opens no details in a direct conversation, and takes the pane off", async () => {
    at("pane=details", DIRECT);
    expect(pane()).toBeNull();
    await waitFor(() => expect(address()).toBe("/messages?channel=d1"));
  });

  it("leaves Members open for one it doesn't know", () => {
    at("pane=nope");
    expect(pane()).toBe("members");
  });
});

describe("a direct conversation's three dots (R15Messages)", () => {
  const open = async () => {
    await press(CONVERSATION_MENU_WORDS.more);
    return screen.getByRole("menu");
  };
  const rows = (menu: HTMLElement) =>
    within(menu)
      .getAllByRole("menuitem")
      .map((row) => row.textContent);

  it("lists a group's name, people, notifications, pins and place in the list, then Leave last behind a line (#7899)", async () => {
    render(<Conversation channel={GROUP} />);
    const menu = await open();
    expect(menuEntries(menu)).toEqual([
      CONVERSATION_MENU_WORDS.name,
      CONVERSATION_MENU_WORDS.people,
      CHANNEL_NOTIFICATIONS_LABEL,
      CONVERSATION_MENU_WORDS.pinnedMessages,
      CONVERSATION_MENU_WORDS.pinToTop,
      COPY_CHANNEL_LINK_LABEL,
      "—",
      CONVERSATION_MENU_WORDS.leave,
    ]);
    // What it is set to now, under the row's name.
    expect(
      within(menu).getByRole("menuitem", { name: /Notifications/ }),
    ).toHaveTextContent("Every message");
  });

  it("has no Ask Frapp Intelligence, and names no one in a question asked there (#8548)", async () => {
    askRow.shown = true;
    const send = vi.fn();
    channelAsk.value = { busy: false, send };
    render(<Conversation channel={DIRECT} />);
    expect(rows(await open())).not.toContain(ASK_COPY.ask_here);
    const ask = page.composer!.ask as { send: (question: string) => void };
    ask.send("When is formal?");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        channelName: null,
        question: "When is formal?",
      }),
    );
    cleanup();
    render(<Conversation channel={CHANNEL} />);
    (page.composer!.ask as typeof ask).send("When is formal?");
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ channelName: "general" }),
    );
  });

  it("offers Mark as read while it is unread", async () => {
    page.unread = [{ channel_id: "g1", unread_count: 3, mention_count: 0 }];
    render(<Conversation channel={GROUP} />);
    const menu = await open();
    expect(menuEntries(menu)).toContain(MARK_AS_READ_LABEL);
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: MARK_AS_READ_LABEL }),
    );
    expect(page.markRead).toHaveBeenCalledWith("g1");
  });

  it("offers Mute for a while under Notifications, a one-to-one's and a group's (#7899)", async () => {
    for (const channel of [DIRECT, GROUP]) {
      const user = userEvent.setup();
      render(<Conversation channel={channel} />);
      const menu = await open();
      within(menu)
        .getByRole("menuitem", { name: /Notifications/ })
        .focus();
      await user.keyboard("{ArrowRight}");
      expect(
        await screen.findByRole("menuitem", { name: MUTE_FOR_A_WHILE_LABEL }),
      ).toBeInTheDocument();
      cleanup();
    }
  });

  it("names a group from its first row, the field empty for a group named for its people (#7220)", async () => {
    render(<Conversation channel={{ ...GROUP, name: "group-dm-1" }} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.name,
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: CONVERSATION_MENU_WORDS.nameTitle,
    });
    const field = within(dialog).getByRole("textbox", {
      name: CONVERSATION_MENU_WORDS.nameField,
    });
    expect(field).toHaveValue("");
    // A group with no name of its own has none to remove.
    expect(
      within(dialog).queryByRole("button", {
        name: CONVERSATION_MENU_WORDS.nameRemove,
      }),
    ).toBeNull();
    await userEvent.type(field, "  Formal crew ");
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: CONVERSATION_MENU_WORDS.nameSave,
      }),
    );
    expect(page.rename).toHaveBeenCalledWith(
      { id: "g1", name: "Formal crew" },
      expect.anything(),
    );
  });

  it("takes a group's name off, and says a refusal as a sentence", async () => {
    render(<Conversation channel={{ ...GROUP, name: "Formal crew" }} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.name,
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("textbox")).toHaveValue("Formal crew");
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: CONVERSATION_MENU_WORDS.nameRemove,
      }),
    );
    expect(page.rename).toHaveBeenCalledWith(
      { id: "g1", name: null },
      expect.anything(),
    );
    const sent = page.rename.mock.calls[0]![1] as {
      onError: (error: unknown) => void;
    };
    act(() => sent.onError({ statusCode: 403 }));
    expect(
      within(dialog).getByText(CONVERSATION_MENU_WORDS.nameLeft),
    ).toBeInTheDocument();
  });

  it("opens the people and the pinned list beside the conversation", async () => {
    render(<Conversation channel={GROUP} />);
    expect(pane()).toBeNull();
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.people,
      }),
    );
    expect(pane()).toBe("members");
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.pinnedMessages,
      }),
    );
    expect(pane()).toContain("pinned");
  });

  it("pins it to the top of the member's list, and offers to unpin one that is", async () => {
    render(<Conversation channel={GROUP} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.pinToTop,
      }),
    );
    expect(page.pinToTop).toHaveBeenCalledWith({
      channelId: "g1",
      pinned: true,
    });
    cleanup();
    page.pinnedIds = new Set(["g1"]);
    render(<Conversation channel={GROUP} />);
    expect(rows(await open())).toContain(CONVERSATION_MENU_WORDS.unpinFromTop);
  });

  it("picks how it notifies from the list beside the row", async () => {
    const user = userEvent.setup();
    render(<Conversation channel={GROUP} />);
    const menu = await open();
    // A submenu is driven by the keyboard: jsdom's click doesn't select in one.
    within(menu)
      .getByRole("menuitem", { name: /Notifications/ })
      .focus();
    await user.keyboard("{ArrowRight}");
    const mute = await screen.findByRole("menuitemcheckbox", { name: "Mute" });
    expect(
      screen.getByRole("menuitemcheckbox", { name: /Every message/ }),
    ).toHaveAttribute("aria-checked", "true");
    mute.focus();
    await user.keyboard("{Enter}");
    expect(page.setLevel).toHaveBeenCalledWith(
      { channelId: "g1", level: "off" },
      expect.anything(),
    );
  });

  it("asks before leaving a group, then leaves and shows Messages' list", async () => {
    render(<Conversation channel={GROUP} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.leave,
      }),
    );
    expect(page.leave).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", {
      name: CONVERSATION_MENU_WORDS.leaveTitle,
    });
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: CONVERSATION_MENU_WORDS.leave,
      }),
    );
    expect(page.leave).toHaveBeenCalledExactlyOnceWith("g1");
    expect(address()).toBe("/messages");
  });

  it("says in its own words when a group couldn't be left or a one-to-one hidden", async () => {
    page.leave.mockRejectedValue(new Error("no"));
    render(<Conversation channel={GROUP} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.leave,
      }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: CONVERSATION_MENU_WORDS.leave,
      }),
    );
    expect(page.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        line: CONVERSATION_MENU_WORDS.leaveFailed,
      }),
    );
    cleanup();
    render(<Conversation channel={DIRECT} />);
    await userEvent.click(
      within(await open()).getByRole("menuitem", {
        name: HIDE_CONVERSATION_LABEL,
      }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Hide" }),
    );
    expect(page.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        line: `${HIDE_CONVERSATION_FAILED_TITLE}.`,
      }),
    );
  });

  it("hides a one-to-one, which has no people row and can't be left", async () => {
    render(<Conversation channel={DIRECT} />);
    const menu = await open();
    expect(menuEntries(menu)).toEqual([
      CHANNEL_NOTIFICATIONS_LABEL,
      CONVERSATION_MENU_WORDS.pinnedMessages,
      CONVERSATION_MENU_WORDS.pinToTop,
      COPY_CHANNEL_LINK_LABEL,
      "—",
      HIDE_CONVERSATION_LABEL,
    ]);
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: HIDE_CONVERSATION_LABEL }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Hide" }),
    );
    expect(page.leave).toHaveBeenCalledExactlyOnceWith("d1");
  });

  it("doesn't offer to hide a conversation that is already hidden", async () => {
    render(<Conversation channel={{ ...DIRECT, hidden: true }} />);
    expect(rows(await open())).not.toContain(HIDE_CONVERSATION_LABEL);
  });
});

describe("a conversation New message started", () => {
  it("sends the words written there as it opens, once", () => {
    stageFirstMessage("d1", "see you at six");
    render(<Conversation channel={DIRECT} />);
    expect(page.send).toHaveBeenCalledTimes(1);
    // Not written in this composer: a draft waiting in it is left alone.
    expect(page.send).toHaveBeenCalledWith("see you at six", {
      keepDraft: true,
      onQueued: expect.any(Function),
    });
    cleanup();
    render(<Conversation channel={DIRECT} />);
    expect(page.send).toHaveBeenCalledTimes(1);
  });

  it("sends nothing as any other conversation opens", () => {
    stageFirstMessage("d1", "see you at six");
    render(<Conversation channel={GROUP} />);
    expect(page.send).not.toHaveBeenCalled();
    cleanup();
    render(<Conversation channel={DIRECT} />);
    expect(page.send).toHaveBeenCalledTimes(1);
  });

  // New message's kept draft, let go only once the words are queued (#7064).
  const stageKept = () => {
    keepNewMessageDraft("u1", null, { to: ["u2"], text: "see you at six" });
    stageFirstMessage("d1", "see you at six", () =>
      keepNewMessageDraft("u1", null, { to: [], text: "" }),
    );
  };
  const refuse = () => {
    page.send = vi.fn(async () => {
      throw new Error("storage full");
    });
  };

  it("lets New message's draft go once the outbox holds the words, before the send resolves", () => {
    stageKept();
    page.send = vi.fn(
      (_text: string, opts?: unknown) =>
        new Promise<void>(() => (opts as { onQueued: () => void }).onQueued()),
    );
    render(<Conversation channel={DIRECT} />);
    expect(hasNewMessageDraft("u1", null)).toBe(false);
    expect(page.setDraft).not.toHaveBeenCalled();
    expect(page.toast).not.toHaveBeenCalled();
  });

  it("keeps New message's draft when the send queued nothing", async () => {
    stageKept();
    render(<Conversation channel={DIRECT} />);
    await waitFor(() => expect(page.send).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(hasNewMessageDraft("u1", null)).toBe(true);
    keepNewMessageDraft("u1", null, { to: [], text: "" });
  });

  it("waits for the viewer before taking New message's words", () => {
    stageKept();
    page.viewer = null;
    render(<Conversation channel={DIRECT} />);
    expect(page.send).not.toHaveBeenCalled();
    cleanup();
    page.viewer = "u1";
    render(<Conversation channel={DIRECT} />);
    expect(page.send).toHaveBeenCalledTimes(1);
    keepNewMessageDraft("u1", null, { to: [], text: "" });
  });

  it("puts words that couldn't be queued in an empty composer, and says so", async () => {
    stageKept();
    refuse();
    page.draft = "";
    render(<Conversation channel={DIRECT} />);
    await waitFor(() =>
      expect(page.setDraft).toHaveBeenCalledWith("see you at six"),
    );
    expect(page.toast).toHaveBeenCalledTimes(1);
    expect(page.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: FIRST_MESSAGE_WORDS.inComposer,
      }),
    );
    // Still under the pencil too: the box's own save uses the storage
    // that just failed.
    expect(readNewMessageDraft("u1", null).text).toBe("see you at six");
    keepNewMessageDraft("u1", null, { to: [], text: "" });
  });

  it("keeps words that couldn't be queued in New message over a composer that holds words", async () => {
    stageKept();
    refuse();
    render(<Conversation channel={DIRECT} />);
    await waitFor(() =>
      expect(page.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: FIRST_MESSAGE_WORDS.inNewMessage,
        }),
      ),
    );
    expect(page.setDraft).not.toHaveBeenCalled();
    expect(readNewMessageDraft("u1", null).text).toBe("see you at six");
    keepNewMessageDraft("u1", null, { to: [], text: "" });
  });
});

describe("the pane beside a channel", () => {
  it("opens on Members, gives the pane to the symbol pressed, and back when it is pressed again", async () => {
    render(<Conversation channel={CHANNEL} />);
    expect(pane()).toBe("members");
    await press(SIDE_PANE_WORDS.search);
    expect(pane()).toContain("search");
    expect(
      screen.getByRole("button", { name: SIDE_PANE_WORDS.search }),
    ).toHaveAttribute("aria-pressed", "true");
    await press(SIDE_PANE_WORDS.pinned);
    expect(pane()).toContain("pinned");
    await press(SIDE_PANE_WORDS.pinned);
    await waitFor(() => expect(pane()).toBe("members"));
  });

  it("opens the details from the three dots, and Members from their See all", async () => {
    render(<Conversation channel={CHANNEL} />);
    await openChannelDetails();
    expect(pane()).toContain("details");
    await press("see all");
    expect(pane()).toBe("members");
  });
});

describe("who may change a channel's look from its details (#4031)", () => {
  const openDetails = async (channel: ChatChannel) => {
    render(<Conversation channel={channel} />);
    await openChannelDetails();
  };

  it("lets the channel's own creator turn on Always formal without channels:manage, but not set a background", async () => {
    page.permissions = [];
    await openDetails({ ...CHANNEL, created_by: "u1" });
    expect(page.detailsLook).toEqual({
      canLockDisplay: true,
      canSetBackground: false,
    });
  });

  it("gives a member who neither made nor manages it neither", async () => {
    page.permissions = [];
    await openDetails({ ...CHANNEL, created_by: "u2" });
    expect(page.detailsLook).toEqual({
      canLockDisplay: false,
      canSetBackground: false,
    });
  });

  it("gives whoever manages channels both", async () => {
    page.permissions = ["channels:manage"];
    await openDetails(CHANNEL);
    expect(page.detailsLook).toEqual({
      canLockDisplay: true,
      canSetBackground: true,
    });
  });

  it("sets no background in the audit log or an archived channel, even for a manager", async () => {
    page.permissions = ["channels:manage"];
    await openDetails({ ...CHANNEL, is_audit_log: true });
    expect(page.detailsLook?.canSetBackground).toBe(false);
    cleanup();
    await openDetails({ ...CHANNEL, archived_at: "2026-11-17T00:00:00.000Z" });
    expect(page.detailsLook?.canSetBackground).toBe(false);
  });
});

const SUGGESTED_TASK: SuggestedTaskForm = {
  suggestionId: "s1",
  seed: { title: "Book the bus", description: "", due: null, assigneeIds: [] },
  openWho: false,
  onCreate: vi.fn(async () => undefined),
};

/** The ways out of a pane: its arrow, Escape and the browser's Back. */
const WAYS_OUT = {
  "its arrow": (to: string) => press(backLabel(to)),
  Escape: () => userEvent.keyboard("{Escape}"),
  Back: () => goBack(),
};
describe.each(Object.keys(WAYS_OUT) as (keyof typeof WAYS_OUT)[])(
  "%s, from one of a conversation's own panes",
  (way) => {
    const leave = WAYS_OUT[way];

    it("goes from Links to the details they were opened from", async () => {
      render(<Conversation channel={CHANNEL} />);
      await openChannelDetails();
      await press("see links");
      expect(pane()).toContain("links");
      await leave(SIDE_PANE_WORDS.details);
      await waitFor(() => expect(pane()).toContain("details"));
      expect(address()).toBe("/chat?channel=c1&pane=details");
    });

    it("goes from a card's form to the thread it was opened in", async () => {
      page.messages = [FORM];
      render(<Conversation channel={CHANNEL} />, { wrapper: unanswered() });
      act(() => (page.kit as RowKit).openThread!(FORM));
      act(() => (page.threadTools as ThreadTools).openForm!(FORM, "fill"));
      expect(
        await screen.findByRole("heading", { name: "Formal RSVP" }),
      ).toBeVisible();
      expect(pane()).toBeNull();
      await leave(SIDE_PANE_WORDS.thread);
      await waitFor(() => expect(pane()).toContain("thread"));
      expect(address()).toBe("/chat?channel=c1&thread=m1");
    });

    it("goes from a suggested task's form to the conversation", async () => {
      page.form = "narrow";
      render(<Conversation channel={CHANNEL} />);
      act(() => page.openSuggestedTask!(SUGGESTED_TASK));
      expect(pane()).toContain("changing");
      await leave("# general");
      await waitFor(() => expect(pane()).toBeNull());
      expect(address()).toBe("/chat?channel=c1");
    });
  },
);

describe.each([
  ["its X", () => press(`${CONTROL_WORDS.close} Found`)],
  ["Escape", () => userEvent.keyboard("{Escape}")],
  ["Back", () => goBack()],
] as const)("%s, from a pane that took the place of others", (_way, leave) => {
  it("goes from one pressed for over the details' Links to the conversation", async () => {
    render(<Conversation channel={CHANNEL} />);
    await openChannelDetails();
    await press("see links");
    await press(SIDE_PANE_WORDS.search);
    await waitFor(() => expect(pane()).toContain("search"));
    expect(address()).toBe("/chat?channel=c1&pane=search");
    await leave();
    await waitFor(() => expect(pane()).toBe("members"));
    expect(address()).toBe("/chat?channel=c1");
  });

  it("goes from one pressed for over a thread's form to the conversation", async () => {
    render(<Conversation channel={CHANNEL} />, { wrapper: unanswered() });
    act(() => (page.kit as RowKit).openThread!(FORM));
    act(() => (page.threadTools as ThreadTools).openForm!(FORM, "fill"));
    await press(SIDE_PANE_WORDS.search);
    await waitFor(() => expect(pane()).toContain("search"));
    await leave();
    await waitFor(() => expect(pane()).toBe("members"));
    expect(address()).toBe("/chat?channel=c1");
  });
});

describe("a pane opened from the sidebar", () => {
  function Menu({ open }: { open: (address: string) => void }) {
    const openPane = useOpenPane((id) => open(chatAddress(id)));
    return (
      <>
        <button onClick={() => openPane("c1", "pinned")}>
          pinned messages
        </button>
        <button onClick={() => openPane("c1", "details")}>its details</button>
      </>
    );
  }
  const sidebar = (open: (address: string) => void) => <Menu open={open} />;
  const draw = ({ address: at }: { address: string }) =>
    at.startsWith("/chat") ? (
      <Conversation channel={CHANNEL} />
    ) : (
      <Link href="/chat?channel=c1" at="side">
        a link to it
      </Link>
    );

  it("is a step over its conversation, opened now or open already", async () => {
    inShell({ at: "/documents", draw, sidebar });
    await press("pinned messages");
    expect(pane()).toContain("pinned");
    expect(spotOf(screen.getByTestId("timeline"))).toBe("middle");
    await goBack();
    expect(address()).toBe("/chat?channel=c1");
    await press("pinned messages");
    expect(pane()).toContain("pinned");
    await goBack();
    expect(address()).toBe("/chat?channel=c1");
    await goBack();
    expect(address()).toBe("/documents");
  });

  it("takes the place of the panes open in it, as its header's buttons do", async () => {
    inShell({ at: "/documents", draw, sidebar });
    await press("pinned messages");
    await press("its details");
    expect(pane()).toContain("details");
    await goBack();
    expect(address()).toBe("/chat?channel=c1");
    await goBack();
    expect(address()).toBe("/documents");
  });
});

describe("Escape in a conversation opened over a page", () => {
  it.each([
    ["over it", "narrow", "side"],
    ["beside it", "wide", "middle"],
  ] as const)(
    "leaves its own pane %s first, and then the conversation",
    async (_, form, at) => {
      inShell({
        at: "/documents",
        form,
        draw: ({ address }) =>
          address.startsWith("/chat") ? (
            <Conversation channel={CHANNEL} />
          ) : (
            <Link href="/chat?channel=c1" at={at}>
              a link to it
            </Link>
          ),
      });
      await userEvent.click(screen.getByText("a link to it"));
      await press(SIDE_PANE_WORDS.search);
      expect(pane()).toContain("search");
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(pane() ?? "").not.toContain("search"));
      expect(address()).toBe("/chat?channel=c1");
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(address()).toBe("/documents"));
    },
  );
});

describe("out of sight", () => {
  const seen = () => ({
    reads: sight.reads,
    inFront: sight.inFront,
    reports: sight.connection !== null,
  });
  const ALL = { reads: true, inFront: true, reports: true };
  const NONE = { reads: false, inFront: false, reports: false };

  it("reads nothing under what the shell puts over it, and says nothing of its connection", () => {
    const at = (covered: boolean) => (
      <PanesCoveredContext value={covered}>
        <Conversation channel={{ ...CHANNEL }} />
      </PanesCoveredContext>
    );
    const view = render(at(false));
    expect(seen()).toEqual(ALL);
    view.rerender(at(true));
    expect(seen()).toEqual(NONE);
    view.rerender(at(false));
    expect(seen()).toEqual(ALL);
  });

  it("reads nothing under a pane of its own in a narrow window, whose connection it still says", async () => {
    page.form = "narrow";
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    expect(pane()).toContain("search");
    expect(seen()).toEqual({ reads: false, inFront: false, reports: true });
  });
});

describe("what a card opens", () => {
  it("opens everyone's answers in the middle, with the conversation at their side, and its arrow back", async () => {
    render(<Conversation channel={CHANNEL} />);
    act(() => (page.kit as RowKit).openForm!(message("m1"), "responses"));
    expect(opened()).toEqual({
      at: "/chat?channel=c1&responses=m1",
      spot: "middle",
    });
    expect(spotOf(screen.getByTestId("timeline"))).toBe("side");
    // Only the conversation fits beside them: its members wait.
    expect(pane()).toBeNull();
    await goBack();
    expect(opened()).toBeNull();
    expect(spotOf(screen.getByTestId("timeline"))).toBe("middle");
    expect(pane()).toBe("members");
  });

  it("opens a suggested task's form beside the conversation, filled in from its card", async () => {
    render(<Conversation channel={CHANNEL} />);
    act(() => page.openSuggestedTask!(SUGGESTED_TASK));
    expect(pane()).toContain("changing Book the bus");
    expect(screen.getByTestId("timeline")).toBeVisible();
    await press("not this task");
    await waitFor(() => expect(pane()).toBe("members"));
  });
});

describe("a pane pressed for with something open beside the conversation", () => {
  it("takes its place, and closes back to the conversation", async () => {
    inShell({
      at: "/chat?channel=c1",
      draw: ({ address }) =>
        address.startsWith("/chat") ? (
          <>
            <Conversation channel={CHANNEL} />
            <Link href="/events?event=e1">an event in it</Link>
          </>
        ) : (
          <p>the event</p>
        ),
    });
    await userEvent.click(screen.getByText("an event in it"));
    expect(spotOf(screen.getByText("the event"))).toBe("side");
    expect(pane()).toBeNull();
    await press(SIDE_PANE_WORDS.search);
    await waitFor(() => expect(screen.queryByText("the event")).toBeNull());
    expect(pane()).toContain("search");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(pane()).toBe("members"));
    expect(address()).toBe("/chat?channel=c1");
  });
});

describe("going to a message", () => {
  it("leaves a pane over the conversation for the message, and Back is the pane again", async () => {
    page.form = "narrow";
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    await press("hit here");
    expect(pane()).toBeNull();
    expect(page.timeline).toMatchObject({ landing: { id: "m1" } });
    await goBack();
    expect(pane()).toContain("search");
    await goBack();
    expect(pane()).toBeNull();
    expect(address()).toBe("/chat?channel=c1");
  });

  it("goes to a search result here in this conversation, and lights it", async () => {
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    await press("hit here");
    expect(page.timeline).toMatchObject({
      landing: { id: "m1" },
      jumping: true,
    });
    expect(opened()).toBeNull();
    // Wide, the search stays beside it.
    expect(pane()).toContain("search");
  });

  it("opens a result from another conversation in the middle, at the message, with the search still there", async () => {
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    await press("hit elsewhere");
    expect(opened()).toEqual({
      at: "/chat?channel=c2&message=m9",
      spot: "middle",
    });
    expect(pane()).toContain("search");
    // At the side it has its name, expand and X, as any page there.
    const found = screen.getByText("Found").closest("header")!;
    expect(
      within(found)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      `${CONTROL_WORDS.expand} Found`,
      `${CONTROL_WORDS.close} Found`,
    ]);
    expect(page.timeline?.landing).toBeNull();
    await goBack();
    expect(opened()).toBeNull();
    expect(pane()).toContain("search");
  });

  it("keeps the search beside another conversation's result through Forward, and its expand gives back both", async () => {
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    await press("hit elsewhere");
    await goBack();
    await goForward();
    expect(opened()).toMatchObject({ spot: "middle" });
    expect(pane()).toContain("search");
    await press(`${CONTROL_WORDS.expand} Found`);
    await waitFor(() => expect(opened()).toBeNull());
    expect(pane()).toContain("search");
    expect(spotOf(screen.getByTestId("timeline"))).toBe("middle");
  });

  it("gives the conversation the middle for its own message beside another's, with the search still there", async () => {
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    await press("hit elsewhere");
    await press("hit here");
    await waitFor(() => expect(opened()).toBeNull());
    expect(pane()).toContain("search");
    expect(spotOf(screen.getByTestId("timeline"))).toBe("middle");
    expect(page.timeline).toMatchObject({ landing: { id: "m1" } });
  });

  it("waits for a kept conversation's newest page before going to a message, which that read may drop", () => {
    page.params = new URLSearchParams("channel=c1&message=m2");
    page.isCatchingUp = true;
    const view = render(<Conversation channel={CHANNEL} />);
    expect(page.timeline?.landing).toBeNull();
    page.isCatchingUp = false;
    view.rerender(<Conversation channel={{ ...CHANNEL }} />);
    expect(page.timeline).toMatchObject({ landing: { id: "m2" } });
  });

  it("still looks for a message when only a later read of the conversation failed", async () => {
    page.params = new URLSearchParams("channel=c1&message=missing");
    page.loadError = new Error("busy");
    render(<Conversation channel={CHANNEL} />);
    await act(async () => void (await Promise.resolve()));
    expect(screen.getByRole("status")).toHaveTextContent(
      "That message isn't in this channel anymore.",
    );
  });

  it("says why a message that isn't here can't be gone to, and lets it be given up", async () => {
    page.params = new URLSearchParams("channel=c1&message=missing");
    render(<Conversation channel={CHANNEL} />);
    await act(async () => void (await Promise.resolve()));
    expect(screen.getByRole("status")).toHaveTextContent(
      "That message isn't in this channel anymore.",
    );
    await press(CONTROL_WORDS.dismiss);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("gives up a message still being looked for once they send one", async () => {
    liveList.on = true;
    page.params = new URLSearchParams("channel=c1&message=older");
    page.hasOlder = true;
    let found = () => {};
    page.loadOlder = vi.fn(
      () => new Promise<void>((resolve) => (found = resolve)),
    );
    const view = render(<Conversation channel={CHANNEL} />);
    await waitFor(() => expect(page.loadOlder).toHaveBeenCalledOnce());
    const seeking = () =>
      screen.getByRole("status").textContent === JUMP_SEEKING_COPY;
    // One from before, still unsent, that the outbox puts back: they sent nothing.
    const unsent: ChatMessage = {
      ...message("unsent"),
      sender_id: "u1",
      _status: "pending",
    };
    page.messages = [...page.messages, unsent];
    view.rerender(<Conversation channel={{ ...CHANNEL }} />);
    expect(seeking()).toBe(true);
    await act(async () => {
      void (page.composer!.onSend as (text: string) => unknown)("On my way");
    });
    expect(seeking()).toBe(false);
    page.messages = [message("older"), ...page.messages];
    view.rerender(<Conversation channel={{ ...CHANNEL }} />);
    await act(async () => found());
    const row = document.querySelector('[data-message-id="older"]')!;
    // The colour of a message just gone to.
    expect(row.classList).not.toContain("ui-message-frame-row--fill-jump");
  });
});

describe("the rows' kit (#7607)", () => {
  it("stays the same as the address changes, so no message draws again for it", () => {
    const view = render(<Conversation channel={CHANNEL} />);
    const { openForm, scheduleFindTime } = page.kit as RowKit;
    page.params = new URLSearchParams("channel=c1&other=1");
    view.rerender(<Conversation channel={{ ...CHANNEL }} />);
    expect((page.kit as RowKit).openForm).toBe(openForm);
    expect((page.kit as RowKit).scheduleFindTime).toBe(scheduleFindTime);
  });
});

describe("in a narrow window", () => {
  beforeEach(() => {
    page.form = "narrow";
  });

  it("opens no pane until one is asked for, and a pin's message gives the middle back", async () => {
    render(<Conversation channel={CHANNEL} />);
    expect(pane()).toBeNull();
    await press(SIDE_PANE_WORDS.pinned);
    expect(pane()).toContain("pinned");
    await press("go");
    expect(pane()).toBeNull();
    expect(page.timeline).toMatchObject({ landing: { id: "m1" } });
  });

  it("gives the middle back when a link to a message here arrives under a pane", async () => {
    const view = render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    expect(pane()).toContain("search");
    page.params = new URLSearchParams("channel=c1&message=m2");
    view.rerender(<Conversation channel={CHANNEL} />);
    expect(pane()).toBeNull();
    expect(page.timeline).toMatchObject({ landing: { id: "m2" } });
  });
});

describe("beside the shell's panel (#8548)", () => {
  // The shell's part: open, the page beside it has no room for two.
  let show: (open: boolean) => void;
  let asked = "";
  function Shell() {
    const [open, setOpen] = useState(false);
    useEffect(() => {
      show = (next) =>
        act(() => {
          const to = here(<Conversation channel={CHANNEL} />);
          if (to !== asked) setAddress((asked = to));
          setOpen(next);
        });
    }, []);
    const frame = usePaneFrame();
    return (
      <PaneFrameContext value={frame && { ...frame, room: !open }}>
        <Conversation channel={{ ...CHANNEL }} />
      </PaneFrameContext>
    );
  }
  const chat = () => screen.queryByRole("region", { name: "general" });
  beforeEach(() => {
    page.panel.close.mockReset();
    page.panel.close.mockImplementation(() => show(false));
    asked = "";
    render(<Shell />, { wrapper: unanswered() });
  });
  afterEach(() => {
    page.panel.close.mockReset();
  });

  it("keeps the conversation when the panel opens over a pane, and gives the pane back after", async () => {
    await press(SIDE_PANE_WORDS.pinned);
    show(true);
    expect(pane()).toBeNull();
    expect(chat()).not.toBeNull();
    show(false);
    expect(pane()).toContain("pinned");
  });

  it("does the same over a thread", () => {
    page.params = new URLSearchParams("channel=c1&thread=m1");
    show(false);
    expect(pane()).toContain("thread");
    show(true);
    expect(pane()).toBeNull();
    expect(chat()).not.toBeNull();
    show(false);
    expect(pane()).toContain("thread");
  });

  it("gives the column to a pane the member opens, and closes the panel", async () => {
    show(true);
    await press(SIDE_PANE_WORDS.search);
    expect(page.panel.close).toHaveBeenCalledOnce();
    expect(pane()).toContain("search");
    expect(chat()).not.toBeNull();
  });

  it("closes the panel for a thread, a card's form and the plus's forms", async () => {
    show(true);
    const kit = page.kit as RowKit;
    act(() => kit.openThread?.(message("m1")));
    expect(page.panel.close).toHaveBeenCalledTimes(1);
    show(true);
    act(() => kit.openForm?.(FORM, "fill"));
    expect(page.panel.close).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(address()).toContain("pane=form"));
    show(true);
    act(() => (page.composer!.create as ComposerCreate).onOpen("poll"));
    expect(page.panel.close).toHaveBeenCalledTimes(3);
    expect(
      await screen.findByRole("region", { name: CREATE_CARD_WORDS.pollTitle }),
    ).toBeVisible();
    expect(chat()).not.toBeNull();
  });

  it("closes a thread waiting behind the panel for the pane that takes its place", async () => {
    page.params = new URLSearchParams("channel=c1&thread=m1");
    show(false);
    show(true);
    await press(SIDE_PANE_WORDS.search);
    await waitFor(() => expect(address()).toBe("/chat?channel=c1&pane=search"));
  });

  it("opens Members in the column, hidden there before or not", async () => {
    await press(SIDE_PANE_WORDS.members);
    expect(pane()).toBeNull();
    show(true);
    await press(SIDE_PANE_WORDS.members);
    expect(page.panel.close).toHaveBeenCalledOnce();
    expect(pane()).toContain("members");
  });

  it("gives the middle to a thread a source in an answer opens, and to a reply in the one waiting behind", () => {
    show(true);
    page.params = new URLSearchParams("channel=c1&thread=m1");
    show(true);
    expect(pane()).toContain("thread");
    expect(chat()).toBeNull();
    show(false);
    show(true);
    expect(pane()).toBeNull();
    page.params = new URLSearchParams("channel=c1&thread=m1&message=m2");
    show(true);
    expect(pane()).toContain("thread");
    // The thread takes the reply off the address once it is there.
    page.params = new URLSearchParams("channel=c1&thread=m1");
    show(true);
    expect(pane()).toContain("thread");
  });
});

describe("older history (#7421)", () => {
  it("lets the timeline page back past the read cursor for as long as older messages remain", () => {
    page.hasOlder = true;
    // Read up to after the loaded messages: the cursor is already loaded.
    page.mark = { lastReadAt: "2026-11-28T20:00:00Z", count: 0 };
    render(<Conversation channel={CHANNEL} />);
    expect(page.timeline).toMatchObject({ hasOlder: true });
    expect(page.loadOlder).not.toHaveBeenCalled();
  });

  it("reads older messages when every loaded one was deleted, and waits for them", () => {
    page.hasOlder = true;
    page.drawn = false;
    render(<Conversation channel={CHANNEL} />);
    expect(page.loadOlder).toHaveBeenCalled();
    expect(screen.queryByText(EMPTY_PLACES.channel.line)).toBeNull();
  });

  it("says the conversation is empty when every message was deleted and none are older", () => {
    page.drawn = false;
    render(<Conversation channel={CHANNEL} />);
    expect(page.loadOlder).not.toHaveBeenCalled();
    expect(screen.getByText(EMPTY_PLACES.channel.line)).toBeTruthy();
  });

  it("doesn't ask someone to say something where they can't post (#9088)", () => {
    page.drawn = false;
    render(<Conversation channel={{ ...CHANNEL, can_post: false }} />);
    expect(screen.queryByText(EMPTY_PLACES.channel.line)).toBeNull();
    expect(screen.getByText(EMPTY_PLACES.quietChannel.line)).toBeTruthy();
  });

  it("says who is writing the first message of an empty conversation", () => {
    page.drawn = false;
    page.typingUsers = ["u2"];
    const { container } = render(<Conversation channel={CHANNEL} />);
    expect(screen.getByText(EMPTY_PLACES.channel.line)).toBeTruthy();
    const row = container.querySelector(".ui-typing-row-row")!;
    expect(row).toHaveTextContent("Maya Kim is typing");
  });
});

describe("who a row's @ words name (#7602)", () => {
  it("reads them against the chapter's names and roles, so a spaced role is chipped whole and a name that pinged no one isn't", () => {
    render(<Conversation channel={CHANNEL} />);
    expect(page.chips?.names).toContain("New Member");
    expect(page.chips?.("New Member")).toBe(true);
    expect(page.chips?.("Maya")).toBe(true);
    expect(page.chips?.("Sam")).toBe(false);
  });

  it("hands a row each replier's face, for a thread's summary", () => {
    render(<Conversation channel={CHANNEL} />);
    const kit = page.kit as RowKit;
    expect(kit.faceOf?.("u2")).toEqual({
      name: "Person u2",
      src: null,
      tint: null,
    });
  });
});

describe("Download photo (#7567)", () => {
  const labels = (entries: readonly MenuEntry[]): string[] =>
    entries.flatMap((entry) =>
      entry === "separator"
        ? []
        : [entry.label, ...labels(entry.submenu ?? [])],
    );
  const PHOTO = {
    id: "a1",
    filename: "IMG_1.jpg",
    contentType: "image/jpeg",
    url: "https://storage.example.test/signed/a1",
    previewUrl: null,
  };

  it("offers the row's photos, and none on a deleted message", () => {
    render(<Conversation channel={CHANNEL} />);
    const kit = page.kit as RowKit;
    expect(labels(kit.menuOf(message("m1"), [PHOTO]))).toContain(
      "Download photo",
    );
    expect(labels(kit.menuOf(message("m1")))).not.toContain("Download photo");
    expect(
      labels(kit.menuOf({ ...message("m1"), is_deleted: true }, [PHOTO])),
    ).not.toContain("Download photo");
  });
});

describe("pins are a channel's", () => {
  /** Every row of a message's menu, More's among them. */
  const labels = (entries: readonly MenuEntry[]): string[] =>
    entries.flatMap((entry) =>
      entry === "separator"
        ? []
        : [entry.label, ...labels(entry.submenu ?? [])],
    );
  const menu = () => labels((page.kit as RowKit).menuOf(message("m1")));

  it("offers Pin to someone who manages channels, in a direct conversation too", () => {
    page.permissions = ["channels:manage"];
    render(<Conversation channel={CHANNEL} />);
    expect(menu()).toContain(MESSAGE_MENU_WORDS.pin);
    expect(menu()).toContain(MESSAGE_MENU_WORDS.remindMe);
    cleanup();
    // As today (Paul, 2026-12-03, #6450).
    render(<Conversation channel={GROUP} />);
    expect(menu()).toContain(MESSAGE_MENU_WORDS.pin);
    cleanup();
    page.permissions = [];
    render(<Conversation channel={GROUP} />);
    expect(menu()).not.toContain(MESSAGE_MENU_WORDS.pin);
    // Anyone may still be reminded of a message there.
    expect(menu()).toContain(MESSAGE_MENU_WORDS.remindMe);
  });
});

describe("a press on a reaction's chip", () => {
  it("joins someone else's, and takes the viewer's own back", () => {
    render(<Conversation channel={CHANNEL} />);
    const press = (reactors: string[]) =>
      (page.kit as RowKit).toggleReaction(
        { ...message("m1"), reactions: { "reaction:👍": reactors } },
        "👍",
      );
    press(["u2"]);
    expect(page.react).toHaveBeenCalledExactlyOnceWith("m1", "👍");
    expect(page.unreact).not.toHaveBeenCalled();
    press(["u2", page.viewer!]);
    expect(page.unreact).toHaveBeenCalledExactlyOnceWith("m1", "👍");
    expect(page.react).toHaveBeenCalledTimes(1);
  });
});

describe("the conversation's density", () => {
  afterEach(() => {
    window.localStorage.clear();
    resetChatDensityForTests();
    setChannelLocked("c1", false);
  });

  it("draws its rows, and its thread's, in this browser's pick", () => {
    window.localStorage.setItem(CHAT_DENSITY_STORAGE_KEY, "compact");
    resetChatDensityForTests();
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={CHANNEL} />);
    expect((page.kit as RowKit).density).toBe("compact");
    expect((page.threadTools as ThreadTools).density).toBe("compact");
  });

  it("loads in this browser's pick, before the channel is known and after", () => {
    window.localStorage.setItem(CHAT_DENSITY_STORAGE_KEY, "compact");
    resetChatDensityForTests();
    page.loading = true;
    page.messages = [];
    // Compact's loading rows have a time where Cozy's have a face.
    const times = (root: HTMLElement) =>
      root.querySelectorAll(".ui-conversation-skeleton-time").length;
    const waiting = render(<ConversationFrame channelId="c1" />);
    expect(times(waiting.container)).toBeGreaterThan(0);
    const loading = render(<Conversation channel={CHANNEL} />);
    expect(times(loading.container)).toBe(times(waiting.container));
    page.loading = false;
  });

  it("draws Cozy, the formal display, in an Always-formal channel", () => {
    window.localStorage.setItem(CHAT_DENSITY_STORAGE_KEY, "compact");
    resetChatDensityForTests();
    render(<Conversation channel={{ ...CHANNEL, display_locked: true }} />);
    expect((page.kit as RowKit).density).toBe("cozy");
  });
});

describe("the channel's background", () => {
  it("draws the channel's background behind its messages", () => {
    page.background = {
      background: "gold-glow",
      source: "channel",
      photo_url: null,
      paint: "gold-glow",
    };
    const { container } = render(<Conversation channel={CHANNEL} />);
    const drawn = container.querySelector('[data-chat-background="gold-glow"]');
    expect(drawn).not.toBeNull();
    // The background comes first, so the messages' stage paints over it.
    expect(drawn?.nextElementSibling?.className).toContain("fr:relative");
  });

  it("draws nothing for plain, and while the read is out", () => {
    const { container, rerender } = render(<Conversation channel={CHANNEL} />);
    expect(container.querySelector("[data-chat-background]")).toBeNull();
    page.background = {
      background: "plain",
      source: "chapter",
      photo_url: null,
      paint: "plain",
    };
    rerender(<Conversation channel={CHANNEL} />);
    expect(container.querySelector("[data-chat-background]")).toBeNull();
  });
});

describe("the Important line (#7590)", () => {
  it("jumps to the oldest unseen Important message and marks it seen", async () => {
    page.important = {
      ...page.important,
      total: 2,
      next: {
        id: "m1",
        created_at: "2026-11-20T18:00:00Z",
        flagged_at: "2026-11-20T18:05:00Z",
        sender_id: "u2",
        author_name: null,
        excerpt: "Dues are due Friday",
      },
    };
    render(<Conversation channel={CHANNEL} />);
    await userEvent.click(
      screen.getByRole("button", {
        name: "2 important messages. Jump to the oldest",
      }),
    );
    expect(page.important.markSeen).toHaveBeenCalledWith(["m1"]);
  });
});

describe("Copy text on a forward (#6997)", () => {
  const labels = (entries: readonly MenuEntry[]): string[] =>
    entries.flatMap((entry) =>
      entry === "separator"
        ? []
        : [entry.label, ...labels(entry.submenu ?? [])],
    );
  // A realtime echo the server hasn't masked: the copy's words are there,
  // and only the viewer's block list can hide them.
  const forward = (): ChatMessage =>
    normalizeRow({
      id: "f1",
      channel_id: "c1",
      sender_id: "u2",
      content: "",
      created_at: "2026-11-28T19:02:00Z",
      forwarded_from: {
        message_id: "m9",
        channel_id: "c7",
        sender_id: "u3",
        author_name: null,
        content: "words the list hides",
        gif: null,
        attachment_count: 0,
        created_at: "2026-11-28T19:00:00Z",
      },
    } as Parameters<typeof normalizeRow>[0]);

  it("offers no Copy text where the block list hides the forward's author", () => {
    page.blockedIds = ["u3"];
    render(<Conversation channel={CHANNEL} />);
    expect(labels((page.kit as RowKit).menuOf(forward()))).not.toContain(
      MESSAGE_MENU_WORDS.copyText,
    );
  });

  it("copies the forward's words where the list clears its author", () => {
    render(<Conversation channel={CHANNEL} />);
    expect(labels((page.kit as RowKit).menuOf(forward()))).toContain(
      MESSAGE_MENU_WORDS.copyText,
    );
  });
});

describe("today's rows on a message (#7590)", () => {
  const labels = (entries: readonly MenuEntry[]): string[] =>
    entries.flatMap((entry) =>
      entry === "separator"
        ? []
        : [entry.label, ...labels(entry.submenu ?? [])],
    );
  const find = (
    entries: readonly MenuEntry[],
    label: string,
  ): MenuEntry | null => {
    for (const entry of entries) {
      if (entry === "separator") continue;
      if (entry.label === label) return entry;
      const inner = find(entry.submenu ?? [], label);
      if (inner) return inner;
    }
    return null;
  };
  const pick = (entries: readonly MenuEntry[], label: string) => {
    const entry = find(entries, label);
    if (!entry || entry === "separator") throw new Error(`no ${label}`);
    act(() => entry.onSelect());
  };

  it("offers a moderator Flag, Mention, Time out, Mute and Block on someone else's message", () => {
    page.permissions = ["channels:manage", "members:timeout", "members:mute"];
    render(<Conversation channel={CHANNEL} />);
    const menu = (page.kit as RowKit).menuOf(message("m1"));
    expect(labels(menu)).toEqual(
      expect.arrayContaining([
        MESSAGE_MENU_WORDS.flag,
        "Important",
        MESSAGE_MENU_WORDS.mention,
        "Time out",
        "Mute…",
        "Block Person u2",
      ]),
    );
    pick(menu, "Important");
    expect(page.flag).toHaveBeenCalledWith("m1", "important", null);
  });

  it("offers none of the moderation rows to a member without the permissions", () => {
    page.permissions = [];
    render(<Conversation channel={CHANNEL} />);
    const rows = labels((page.kit as RowKit).menuOf(message("m1")));
    expect(rows).not.toContain("Time out");
    expect(rows).not.toContain("Mute…");
    // Block is every member's, on someone else's message.
    expect(rows).toContain("Block Person u2");
  });

  it("puts @Name at the end of the draft, with the member as its pick", () => {
    const picks = vi.fn();
    page.setDraftPicks = picks;
    render(<Conversation channel={CHANNEL} />);
    pick(
      (page.kit as RowKit).menuOf(message("m1")),
      MESSAGE_MENU_WORDS.mention,
    );
    expect(page.setDraft).toHaveBeenCalledWith("hi @Person u2 ");
    expect(picks).toHaveBeenCalledWith({
      people: [{ user_id: "u2", label: "Person u2" }],
      links: [],
    });
  });

  it("offers no Mention while a message is being edited, whose words fill the box", () => {
    render(<Conversation channel={CHANNEL} />);
    pickRow("Edit", { ...message("m2"), sender_id: page.viewer });
    expect(page.composer!.target).toMatchObject({ kind: "edit" });
    expect(labels((page.kit as RowKit).menuOf(message("m1")))).not.toContain(
      MESSAGE_MENU_WORDS.mention,
    );
  });

  it("offers no Mention on Frapp's own posts", () => {
    render(<Conversation channel={CHANNEL} />);
    const system = { ...message("m1"), sender_id: SYSTEM_SENDER_ID };
    expect(labels((page.kit as RowKit).menuOf(system))).not.toContain(
      MESSAGE_MENU_WORDS.mention,
    );
  });

  it("offers the GIF star on a GIF message, and Remove preview on your own card", () => {
    render(<Conversation channel={CHANNEL} />);
    const gifMessage = {
      ...message("m1"),
      gif: {
        provider: "klipy",
        id: "g1",
        title: "",
        url: "https://static.klipy.com/g.webp",
        width: 1,
        height: 1,
      },
    };
    pick((page.kit as RowKit).menuOf(gifMessage), "Add GIF to favorites");
    expect(page.toggleGif).toHaveBeenCalledWith({
      messageId: "m1",
      gif: gifMessage.gif,
      starred: true,
    });
    const own = {
      ...message("m2"),
      sender_id: "u1",
      link_preview: {
        url: "https://example.com",
        title: "Example",
        description: null,
        site_name: null,
        has_image: false,
        embed: null,
      },
    } as ChatMessage;
    pick((page.kit as RowKit).menuOf(own), MESSAGE_MENU_WORDS.removePreview);
    expect(page.removePreview).toHaveBeenCalledWith("m2", null);
  });

  it("draws a message's flag after its words", () => {
    render(<Conversation channel={CHANNEL} />);
    const flagged = { ...message("m1"), flag: "important", flagged_by: "u3" };
    expect((page.kit as RowKit).flagOf?.(flagged as ChatMessage)).toMatchObject(
      {
        label: "Important",
        important: true,
        flaggedBy: "Person u3",
      },
    );
  });
});

describe("a link to a thread's reply (#7194)", () => {
  it("hands the reply to the thread pane, not the timeline, and takes it off the address once there", () => {
    page.params = new URLSearchParams({ thread: "m1", message: "r3" });
    render(<Conversation channel={CHANNEL} />);
    expect(page.threadSeek?.seek).toBe("r3");
    expect(page.timeline).toMatchObject({ landing: null });
    page.threadSeek?.onSought?.("r3");
    expect(address()).toBe("/chat?thread=m1&channel=c1");
  });

  it("takes the reply off the address with the thread when the thread closes, so the timeline doesn't go looking for it", async () => {
    page.params = new URLSearchParams({ thread: "m1", message: "r3" });
    render(<Conversation channel={CHANNEL} />);
    act(() => page.threadSeek?.onClose?.());
    await waitFor(() => expect(address()).toBe("/chat?channel=c1"));
    // Not a jump in the timeline meanwhile: the reply is the thread's.
    expect(page.timeline).toMatchObject({ landing: null });
  });

  it("gives the thread pane nothing to seek for a thread named alone", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={CHANNEL} />);
    expect(page.threadSeek?.seek).toBeNull();
  });
});

describe("answering a card", () => {
  it("sends a vote in the conversation as its own row, and gives the thread the same write", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={CHANNEL} />);
    const kit = page.kit as RowKit;
    kit.act?.(message("m2"), "vote", { option_id: "a" });
    expect(page.act).toHaveBeenCalledWith("m2", "vote", { option_id: "a" });
    expect(kit.readerIds).toBe(page.readers);
    expect((page.threadTools as ThreadTools).act).toBe(page.act);
  });

  // #5388: an archived group DM takes no answers, and so no thread's either.
  it("answers nothing in an archived conversation", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(
      <Conversation
        channel={{ ...CHANNEL, archived_at: "2026-11-17T00:00:00.000Z" }}
      />,
    );
    expect((page.kit as RowKit).act).toBeNull();
  });

  it("says an archived conversation is archived, not closed to some roles", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(
      <Conversation
        channel={{
          ...CHANNEL,
          archived_at: "2026-11-17T00:00:00.000Z",
          can_post: false,
        }}
      />,
    );
    expect(page.closedLine).toBe(ARCHIVED_CHANNEL_LINE);
    expect((page.threadTools as ThreadTools).closedLine).toBe(
      ARCHIVED_CHANNEL_LINE,
    );
  });

  it("answers nothing in the audit log, which has no threads either", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={{ ...CHANNEL, is_audit_log: true }} />);
    expect((page.kit as RowKit).act).toBeNull();
    expect(page.threadTools).toBeNull();
  });
});

describe("the composer's photos and GIFs (#6450 step 3b)", () => {
  const photo = {
    storagePath: "chat/c1/a.png",
    filename: "a.png",
    contentType: "image/png",
    byteSize: 1200,
    width: null,
    height: null,
    thumbhash: null,
  };
  const gif = {
    provider: "klipy",
    id: "g1",
    title: "thumbs up",
    url: "https://static.klipy.com/f.webp",
    width: 400,
    height: 320,
    token: "signed",
  };

  it("uploads to this channel, drops on the whole pane, and sends what is in the box with the words", async () => {
    render(<Conversation channel={CHANNEL} />);
    const composer = page.composer!;
    expect(composer.uploadTo).toBe(CHANNEL.id);
    expect((composer.dropZone as { current: HTMLElement | null }).current).toBe(
      screen.getByRole("region", { name: CHANNEL.name }),
    );
    const pick = { user_id: "u2", label: "Maya Kim" };
    const role = {
      kind: "role" as const,
      id: "00000000-0000-4000-8000-000000000001",
      label: "Officers",
    };
    await act(async () =>
      (
        composer.onSend as (
          text: string,
          files: unknown[],
          picks: unknown[],
          roles: unknown[],
        ) => Promise<boolean>
      )("work party pics @Maya Kim @Officers", [photo], [pick], [role]),
    );
    // A person picked from the `@` list goes with the send (#6450 step 3d),
    // and a role by its id (#7614).
    expect(page.send).toHaveBeenCalledWith(
      "work party pics @Maya Kim @Officers",
      {
        replyToId: undefined,
        box: CHANNEL.id,
        mentionPicks: [pick],
        rolePicks: [role],
        clientMessageId: expect.any(String),
      },
    );
  });

  it("gives the composer the channel draft's picks to keep, so they are stored with its words (#6844)", () => {
    render(<Conversation channel={CHANNEL} />);
    expect(page.composer!.draftPicks).toBe(page.draftPicks);
    expect(page.composer!.onDraftPicksChange).toBe(page.setDraftPicks);
  });

  it("gives its @ list to the composer and to a thread's reply, and an edit's picks to the save (#6450 step 3d)", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={CHANNEL} />);
    expect(page.composer!.mentions).toBe(page.mentions);
    const pick = { user_id: "u2", label: "Maya Kim" };
    // A role picked while editing goes by its id (#7614).
    const role = {
      kind: "role" as const,
      id: "00000000-0000-4000-8000-000000000001",
      label: "Officers",
    };
    void (
      page.composer!.onSaveEdit as (
        id: string,
        text: string,
        picks: unknown[],
        roles: unknown[],
      ) => Promise<void>
    )("m1", "ask @Maya Kim", [pick], [role]);
    expect(page.edit).toHaveBeenLastCalledWith(
      "m1",
      "ask @Maya Kim",
      null,
      [pick],
      [role],
    );
    const tools = page.threadTools as ThreadTools;
    expect(tools.mentions).toBe(page.mentions);
    void tools.edit("r1", "ask @Maya Kim", "m1", [pick], [role]);
    expect(page.edit).toHaveBeenLastCalledWith(
      "r1",
      "ask @Maya Kim",
      "m1",
      [pick],
      [role],
    );
  });

  // #8299: timed out or muted here, the composer gives way to the box, and
  // replying in a thread and reacting go with it.
  it("draws the held box in the composer's place, with no replies or reactions", () => {
    const hold: ComposerHold = {
      kind: "timeout",
      title: "Timed out",
      detail: "42 minutes left",
      label: "Timed out, 42 minutes left",
      endsAt: Date.now() + 42 * 60_000,
    };
    page.hold = hold;
    render(<Conversation channel={CHANNEL} />);
    expect(page.composer).toBeNull();
    expect(page.heldBox?.hold).toBe(hold);
    const kit = page.kit as { canReply: boolean; canReact: boolean };
    expect(kit.canReply).toBe(false);
    expect(kit.canReact).toBe(false);
  });

  it("keeps a read-only channel's own line for a member who is also timed out", () => {
    page.hold = {
      kind: "timeout",
      title: "Timed out",
      detail: "42 minutes left",
      label: "Timed out, 42 minutes left",
      endsAt: Date.now() + 42 * 60_000,
    };
    render(<Conversation channel={{ ...CHANNEL, is_read_only: true }} />);
    expect(page.composer).toBeNull();
    // The box would promise a composer when the time is up (as the phone).
    expect(page.heldBox).toBeNull();
  });

  it("sends a GIF as its own message", () => {
    render(<Conversation channel={CHANNEL} />);
    act(() => (page.composer!.onSendGif as (gif: unknown) => void)(gif));
    expect(page.sendGif).toHaveBeenLastCalledWith(gif, {
      replyToId: null,
      clientMessageId: expect.any(String),
    });
  });

  it("goes to the newest for everything sent from here", async () => {
    render(<Conversation channel={CHANNEL} />);
    const composer = () =>
      page.composer as unknown as Parameters<typeof Composer>[0];
    const taken = async (send: () => unknown) => {
      const before = page.timeline!.follow;
      await act(async () => void (await send()));
      return page.timeline!.follow - before;
    };
    expect(page.timeline!.follow).toBe(0);
    expect(await taken(() => composer().onSend("hi", [], [], []))).toBe(1);
    expect(await taken(() => composer().onSendGif!(gif))).toBe(1);
    act(() => composer().card!.onStageGif!(gif));
    expect(await taken(() => composer().card!.onSend("look", []))).toBe(1);
    expect(await taken(() => composer().onForward!("m1", "", []))).toBe(1);
  });

  it("goes to the newest for what a form of the plus posts", async () => {
    const user = userEvent.setup();
    render(<Conversation channel={CHANNEL} />);
    act(() => (page.composer!.create as ComposerCreate).onOpen("find_time"));
    await user.type(
      await screen.findByRole("textbox", { name: FIND_TIME_FORM_WORDS.name }),
      "Exec dinner",
    );
    expect(page.timeline!.follow).toBe(0);
    await user.click(
      screen.getByRole("button", { name: FIND_TIME_FORM_WORDS.send }),
    );
    await waitFor(() => expect(page.timeline!.follow).toBe(1));
  });

  describe("looks for what it sent, a second later", () => {
    const looks = vi.fn();
    beforeEach(() => {
      vi.useFakeTimers();
      looks.mockReset();
      setRecorder({
        check: looks,
        onBack: () => () => undefined,
      } as unknown as ReturnType<typeof createRecorder>);
      render(<Conversation channel={CHANNEL} />);
    });
    afterEach(() => {
      setRecorder(null);
      vi.useRealTimers();
    });
    const lookedForMine = async () => {
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      const mine = looks.mock.calls.filter(
        ([name]) => name === "mine-on-screen",
      );
      looks.mockReset();
      return mine.length > 0;
    };
    const words = () =>
      act(() => {
        void (page.composer!.onSend as (text: string) => unknown)("hi");
      });
    const waiting = () => {
      const { onStageGif, onSend } = page.composer!.card as {
        onStageGif: (gif: unknown) => void;
        onSend: (note: string, picks: unknown[]) => Promise<void>;
      };
      return { onStageGif, onSend };
    };

    it("the words, a GIF, and one that waited in the box for its words", async () => {
      expect(await lookedForMine()).toBe(false);
      words();
      expect(await lookedForMine()).toBe(true);
      act(() => (page.composer!.onSendGif as (gif: unknown) => void)(gif));
      expect(await lookedForMine()).toBe(true);

      act(() => waiting().onStageGif(gif));
      await act(() => waiting().onSend("look", []));
      expect(page.sendCard).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: "gif" }),
        { content: "look", mentionPicks: [] },
        expect.any(String),
      );
      expect(await lookedForMine()).toBe(true);
    });

    it("not what was refused, or discarded since", async () => {
      page.send.mockRejectedValueOnce(new Error("no"));
      words();
      expect(await lookedForMine()).toBe(false);

      act(() => waiting().onStageGif(gif));
      page.sendCard.mockResolvedValueOnce({ ok: false, error: "no" } as never);
      await act(() =>
        waiting()
          .onSend("look", [])
          .catch(() => undefined),
      );
      expect(await lookedForMine()).toBe(false);

      words();
      const [, sent] = page.send.mock.lastCall!;
      const { clientMessageId } = sent as { clientMessageId: string };
      const failed = { ...message("m1"), client_message_id: clientMessageId };
      act(() => (page.kit as RowKit).discard(failed));
      expect(await lookedForMine()).toBe(false);

      // Another that failed before it, and it is still looked for.
      words();
      act(() => (page.kit as RowKit).discard(message("m1")));
      expect(await lookedForMine()).toBe(true);
    });
  });

  it("refuses a file dropped where nothing takes it, rather than letting the browser open it", () => {
    render(<Conversation channel={CHANNEL} />);
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", {
      value: { types: ["Files"], files: [] },
    });
    window.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
  });
});

describe("the plus's forms and Close poll (#6450 step 3c, #6804)", () => {
  /** An open poll `sender` posted. */
  function poll(sender: string): ChatMessage {
    return normalizeRow({
      id: "p1",
      channel_id: "c1",
      sender_id: sender,
      kind: "poll",
      content: "wings or pizza",
      payload: {
        question: "wings or pizza",
        options: [
          { id: "a", label: "wings" },
          { id: "b", label: "pizza" },
        ],
        closes_at: "2099-01-01T00:00:00Z",
      },
      created_at: "2026-11-28T19:02:00Z",
    } as Parameters<typeof normalizeRow>[0]);
  }
  const labels = (entries: readonly MenuEntry[]): string[] =>
    entries.flatMap((entry) =>
      entry === "separator"
        ? []
        : [entry.label, ...labels(entry.submenu ?? [])],
    );
  const find = (
    entries: readonly MenuEntry[],
    label: string,
  ): Exclude<MenuEntry, "separator"> | undefined => {
    for (const entry of entries) {
      if (entry === "separator") continue;
      if (entry.label === label) return entry;
      const inner = find(entry.submenu ?? [], label);
      if (inner) return inner;
    }
    return undefined;
  };

  it("offers Close poll to the poll's creator and to whoever manages the channel, and nobody else", () => {
    render(<Conversation channel={CHANNEL} />);
    const menuOf = (page.kit as RowKit).menuOf;
    expect(labels(menuOf(poll("u1")))).toContain(CLOSE_POLL_LABEL);
    expect(labels(menuOf(poll("u2")))).not.toContain(CLOSE_POLL_LABEL);
    // Not on a message that isn't a poll.
    expect(labels(menuOf(message("m1")))).not.toContain(CLOSE_POLL_LABEL);
    cleanup();
    page.permissions = ["channels:manage"];
    render(<Conversation channel={CHANNEL} />);
    expect(labels((page.kit as RowKit).menuOf(poll("u2")))).toContain(
      CLOSE_POLL_LABEL,
    );
  });

  it("doesn't offer it on a poll that has closed", () => {
    render(<Conversation channel={CHANNEL} />);
    const closed = poll("u1");
    (closed.payload as { closes_at: string }).closes_at =
      "2020-01-01T00:00:00Z";
    expect(labels((page.kit as RowKit).menuOf(closed))).not.toContain(
      CLOSE_POLL_LABEL,
    );
  });

  it("doesn't offer it while Polls is off for the chapter", () => {
    page.modules = { polls: false };
    render(<Conversation channel={CHANNEL} />);
    expect(labels((page.kit as RowKit).menuOf(poll("u1")))).not.toContain(
      CLOSE_POLL_LABEL,
    );
  });

  it("asks first, then closes the poll", async () => {
    const user = userEvent.setup();
    render(<Conversation channel={CHANNEL} />);
    act(() =>
      find(
        (page.kit as RowKit).menuOf(poll("u1")),
        CLOSE_POLL_LABEL,
      )!.onSelect(),
    );
    const dialog = await screen.findByRole("dialog", {
      name: CLOSE_POLL_CONFIRM_TITLE,
    });
    expect(page.closePoll).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: CLOSE_POLL_CONFIRM_LABEL }),
    );
    expect(page.closePoll).toHaveBeenCalledWith("p1", null);
  });

  it("gives a thread the same close", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={CHANNEL} />);
    void (page.threadTools as ThreadTools).closePoll("r1", "m1");
    expect(page.closePoll).toHaveBeenCalledWith("r1", "m1");
  });

  it("takes the pane from an open thread when a form is picked", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={CHANNEL} />);
    act(() => (page.composer!.create as ComposerCreate).onOpen("task"));
    expect(address()).toBe("/chat?channel=c1&pane=task");
  });

  it("opens a form from the plus in the pane beside, whose poll waits in the box until Send (#8187)", async () => {
    const user = userEvent.setup();
    render(<Conversation channel={CHANNEL} />);
    const create = page.composer!.create as ComposerCreate;
    act(() => create.onOpen("poll"));
    const form = await screen.findByRole("region", {
      name: CREATE_CARD_WORDS.pollTitle,
    });
    await user.type(
      within(form).getByRole("textbox", { name: CREATE_CARD_WORDS.question }),
      "wings or pizza",
    );
    await user.type(
      within(form).getByRole("textbox", { name: CREATE_CARD_WORDS.option(1) }),
      "wings",
    );
    await user.type(
      within(form).getByRole("textbox", { name: CREATE_CARD_WORDS.option(2) }),
      "pizza",
    );
    await user.click(
      within(form).getByRole("button", {
        name: COMPOSER_CARD_WORDS.addToMessage,
      }),
    );
    // Nothing is made yet: the poll waits in the box as a card.
    expect(page.sendPoll).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: CREATE_CARD_WORDS.pollTitle }),
      ).toBeNull(),
    );
    const waiting = page.composer!.target as {
      kind: string;
      card: { kind: string; face: { title: string } };
    };
    expect(waiting.kind).toBe("card");
    expect(waiting.card.face.title).toBe("wings or pizza");

    // Its pencil opens the same form again, filled in, as Edit poll.
    const card = page.composer!.card as {
      onEdit: () => void;
      onSend: (note: string, picks: unknown[]) => Promise<void>;
    };
    act(() => card.onEdit());
    const edit = await screen.findByRole("region", {
      name: COMPOSER_CARD_WORDS.editTitle.poll,
    });
    expect(
      within(edit).getByRole("textbox", { name: CREATE_CARD_WORDS.question }),
    ).toHaveValue("wings or pizza");
    expect((page.composer!.card as { editing: boolean }).editing).toBe(true);
    // Update stays grey until something changes.
    expect(
      within(edit).getByRole("button", { name: COMPOSER_CARD_WORDS.update }),
    ).toHaveAttribute("aria-disabled", "true");

    // Send makes it, with the words as its note, and the box lets it go.
    await act(async () => {
      await (page.composer!.card as typeof card).onSend("Vote by Friday", []);
    });
    expect(page.sendCard).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "poll" }),
      { content: "Vote by Friday", mentionPicks: [] },
    );
    expect(page.composer!.target).toBeNull();
  });

  it("closes a waiting card's form when the card is taken out of the box", async () => {
    stageCard("c1", {
      ...sharedDocumentCard({ id: "p1", name: "wings", folder: null }),
      kind: "poll",
      made: true,
    } as unknown as ComposerCard);
    render(<Conversation channel={CHANNEL} />);
    const card = () =>
      page.composer!.card as {
        editing: boolean;
        onEdit: () => void;
        onRemove: () => void;
      };
    act(() => card().onEdit());
    expect(card().editing).toBe(true);
    act(() => card().onRemove());
    expect(page.composer!.target).toBeNull();
    await waitFor(() => {
      for (const name of [
        COMPOSER_CARD_WORDS.editTitle.poll,
        CREATE_CARD_WORDS.pollTitle,
      ]) {
        expect(screen.queryByRole("region", { name })).toBeNull();
      }
    });
  });
});

describe("slash commands (#7873)", () => {
  it("run through today's dispatch, /announce into the announcements channel, and say what was lost", async () => {
    page.channels = [
      {
        id: "ann",
        name: "announcements",
        type: "PUBLIC",
        is_read_only: true,
        can_post: true,
      },
    ];
    render(<Conversation channel={CHANNEL} />);
    const slash = page.composer!.slash as ComposerSlash;
    const announce = getSlashCommand("announce")!;
    await act(async () => {
      expect(await slash.run(announce, "Dues are due")).toBeNull();
    });
    expect(page.dispatchSlash).toHaveBeenCalledWith(
      announce,
      "Dues are due",
      "ann",
      expect.any(Function),
    );
    // A refusal goes back to the box; a lost answer stays as a toast.
    page.dispatchSlash.mockResolvedValueOnce({ ok: false, error: "Nope" });
    await act(async () => {
      expect(await slash.run(announce, "x")).toEqual({ failure: "Nope" });
    });
    // Several matches come back with what to pick from (#5985).
    const choices = {
      title: 'Several prospects match "Jake"',
      options: [{ label: "Jake", detail: "Met", args: "vote c-1" }],
    };
    page.dispatchSlash.mockResolvedValueOnce({
      ok: false,
      error: "Pick one.",
      choices,
    });
    await act(async () => {
      expect(await slash.run(announce, "x")).toEqual({
        failure: "Pick one.",
        choices,
      });
    });
    page.dispatchSlash.mockResolvedValueOnce({ ok: true, unconfirmed: true });
    await act(async () => {
      expect(await slash.run(announce, "x")).toBeNull();
    });
    expect(page.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line: SLASH_WORDS.unconfirmed("announce"),
        lasting: true,
      }),
    );
  });

  it("gates /announce on the announcements channel's own word", () => {
    page.channels = [
      {
        id: "ann",
        name: "announcements",
        type: "PUBLIC",
        is_read_only: true,
        can_post: false,
      },
    ];
    render(<Conversation channel={CHANNEL} />);
    expect((page.composer!.slash as ComposerSlash).gate.canAnnounce).toBe(
      false,
    );
  });

  it("opens the form filled with what a typed command carried", async () => {
    render(<Conversation channel={CHANNEL} />);
    const create = page.composer!.create as ComposerCreate;
    act(() =>
      create.onOpen("poll", { ...emptyPollDraft(), question: "Lunch?" }),
    );
    const form = await screen.findByRole("region", {
      name: CREATE_CARD_WORDS.pollTitle,
    });
    expect(
      within(form).getByRole("textbox", { name: CREATE_CARD_WORDS.question }),
    ).toHaveValue("Lunch?");
  });
});

describe("Retry on a /points whose answer was lost (#8592)", () => {
  const lost: ChatMessage = {
    ...message("m3"),
    _status: "unconfirmed",
    _replay: {
      command: "points",
      channelId: "c1",
      clientMessageId: "cmid-1",
    } as ChatMessage["_replay"],
  };
  const retry = async (result: object) => {
    page.retryUnconfirmed.mockResolvedValueOnce(result);
    await act(() => (page.kit as RowKit).replay!(lost));
  };

  it("sends the same request, and says how it went", async () => {
    render(<Conversation channel={CHANNEL} />);
    await retry({ ok: true, resolved: "Points recorded." });
    expect(page.retryUnconfirmed).toHaveBeenLastCalledWith(lost._replay);
    expect(page.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "Points recorded." }),
    );
    // Still no answer: its row holds on to Retry.
    await retry({ ok: true, unconfirmed: true, onRow: true });
    expect(page.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: SLASH_WORDS.stillUnconfirmed }),
    );
    // One whose row may not last is said until it is closed.
    await retry({ ok: true, unconfirmed: true, warning: "Still not sure." });
    expect(page.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "Still not sure.", lasting: true }),
    );
    await retry({ ok: false, error: "Nope" });
    expect(page.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "Nope", tone: "error" }),
    );
  });
});

describe("Forward is pick, then go (#6524)", () => {
  const find = (
    entries: readonly MenuEntry[],
    label: string,
  ): Exclude<MenuEntry, "separator"> | undefined => {
    for (const entry of entries) {
      if (entry === "separator") continue;
      if (entry.label === label) return entry;
      const inner = find(entry.submenu ?? [], label);
      if (inner) return inner;
    }
    return undefined;
  };
  /** Picks Forward on `m1` from its menu. */
  const pickForward = () =>
    act(() =>
      find(
        (page.kit as RowKit).menuOf(message("m1")),
        MESSAGE_MENU_WORDS.forward,
      )!.onSelect(),
    );
  const target = () => page.composer!.target as Record<string, unknown> | null;
  const forward = (note: string, picks: unknown[] = []) =>
    (
      page.composer!.onForward as (
        id: string,
        note: string,
        picks: unknown[],
      ) => Promise<void>
    )("m1", note, picks);

  it("asks only where, and opens the conversation picked at the side with nothing sent", async () => {
    render(<Conversation channel={CHANNEL} />);
    expect(screen.queryByTestId("forward-picker")).toBeNull();
    pickForward();
    await userEvent.click(screen.getByRole("button", { name: "to rides" }));
    expect(screen.queryByTestId("forward-picker")).toBeNull();
    expect(opened()).toEqual({ at: "/chat?channel=c2", spot: "side" });
    expect(spotOf(screen.getByTestId("timeline"))).toBe("middle");
    expect(page.forward).not.toHaveBeenCalled();
    // It waits for that conversation, not over this one's composer.
    expect(target()).toBeNull();
    const box = vi.fn();
    receiveStagedForward("c2", box)();
    expect(box.mock.calls).toMatchObject([[{ messageId: "m1" }]]);
  });

  it("opens a direct conversation on Messages", async () => {
    render(<Conversation channel={CHANNEL} />);
    pickForward();
    await userEvent.click(screen.getByRole("button", { name: "to maya" }));
    expect(opened()).toEqual({ at: "/messages?channel=d1", spot: "side" });
  });

  it("waits above the composer of the conversation that opens, naming who wrote it", () => {
    stageForward("c1", {
      messageId: "m9",
      preview: {
        message_id: "m9",
        channel_id: "c7",
        sender_id: "u2",
        author_name: null,
        content: "the **van** leaves at six",
        gif: null,
        attachment_count: 0,
        created_at: "2026-11-28T19:02:00Z",
        deleted: false,
        sender_blocked: false,
      },
      hidden: null,
    });
    render(<Conversation channel={CHANNEL} />);
    expect(target()).toEqual({
      kind: "forward",
      messageId: "m9",
      name: "Person u2",
      text: "the van leaves at six",
    });
  });

  it("is let go by any other conversation opening, so it never turns up later", () => {
    stageForward("c2", {
      messageId: "m9",
      preview: {} as never,
      hidden: null,
    });
    render(<Conversation channel={CHANNEL} />);
    expect(target()).toBeNull();
    const box = vi.fn();
    receiveStagedForward("c2", box)();
    expect(box).not.toHaveBeenCalled();
  });

  it("stays here when this conversation is the one picked", async () => {
    render(<Conversation channel={CHANNEL} />);
    pickForward();
    await userEvent.click(screen.getByRole("button", { name: "to here" }));
    expect(opened()).toBeNull();
    expect(target()).toMatchObject({
      kind: "forward",
      messageId: "m1",
      text: "words of m1",
    });
  });

  it("forwards nothing when the picker is closed without a pick", async () => {
    render(<Conversation channel={CHANNEL} />);
    pickForward();
    await userEvent.click(screen.getByRole("button", { name: "close picker" }));
    expect(screen.queryByTestId("forward-picker")).toBeNull();
    expect(target()).toBeNull();
    expect(opened()).toBeNull();
    expect(page.forward).not.toHaveBeenCalled();
  });

  it("Send forwards it here with the note and the people picked in it", async () => {
    render(<Conversation channel={CHANNEL} />);
    const pick = { user_id: "u2", label: "Maya Kim" };
    await forward("@Maya Kim see this", [pick]);
    expect(page.forward).toHaveBeenCalledWith({
      messageId: "m1",
      channelId: "c1",
      content: "@Maya Kim see this",
      mentionPicks: [pick],
      clientMessageId: expect.any(String),
    });
  });

  it("puts the forwarded message in the timeline as it lands, and says Forwarded", async () => {
    const row = { id: "f1", channel_id: "c1" };
    page.forward = vi.fn(async () => row);
    render(<Conversation channel={CHANNEL} />);
    await forward("fyi");
    expect(page.setQueryData).toHaveBeenCalledWith(
      chatMessagesKey("c1"),
      expect.any(Function),
    );
    expect(page.toast).toHaveBeenCalledWith({
      line: FORWARD_DONE_ANNOUNCEMENT,
    });
  });

  it("says so, rather than dropping it unseen, where the conversation that opens has no composer", () => {
    stageForward("c1", {
      messageId: "m9",
      preview: {} as never,
      hidden: null,
    });
    render(<Conversation channel={{ ...CHANNEL, is_read_only: true }} />);
    expect(page.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: FORWARD_UNAVAILABLE_BODY,
      }),
    );
  });

  it("doesn't name the author of a copy the member's block list hides", () => {
    stageForward("c1", {
      messageId: "m9",
      preview: {
        message_id: "m9",
        channel_id: "c7",
        sender_id: "u2",
        author_name: null,
        content: "",
        gif: null,
        attachment_count: 0,
        created_at: "2026-11-28T19:02:00Z",
        deleted: false,
        sender_blocked: true,
      },
      hidden: "Message from a blocked member",
    });
    render(<Conversation channel={CHANNEL} />);
    expect(target()).toEqual({
      kind: "forward",
      messageId: "m9",
      name: null,
      text: "Message from a blocked member",
    });
  });

  it("forwards the same message with the same note again as a new forward, once the first has landed", async () => {
    render(<Conversation channel={CHANNEL} />);
    await forward("fyi");
    await forward("fyi");
    const keys = page.forward.mock.calls.map(
      ([input]) => input.clientMessageId,
    );
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("sends the same forward again under one key after a lost answer, and a changed note under a new one", async () => {
    page.forward = vi.fn(async () => {
      throw new Error("no answer");
    });
    render(<Conversation channel={CHANNEL} />);
    await expect(forward("fyi")).rejects.toThrow();
    await expect(forward("fyi")).rejects.toThrow();
    await expect(forward("fyi, all")).rejects.toThrow();
    const keys = page.forward.mock.calls.map(
      ([input]) => input.clientMessageId,
    );
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("holds a forward while offline, where it has no outbox to wait in", async () => {
    page.offline = true;
    render(<Conversation channel={CHANNEL} />);
    expect(page.composer!.hold).toBeNull();
    pickForward();
    await userEvent.click(screen.getByRole("button", { name: "to here" }));
    expect(page.composer!.hold).toBe(COMPOSER_WORDS.forwardOffline);
  });

  it("gives a thread the same Forward, and a narrow window the conversation back to write the note in", async () => {
    page.form = "narrow";
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={CHANNEL} />);
    act(() => (page.threadTools as ThreadTools).forward(message("m2")));
    await userEvent.click(screen.getByRole("button", { name: "to here" }));
    expect(address()).toBe("/chat?channel=c1");
    expect(target()).toMatchObject({ kind: "forward", messageId: "m2" });
  });

  it("gives a narrow window's middle back when a pane covers it", async () => {
    page.form = "narrow";
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.pinned);
    expect(pane()).toContain("pinned");
    pickForward();
    await userEvent.click(screen.getByRole("button", { name: "to here" }));
    await waitFor(() => expect(pane()).toBeNull());
  });
});

describe("a link sent here from a Frapp Intelligence answer (#8555)", () => {
  const LINK = "https://forms.gle/abc";
  afterEach(() => {
    page.draft = "";
    page.draftReady = true;
  });

  it("goes after the saved draft, once that is in the box", () => {
    page.draftReady = false;
    stageWords("c1", LINK);
    const { rerender } = render(<Conversation channel={CHANNEL} />);
    expect(page.setDraft).not.toHaveBeenCalled();
    page.draft = "Please fill this out:";
    page.draftReady = true;
    rerender(<Conversation channel={{ ...CHANNEL }} />);
    expect(page.setDraft).toHaveBeenCalledExactlyOnceWith(
      `Please fill this out: ${LINK}`,
    );
  });

  it("goes straight into a conversation already open beside the answer", () => {
    page.draft = "";
    render(<Conversation channel={CHANNEL} />);
    act(() => stageWords("c1", LINK));
    expect(page.setDraft).toHaveBeenCalledExactlyOnceWith(LINK);
  });

  it("says so where the member can't post", () => {
    stageWords("c1", LINK);
    render(<Conversation channel={{ ...CHANNEL, is_read_only: true }} />);
    expect(page.setDraft).not.toHaveBeenCalled();
    expect(page.toast).toHaveBeenCalledWith({
      line: COMPOSER_CARD_WORDS.unavailable,
    });
  });
});

describe("a task, event or document sent here from its own menu (#8187)", () => {
  const card = () =>
    (page.composer!.target as { kind: string; card: ComposerCard } | null)
      ?.card ?? null;
  const controls = () =>
    page.composer!.card as { warn: string | null; onEdit: () => void };

  it("waits in the box of the conversation it was sent to, made already", () => {
    stageCard(
      "c1",
      sharedDocumentCard({ id: "doc-1", name: "Bylaws", folder: "Exec" }),
    );
    render(<Conversation channel={CHANNEL} />);
    expect(card()).toMatchObject({
      kind: "document",
      made: false,
      recordId: "doc-1",
      face: { title: "Bylaws", meta: "Exec" },
    });
  });

  it("is let go by any other conversation opening", () => {
    stageCard(
      "c2",
      sharedDocumentCard({ id: "doc-1", name: "Bylaws", folder: null }),
    );
    render(<Conversation channel={CHANNEL} />);
    expect(card()).toBeNull();
    const box = vi.fn();
    receiveStagedCard("c2", box)();
    expect(box).not.toHaveBeenCalled();
  });

  it("holds Send offline, except while a reply holds the box instead", () => {
    page.offline = true;
    stageCard(
      "c1",
      sharedDocumentCard({ id: "doc-1", name: "Bylaws", folder: null }),
    );
    render(<Conversation channel={CHANNEL} />);
    expect(page.composer!.hold).not.toBeNull();
    pickRow("Reply");
    expect(page.composer!.target).toMatchObject({ kind: "reply" });
    expect(page.composer!.hold).toBeNull();
  });

  it("says so where the conversation that opens has no composer", () => {
    stageCard(
      "c1",
      sharedDocumentCard({ id: "doc-1", name: "Bylaws", folder: null }),
    );
    render(<Conversation channel={{ ...CHANNEL, is_read_only: true }} />);
    expect(page.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: COMPOSER_CARD_WORDS.unavailable,
      }),
    );
  });

  it("says how many here can't open a document, and nothing when all can", () => {
    reach.value = { members: 30, cant_open: 2 };
    stageCard(
      "c1",
      sharedDocumentCard({ id: "doc-1", name: "Bylaws", folder: null }),
    );
    const { unmount } = render(<Conversation channel={CHANNEL} />);
    expect(controls().warn).toEqual({
      line: COMPOSER_CARD_WORDS.cantOpen(2, 30),
    });
    unmount();
    reach.value = { members: 30, cant_open: 0 };
    render(<Conversation channel={CHANNEL} />);
    expect(controls().warn).toBeNull();
    reach.value = undefined;
  });

  describe("an event that leaves someone here out (#8279)", () => {
    const event = {
      id: "ev-1",
      name: "Work Week Day 1",
      start_time: "2027-01-09T17:00:00.000Z",
      end_time: "2027-01-09T23:00:00.000Z",
    };
    afterEach(() => {
      eventReach.value = undefined;
      invite.props = null;
    });

    it("names the one person left out, and Invite opens the dialog for a sender who may add them", () => {
      eventReach.value = {
        members: 2,
        left_out: ["u2"],
        can_invite: true,
        can_require: false,
      };
      stageCard("c1", sharedEventCard(event, new Date()));
      render(<Conversation channel={CHANNEL} />);
      const warn = controls().warn as unknown as {
        line: string;
        action: { label: string; onPress: () => void } | null;
      };
      expect(warn.line).toMatch(/isn't invited\.$/);
      expect(warn.action?.label).toBe(COMPOSER_CARD_WORDS.invite);
      expect(invite.props).toMatchObject({ open: false, eventId: "ev-1" });
      act(() => warn.action!.onPress());
      expect(invite.props).toMatchObject({
        open: true,
        eventId: "ev-1",
        eventName: "Work Week Day 1",
      });
    });

    it("counts several left out, offers See who, and says nothing when all are invited", () => {
      eventReach.value = {
        members: 31,
        left_out: ["u2", "u3", "u4", "u5"],
        can_invite: false,
        can_require: false,
      };
      stageCard("c1", sharedEventCard(event, new Date()));
      const { unmount } = render(<Conversation channel={CHANNEL} />);
      const warn = controls().warn as unknown as {
        line: string;
        action: { label: string } | null;
      };
      expect(warn.line).toBe(COMPOSER_CARD_WORDS.someNotInvited(4, 31));
      expect(warn.action?.label).toBe(COMPOSER_CARD_WORDS.seeWho);
      unmount();
      eventReach.value = {
        members: 31,
        left_out: [],
        can_invite: true,
        can_require: true,
      };
      stageCard("c1", sharedEventCard(event, new Date()));
      render(<Conversation channel={CHANNEL} />);
      expect(controls().warn).toBeNull();
    });
  });

  it("opens the item's own page from its card, never a form", () => {
    stageCard(
      "c1",
      sharedTaskCard(
        {
          id: "task-9",
          title: "Sweep the porch",
          dueAt: null,
          dueDay: null,
          proofKind: "none",
          pointReward: 0,
        },
        null,
        new Date(),
      ),
    );
    render(<Conversation channel={CHANNEL} />);
    act(() => controls().onEdit());
    expect(opened()?.at).toBe(taskPagePath("task-9"));
    expect(
      screen.queryByRole("region", {
        name: COMPOSER_CARD_WORDS.editTitle.task,
      }),
    ).toBeNull();
  });
});

describe("minutes sent here with Send in chat (#7285, #8187)", () => {
  const MINUTES = {
    id: "meeting-1",
    event_name: "Chapter",
    event_start_time: "2026-11-29T23:00:00Z",
    content: { decisions: [{}, {}], action_items: [{}] },
  };
  const card = () =>
    (page.composer!.target as { kind: string; card: ComposerCard } | null)
      ?.card ?? null;

  it("wait in the box as a card with their day and what they hold, not a strip", () => {
    stageCard("c1", minutesComposerCard(MINUTES, "UTC"));
    render(<Conversation channel={CHANNEL} />);
    expect(card()).toMatchObject({
      kind: "minutes",
      made: false,
      recordId: "meeting-1",
      face: {
        title: "Chapter",
        meta: "Sunday, November 29 · 2 decisions · 1 task",
        mark: "minutes",
      },
      send: { via: "minutes", meetingId: "meeting-1" },
    });
  });

  it("open the minutes from their card", () => {
    stageCard("c1", minutesComposerCard(MINUTES, "UTC"));
    render(<Conversation channel={CHANNEL} />);
    act(() => (page.composer!.card as { onEdit: () => void }).onEdit());
    expect(opened()?.at).toBe(minutesWebHref("meeting-1"));
  });

  it("are held while offline, as any card that has no outbox", () => {
    page.offline = true;
    stageCard("c1", minutesComposerCard(MINUTES, "UTC"));
    render(<Conversation channel={CHANNEL} />);
    expect(page.composer!.hold).toBe(PLUS_MENU_RECONNECT);
  });
});

describe("the album offer after a burst of your own photos (#6462)", () => {
  // Sent after this tab opened: an older burst is never offered.
  const soon = (minutes: number) =>
    new Date(Date.now() + minutes * 60_000).toISOString();
  let made = 0;
  /** A message of the viewer's carrying `count` photos, with its own id. */
  function photos(count: number, at = soon(1), sender = "u1"): ChatMessage {
    made += 1;
    return normalizeRow({
      id: `burst-${made}`,
      channel_id: "c1",
      sender_id: sender,
      content: "",
      created_at: at,
      metadata: {
        attachment_count: count,
        attachment_photos: Array.from({ length: count }, () => ({
          width: 800,
          height: 600,
          thumbhash: null,
        })),
      },
    } as Parameters<typeof normalizeRow>[0]);
  }
  const OPEN = {
    channel_id: "c1",
    open: true,
    can_keep: true,
    following: false,
    album: null,
  };
  const offerOf = (message: ChatMessage) => {
    const offer = page.timeline?.albumOffer;
    return offer && offer.anchorId === message.id ? offer.kit : null;
  };

  it("is offered under the last message of the burst, in a channel that keeps no album", () => {
    const first = photos(2);
    const last = photos(2, soon(2));
    page.messages = [message("m1"), first, last];
    page.album = OPEN;
    render(<Conversation channel={CHANNEL} />);
    expect(offerOf(last)).not.toBeNull();
    expect(offerOf(first)).toBeNull();
    expect(offerOf(message("m1"))).toBeNull();
    // Without `channels:manage` there is no second button.
    expect(offerOf(last)?.onKeep).toBeNull();
  });

  it("is offered in a locked channel too, whose name the dialog says who will see it by", () => {
    const last = photos(4);
    page.messages = [last];
    page.album = { ...OPEN, open: false };
    render(
      <Conversation channel={{ ...CHANNEL, name: "exec", type: "PRIVATE" }} />,
    );
    expect(offerOf(last)).not.toBeNull();
    act(() => offerOf(last)?.onMake());
    expect(page.albumDialog).toMatchObject({
      channelId: "c1",
      channelName: "exec",
      burst: { messageIds: [last.id] },
    });
  });

  it("reads the channel's album only once there is a burst", () => {
    page.messages = [message("m1"), photos(3)];
    page.album = OPEN;
    render(<Conversation channel={CHANNEL} />);
    expect(page.albumAsked.every((asked) => !asked)).toBe(true);
  });

  it.each([
    ["already keeps an album", { ...OPEN, following: true }],
    ["can't keep an album", { ...OPEN, can_keep: false }],
    ["hasn't answered yet", undefined],
    // The row kept from the channel left, while this one's is read.
    [
      "is still showing another channel's answer",
      { ...OPEN, channel_id: "c9" },
    ],
  ])("offers nothing in a channel that %s", (_why, album) => {
    const last = photos(4);
    page.messages = [last];
    page.album = album;
    render(<Conversation channel={CHANNEL} />);
    expect(offerOf(last)).toBeNull();
  });

  it.each([
    ["a direct conversation", DIRECT],
    ["a group conversation", GROUP],
    ["the audit log", { ...CHANNEL, is_audit_log: true }],
  ])("offers nothing in %s, and never asks", (_where, channel) => {
    const last = photos(4);
    page.messages = [last];
    page.album = { ...OPEN, channel_id: channel.id };
    render(<Conversation channel={channel} />);
    expect(offerOf(last)).toBeNull();
    expect(page.albumAsked.length).toBeGreaterThan(0);
    expect(page.albumAsked.every((asked) => !asked)).toBe(true);
  });

  it("offers nothing on someone else's burst, or one from before the app was opened", () => {
    const theirs = photos(4, soon(1), "u2");
    page.messages = [theirs];
    page.album = OPEN;
    render(<Conversation channel={CHANNEL} />);
    expect(offerOf(theirs)).toBeNull();
    cleanup();
    const old = photos(4, "2026-11-28T19:02:00Z");
    page.messages = [old];
    render(<Conversation channel={CHANNEL} />);
    expect(offerOf(old)).toBeNull();
  });

  it("stays dismissed after leaving the conversation and coming back", () => {
    const last = photos(4);
    page.messages = [last];
    page.album = OPEN;
    render(<Conversation channel={CHANNEL} />);
    act(() => offerOf(last)?.onDismiss());
    expect(offerOf(last)).toBeNull();
    cleanup();
    render(<Conversation channel={CHANNEL} />);
    expect(offerOf(last)).toBeNull();
  });

  it("stays dismissed when the burst's first message is deleted, or it grows", () => {
    const first = photos(2);
    const second = photos(2, soon(2));
    const third = photos(2, soon(3));
    page.messages = [first, second, third];
    page.album = OPEN;
    const view = render(<Conversation channel={CHANNEL} />);
    act(() => offerOf(third)?.onDismiss());
    const fourth = photos(2, soon(4));
    page.messages = [{ ...first, is_deleted: true }, second, third, fourth];
    view.rerender(<Conversation channel={CHANNEL} />);
    expect(offerOf(third)).toBeNull();
    expect(offerOf(fourth)).toBeNull();
  });

  it("is ended by a message the block list holds back", () => {
    const first = photos(2);
    const last = photos(2, soon(3));
    // Never drawn, and still someone else's message between the two.
    page.messages = [first, photos(0, soon(2), "u2"), last];
    page.album = OPEN;
    render(<Conversation channel={CHANNEL} />);
    expect(offerOf(last)).toBeNull();
  });

  it("keeps an album of the channel for someone who manages channels, and says where photos go", () => {
    page.permissions = ["channels:manage"];
    const last = photos(4);
    page.messages = [last];
    page.album = OPEN;
    render(<Conversation channel={CHANNEL} />);
    offerOf(last)?.onKeep?.();
    expect(page.keepAlbum).toHaveBeenCalledWith(
      { channelId: "c1", following: true },
      expect.anything(),
    );
    const said = page.keepAlbum.mock.calls[0]?.[1] as {
      onSuccess: (kept: unknown) => void;
      onError: (error: unknown) => void;
    };
    act(() =>
      said.onSuccess({
        ...OPEN,
        following: true,
        album: { id: "a1", title: "general" },
      }),
    );
    expect(page.toast).toHaveBeenLastCalledWith({
      line: "Photos posted here go to “general”.",
    });
    // Retired with the press: turning the switch off again offers nothing.
    expect(offerOf(last)).toBeNull();
    said.onError(new Error("down"));
    expect(page.toast.mock.lastCall?.[0].line).toContain(
      ALBUM_OFFER_WORDS.keepFailed,
    );
  });

  it("opens the dialog with the burst, and once the album is made retires the offer and links to it", () => {
    const first = photos(2);
    const last = photos(2, soon(2));
    page.messages = [first, last];
    page.album = OPEN;
    render(<Conversation channel={CHANNEL} />);
    expect(page.albumDialog?.burst).toBeNull();
    act(() => offerOf(last)?.onMake());
    expect(page.albumDialog?.burst).toMatchObject({
      key: first.id,
      messageIds: [first.id, last.id],
    });
    act(() => page.albumDialog?.onMade({ id: "a 1", title: "Spring formal" }));
    expect(page.albumDialog?.burst).toBeNull();
    expect(offerOf(last)).toBeNull();
    const said = page.toast.mock.lastCall?.[0] as {
      line: string;
      action: { label: string; onAction: () => void };
    };
    expect(said.line).toBe(albumMadeLine("Spring formal"));
    expect(said.action.label).toBe(ALBUM_OFFER_WORDS.openAlbum);
    act(() => said.action.onAction());
    expect(opened()?.at).toBe("/photos?album=a+1");
  });
});

describe("emoji in people's names (#6796)", () => {
  it("draws who is typing in Noto, keeping the characters", () => {
    // The mocked name is "Person <id>", so this typist reads "Person 🏈".
    page.typingUsers = ["🏈"];
    const { container } = render(<Conversation channel={CHANNEL} />);
    const row = container.querySelector(".ui-typing-row-row")!;
    expect(row).toHaveTextContent("Person 🏈 is typing");
    const name = screen.getByText("Person", {
      selector: ".ui-typing-row-name",
    });
    expect(emojiSources(name)).toEqual([notoPath("🏈")]);
  });

  it("names two typists by first name, faces stacked", () => {
    page.typingUsers = ["u2", "u3"];
    const { container } = render(<Conversation channel={CHANNEL} />);
    const row = container.querySelector(".ui-typing-row-row")!;
    expect(row).toHaveTextContent("Maya and Sam are typing");
  });

  it("keeps a typist's nickname whole", () => {
    page.typingUsers = ["u4", "u2"];
    const { container } = render(<Conversation channel={CHANNEL} />);
    const row = container.querySelector(".ui-typing-row-row")!;
    expect(row).toHaveTextContent("Big Mike and Maya are typing");
  });

  it("leaves a blocked member out of who is typing", () => {
    page.typingUsers = ["blocked-1"];
    page.blockedIds = ["blocked-1"];
    const { container } = render(<Conversation channel={CHANNEL} />);
    const row = container.querySelector(".ui-typing-row-row")!;
    expect(row).toHaveTextContent("");
    expect(row.querySelectorAll(".ui-typing-row-dot")).toHaveLength(0);
  });

  it("takes a line only while someone types (Paul, 2026-12-22)", () => {
    const row = (container: HTMLElement) =>
      container.querySelector(".ui-typing-row-row")!;
    const quiet = render(<Conversation channel={CHANNEL} />);
    expect(row(quiet.container).className).not.toMatch(/fr:(min-)?h-/);
    quiet.unmount();
    page.typingUsers = ["u2"];
    const typing = render(<Conversation channel={CHANNEL} />);
    expect(row(typing.container).className).toMatch(/fr:h-face-large/);
  });
});

describe("the channel's next meeting in its header (#7689)", () => {
  const MEETING = {
    id: "e1",
    name: "Recording committee",
    start_time: "2099-01-02T23:30:00.000Z",
    end_time: "2099-01-03T00:30:00.000Z",
    agenda: [],
  };

  it("draws no card in a channel with no meeting coming", () => {
    render(<Conversation channel={CHANNEL} />);
    expect(
      screen.queryByRole("button", {
        name: CHANNEL_MEETING_WORDS.opens(MEETING.name),
      }),
    ).toBeNull();
  });

  it("opens the meeting beside the chat, and a second press closes it", async () => {
    page.meeting = MEETING;
    render(<Conversation channel={CHANNEL} />);
    await press(CHANNEL_MEETING_WORDS.opens(MEETING.name));
    expect(pane()).toBe("meeting e1");
    await press(CHANNEL_MEETING_WORDS.opens(MEETING.name));
    await waitFor(() => expect(pane()).not.toBe("meeting e1"));
  });

  it("gives a narrow window's middle back when the meeting beside it is over", async () => {
    page.form = "narrow";
    page.meeting = MEETING;
    const view = render(<Conversation channel={CHANNEL} />);
    await press(CHANNEL_MEETING_WORDS.opens(MEETING.name));
    const middle = () =>
      view.container.querySelector<HTMLElement>(
        `section[aria-label="${CHANNEL.name}"]`,
      )!;
    expect(middle().hidden).toBe(true);
    page.meeting = null;
    view.rerender(<Conversation channel={{ ...CHANNEL }} />);
    expect(middle().hidden).toBe(false);
  });

  it("never asks in a direct conversation, or where Calendar is off", () => {
    render(<Conversation channel={DIRECT} />);
    expect(page.meetingAsked.every((asked) => !asked)).toBe(true);
    cleanup();
    page.meetingAsked = [];
    page.modules = { events: false };
    render(<Conversation channel={CHANNEL} />);
    expect(page.meetingAsked.every((asked) => !asked)).toBe(true);
  });

  it("stops offering Add to agenda in the message menu once the meeting has ended", () => {
    const menuLabels = (entries: readonly MenuEntry[]): string[] =>
      entries.flatMap((entry) =>
        entry === "separator"
          ? []
          : [entry.label, ...menuLabels(entry.submenu ?? [])],
      );
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2099-01-02T23:00:00.000Z"));
      page.meeting = MEETING;
      render(<Conversation channel={CHANNEL} />);
      const entry = message("m1");
      expect(menuLabels((page.kit as RowKit).menuOf(entry))).toContain(
        MESSAGE_MENU_WORDS.addToAgenda,
      );
      vi.setSystemTime(new Date("2099-01-03T00:35:00.000Z"));
      expect(menuLabels((page.kit as RowKit).menuOf(entry))).not.toContain(
        MESSAGE_MENU_WORDS.addToAgenda,
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("who moved in, in the chapter's default channel (#6560)", () => {
  const RECENT = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const HOUSE = {
    classes: [],
    invited_pending: 0,
    viewer_member_id: "m1",
    members: [
      {
        id: "m1",
        user_id: "u9",
        display_name: "Jordan Reyes",
        avatar_url: null,
        pledge_class_id: null,
        joined_at: RECENT,
      },
      {
        id: "m2",
        user_id: "u8",
        display_name: "Old Hand",
        avatar_url: null,
        pledge_class_id: null,
        joined_at: "2020-01-01T00:00:00.000Z",
      },
    ],
  };

  it("hands the timeline the members who moved in lately, drawn from joined_at", () => {
    page.house = HOUSE;
    render(<Conversation channel={{ ...CHANNEL, is_default: true }} />);
    expect(page.movedIn).toEqual([
      { id: "m1", name: "Jordan Reyes", at: RECENT, photo: null },
    ]);
  });

  it("never reads the house in any other channel", () => {
    page.house = HOUSE;
    render(<Conversation channel={CHANNEL} />);
    expect(page.houseAsked.every((asked) => !asked)).toBe(true);
    expect(page.movedIn).toBeUndefined();
  });
});

describe("closing a card early and Find a time's Make the event (#7590)", () => {
  const card = (
    kind: "signup" | "find_time",
    sender: string,
    extra: Record<string, unknown> = {},
  ): ChatMessage =>
    normalizeRow({
      id: kind === "signup" ? "s1" : "f1",
      channel_id: "c1",
      sender_id: sender,
      kind,
      content: "Rides",
      payload:
        kind === "signup"
          ? { title: "Rides", slots: [{ id: "a", label: "Car 1" }] }
          : {
              title: "Formal planning",
              duration_minutes: 60,
              options: [{ id: "o1", starts_at: "2099-01-01T19:00:00Z" }],
            },
      created_at: "2026-11-28T19:02:00Z",
      ...extra,
    } as Parameters<typeof normalizeRow>[0]);
  const labels = (entries: readonly MenuEntry[]): string[] =>
    entries.flatMap((entry) =>
      entry === "separator"
        ? []
        : [entry.label, ...labels(entry.submenu ?? [])],
    );
  const find = (
    entries: readonly MenuEntry[],
    label: string,
  ): Exclude<MenuEntry, "separator"> | undefined => {
    for (const entry of entries) {
      if (entry === "separator") continue;
      if (entry.label === label) return entry;
      const inner = find(entry.submenu ?? [], label);
      if (inner) return inner;
    }
    return undefined;
  };

  it("offers Close sign-ups to its poster and to whoever manages the channel, and nobody else", () => {
    render(<Conversation channel={CHANNEL} />);
    const menuOf = (page.kit as RowKit).menuOf;
    expect(labels(menuOf(card("signup", "u1")))).toContain(CLOSE_SIGNUP_LABEL);
    expect(labels(menuOf(card("signup", "u2")))).not.toContain(
      CLOSE_SIGNUP_LABEL,
    );
    expect(labels(menuOf(card("find_time", "u1")))).toContain(
      "Close Find a time",
    );
    cleanup();
    page.permissions = ["channels:manage"];
    render(<Conversation channel={CHANNEL} />);
    expect(labels((page.kit as RowKit).menuOf(card("signup", "u2")))).toContain(
      CLOSE_SIGNUP_LABEL,
    );
  });

  it("offers no Close in the audit log, even to whoever manages it", () => {
    page.permissions = ["channels:manage"];
    render(<Conversation channel={{ ...CHANNEL, is_audit_log: true }} />);
    const menuOf = (page.kit as RowKit).menuOf;
    const signup = labels(menuOf(card("signup", "u1")));
    // The menu still opens; it only has no Close rows.
    expect(signup.length).toBeGreaterThan(0);
    expect(signup).not.toContain(CLOSE_SIGNUP_LABEL);
    expect(labels(menuOf(card("find_time", "u1")))).not.toContain(
      "Close Find a time",
    );
    const poll = normalizeRow({
      id: "p1",
      channel_id: "c1",
      sender_id: "u1",
      kind: "poll",
      content: "wings or pizza",
      payload: {
        question: "wings or pizza",
        options: [
          { id: "a", label: "wings" },
          { id: "b", label: "pizza" },
        ],
        closes_at: "2099-01-01T00:00:00Z",
      },
      created_at: "2026-11-28T19:02:00Z",
    } as Parameters<typeof normalizeRow>[0]);
    expect(labels(menuOf(poll))).not.toContain(CLOSE_POLL_LABEL);
  });

  it("asks today's question first, then closes the card", async () => {
    const user = userEvent.setup();
    render(<Conversation channel={CHANNEL} />);
    act(() =>
      find(
        (page.kit as RowKit).menuOf(card("signup", "u1")),
        CLOSE_SIGNUP_LABEL,
      )!.onSelect(),
    );
    const dialog = await screen.findByRole("dialog", {
      name: CLOSE_SIGNUP_CONFIRM_TITLE,
    });
    expect(within(dialog).getByText(CLOSE_SIGNUP_CONFIRM_BODY)).toBeTruthy();
    expect(page.closeCard).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: CLOSE_SIGNUP_CONFIRM_LABEL }),
    );
    expect(page.closeCard).toHaveBeenCalledWith("s1", null, "signup");
  });

  it("gives a thread the same close, and its Schedule the thread's place", () => {
    page.params = new URLSearchParams({ thread: "m1" });
    render(<Conversation channel={CHANNEL} />);
    const tools = page.threadTools as ThreadTools;
    void tools.closeCard("r1", "m1", "form");
    expect(page.closeCard).toHaveBeenCalledWith("r1", "m1", "form");
    act(() => tools.scheduleFindTime!(card("find_time", "u1"), "o1"));
    expect(pane()).toBe("new event");
    expect(address()).toContain("thread=m1");
  });

  it("opens New event filled in from a time, and links the event it makes", async () => {
    render(<Conversation channel={CHANNEL} />);
    act(() =>
      (page.kit as RowKit).scheduleFindTime!(card("find_time", "u1"), "o1"),
    );
    expect(screen.getByTestId("pane").textContent).toBe("new event");
    const pane = page.eventPane as {
      template: { key: string; channelId: string; draft: { name: string } };
      onClose: () => void;
      settle: (id: string | null, name: string) => void;
    };
    expect(pane.template).toMatchObject({
      key: "find-time:f1:o1",
      channelId: "c1",
      draft: { name: "Formal planning" },
    });
    act(() => pane.settle("ev-1", "Formal planning"));
    expect(page.linkFindTime).toHaveBeenCalledWith({
      channelId: "c1",
      messageId: "f1",
      optionId: "o1",
      threadRootId: null,
      eventId: "ev-1",
    });
    act(() => pane.onClose());
    await waitFor(() => expect(screen.queryByText("new event")).toBeNull());
  });

  it("invites the people in a group, and nobody else (#9181)", () => {
    render(<Conversation channel={GROUP} />);
    act(() =>
      (page.kit as RowKit).scheduleFindTime!(card("find_time", "u1"), "o1"),
    );
    const { template } = page.eventPane as {
      template: { draft: { attendance: object } };
    };
    expect(template.draft.attendance).toMatchObject({
      everyone: "not_invited",
      people: { u1: "optional", u2: "optional" },
    });
  });

  it("says the event stands unlinked when its answer lost the id", () => {
    render(<Conversation channel={CHANNEL} />);
    act(() =>
      (page.kit as RowKit).scheduleFindTime!(card("find_time", "u1"), "o1"),
    );
    const pane = page.eventPane as {
      settle: (id: string | null, name: string) => void;
    };
    act(() => pane.settle(null, "Formal planning"));
    expect(page.linkFindTime).not.toHaveBeenCalled();
    expect(page.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line: "Couldn't link the event. Formal planning is on the calendar, but Find a time couldn't link to it.",
      }),
    );
  });
});

describe("what a waiting reply survives (#9020)", () => {
  const target = () => page.composer!.target as { messageId: string } | null;
  /** Sends as the composer does, and answers what it was told. */
  const send = async (words: string) => {
    let sent!: false | ComposerSent;
    await act(async () => {
      sent = await (
        page.composer!.onSend as (
          ...args: unknown[]
        ) => false | Promise<ComposerSent>
      )(words, [], [], []);
    });
    return sent;
  };
  const sendGif = () =>
    act(async () => (page.composer!.onSendGif as (gif: unknown) => void)({}));
  const refuse = async () => {
    throw new Error("storage is full");
  };

  it("gives up an answer still being checked, so it can't take the reply's place", () => {
    askWire.cancel.mockReset();
    render(<Conversation channel={CHANNEL} />);
    pickRow("Reply");
    expect(askWire.cancel).toHaveBeenCalledOnce();
    expect(target()).toMatchObject({ kind: "reply", messageId: "m1" });
  });

  it("goes with its message when that is deleted, and an edit does too", () => {
    const theirs = message("m1");
    const own = { ...theirs, sender_id: page.viewer };
    for (const [row, on] of [
      ["Reply", theirs],
      ["Edit", own],
    ] as const) {
      page.messages = [on];
      const { rerender, unmount } = render(<Conversation channel={CHANNEL} />);
      pickRow(row, on);
      expect(target()).toMatchObject({ messageId: "m1" });
      page.messages = [{ ...on, is_deleted: true }];
      rerender(<Conversation channel={{ ...CHANNEL }} />);
      expect(target()).toBeNull();
      unmount();
    }
  });

  it("goes with the send, and comes back when it couldn't be queued", async () => {
    render(<Conversation channel={CHANNEL} />);
    pickRow("Reply");
    page.send.mockImplementationOnce(refuse);
    const refused = await send("on it");
    expect(page.send).toHaveBeenLastCalledWith(
      "on it",
      expect.objectContaining({ replyToId: "m1" }),
    );
    expect(page.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    // The composer brings it back, with the words or not at all.
    expect(target()).toBeNull();
    act(() => refused && !refused.queued && refused.giveBack());
    expect(target()).toMatchObject({ kind: "reply", messageId: "m1" });
    expect(await send("on it")).toEqual({ queued: true });
    expect(page.send).toHaveBeenLastCalledWith(
      "on it",
      expect.objectContaining({ replyToId: "m1" }),
    );
    expect(target()).toBeNull();
  });

  it("stays, with the words, while it isn't known who is sending", async () => {
    const viewer = page.viewer;
    const { rerender } = render(<Conversation channel={CHANNEL} />);
    pickRow("Reply");
    page.viewer = null;
    rerender(<Conversation channel={{ ...CHANNEL }} />);
    expect(await send("on it")).toBe(false);
    await sendGif();
    expect(target()).toMatchObject({ kind: "reply", messageId: "m1" });
    page.viewer = viewer;
  });

  it("does the same for a GIF", async () => {
    render(<Conversation channel={CHANNEL} />);
    pickRow("Reply");
    page.sendGif.mockImplementationOnce(refuse);
    await sendGif();
    expect(page.sendGif).toHaveBeenLastCalledWith(
      {},
      { replyToId: "m1", clientMessageId: expect.any(String) },
    );
    expect(target()).toMatchObject({ kind: "reply", messageId: "m1" });
    await sendGif();
    expect(target()).toBeNull();
  });
});

describe("an answer waiting to be posted here (#7370)", () => {
  afterEach(() => {
    askWire.askPost = null;
    askWire.failure = null;
    askWire.cancel.mockReset();
  });

  it("says in an error toast that it couldn't be posted, whose Try again checks again", () => {
    askWire.failure = { line: "Couldn't check who can see it", retry: true };
    render(<Conversation channel={CHANNEL} />);
    expect(page.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "Couldn't check who can see it",
        retry: expect.any(Function),
      }),
    );
  });

  it("empties the box once the answer posted, and sends its note", async () => {
    const setDraftPicks = vi.fn();
    page.setDraftPicks = setDraftPicks;
    render(<Conversation channel={CHANNEL} />);
    await act(async () => {
      askWire.posted!.clearDraft();
      askWire.posted!.sendNote("See you there", []);
    });
    expect(page.setDraft).toHaveBeenCalledExactlyOnceWith("");
    expect(setDraftPicks).toHaveBeenCalledExactlyOnceWith(NO_DRAFT_PICKS);
    expect(page.send).toHaveBeenLastCalledWith("See you there", {
      mentionPicks: [],
      keepDraft: true,
    });
    page.setDraftPicks = () => undefined;
  });

  it("hands the composer the answer, its post, and a remove that gives the post up", () => {
    const askPost = {
      lines: ["L"],
      warned: false,
      posting: false,
      post: vi.fn(),
    };
    askWire.askPost = askPost;
    render(<Conversation channel={CHANNEL} />);
    const answer = {
      kind: "ask",
      turnId: "t1",
      question: "when is formal",
      text: "Saturday.",
    };
    act(() => askWire.setTarget!(answer));
    expect(page.composer!.target).toEqual(answer);
    expect(page.composer!.askPost).toBe(askPost);
    act(() => (page.composer!.onCancelTarget as () => void)());
    expect(askWire.cancel).toHaveBeenCalledOnce();
  });
});

/**
 * What the conversation checks about itself, through its real list, its real
 * typing row and the real roster. Each piece has its own spec; here each says
 * nothing unless the conversation joins them up.
 */
describe("what it checks about the list it draws", () => {
  const CHAPTER = "ch-checks";
  const NOW = "2026-12-03T12:00:00Z";
  const member = (user_id: string, display_name: string | null) => ({
    user_id,
    display_name,
    nickname: null,
  });
  const HERE = [
    member("u1", "Elias Brandt"),
    member("u2", "Maya Kim"),
    member("u3", "Sam Whitlock"),
  ];
  const by = (
    sender: string,
    minute: number,
    more: Partial<ChatMessage> = {},
  ): ChatMessage => ({
    ...message(`m${minute}`),
    client_message_id: `c${minute}`,
    sender_id: sender,
    created_at: `2026-12-03T11:${String(minute).padStart(2, "0")}:00Z`,
    ...more,
  });
  let queries: QueryClient;
  let recorded: ReturnType<typeof recordRows>;
  /** How far the newest row ends above the bottom of the list. */
  let gap = 0;
  const holds = (roster: unknown[]) =>
    queries.setQueryData(rosterQueryKey(CHAPTER), roster);

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(NOW) });
    Object.assign(liveRoster, { on: true, unnamed: null });
    liveList.on = true;
    gap = 0;
    const list = () => document.querySelector('[role="list"]')?.parentElement;
    const frame = (top: number, height: number) =>
      ({ top, height, bottom: top + height, left: 0, width: 400 }) as DOMRect;
    // Rows of 50 in a list of 500, since jsdom lays nothing out.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        if (this === list()) return frame(100, 500);
        const index = this.getAttribute("data-row-index");
        const count = document.querySelectorAll("[data-row-index]").length;
        return index === null
          ? frame(0, 0)
          : frame(600 - gap - (count - Number(index)) * 50, 50);
      },
    );
    document.elementFromPoint = () => list() ?? null;
    queries = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    holds(HERE);
    recorded = recordRows();
  });
  afterEach(() => {
    cleanup();
    setRecorder(null);
    Object.assign(liveRoster, { on: false, unnamed: null });
    Reflect.deleteProperty(document, "elementFromPoint");
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** Opens it on these, and lets it look at them once. */
  const open = async (messages: ChatMessage[]) => {
    page.messages = messages;
    const get = vi.fn(async () => ({ data: HERE, error: null }));
    const tree = () => (
      <QueryClientProvider client={queries}>
        <FrappClientProvider
          client={{ GET: get } as never}
          chapterId={CHAPTER}
          userId="u1"
        >
          <Conversation channel={CHANNEL} />
        </FrappClientProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(tree());
    await after(3_000);
    return (next?: ChatMessage[]) => {
      if (next) page.messages = next;
      rerender(tree());
    };
  };
  const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** Every check that failed so far. */
  const said = async () => {
    let rows: Awaited<ReturnType<typeof recorded.soFar>> = [];
    await act(async () => {
      rows = await recorded.soFar();
    });
    expect(recorded.broke).not.toHaveBeenCalled();
    // Asking is leaving the app and coming back, which starts a look of its
    // own: it is over before anything else is done.
    await after(3_000);
    return rows
      .filter(({ kind }) => kind === "check")
      .map(({ name, code }) => `${name}: ${code}`);
  };

  it("looks at what comes in while it is open", async () => {
    liveRoster.unnamed = "u3";
    const right = [by("u2", 1), by("u2", 2)];
    const redraw = await open(right);
    expect(await said()).toEqual([]);
    redraw([...right, by("u3", 3), by("u2", 0)]);
    await after(3_000);
    expect(await said()).toEqual([
      "messages-in-order: out-of-order",
      "real-names: message",
    ]);
  });

  it("looks at the rows again once it learns a name", async () => {
    holds([...HERE, member("u4", null)]);
    liveRoster.unnamed = "u4";
    await open([by("u4", 1)]);
    expect(await said()).toEqual([]);
    act(() => void holds([...HERE, member("u4", "Alex Kim")]));
    await after(3_000);
    expect(await said()).toEqual(["real-names: message"]);
  });

  it("looks at who is typing", async () => {
    liveRoster.unnamed = "u3";
    const redraw = await open([by("u2", 1)]);
    expect(await said()).toEqual([]);
    page.typingUsers = ["u3"];
    redraw();
    await after(3_000);
    expect(await said()).toEqual(["real-names: typing"]);
  });

  it("says nothing of somebody who wrote, and has left", async () => {
    await open([by("left-9", 1)]);
    expect(screen.getByText(memberFallbackLabel("left-9"))).toBeTruthy();
    await after(3_000);
    expect(await said()).toEqual([]);
  });

  describe("and what they just sent isn't where they can see it", () => {
    const read = Array.from({ length: 20 }, (_, minute) => by("u2", minute));
    /** Sends as the composer does. */
    const send = async () => {
      page.mark = { lastReadAt: read[1]!.created_at, count: 18 };
      const redraw = await open(read);
      act(
        () =>
          void (page.composer!.onSend as (text: string) => unknown)("words"),
      );
      const [, sent] = page.send.mock.lastCall!;
      gap = -200;
      redraw([
        ...read,
        by("u1", 30, {
          client_message_id: (sent as { clientMessageId: string })
            .clientMessageId,
          _status: "pending",
        }),
      ]);
    };

    it("says so", async () => {
      await send();
      await after(3_000);
      expect(await said()).toEqual(["mine-on-screen: below"]);
    });

    it.each([
      [
        "a search took them to another message",
        () => {
          fireEvent.click(
            screen.getByRole("button", { name: SIDE_PANE_WORDS.search }),
          );
          fireEvent.click(screen.getByRole("button", { name: "hit here" }));
        },
      ],
      [
        "they went to the first they hadn't read",
        () =>
          fireEvent.click(
            screen.getByRole("button", {
              name: newMessagesPillLabel(18, "up"),
            }),
          ),
      ],
    ])("says nothing once %s", async (_why, go) => {
      await send();
      go();
      await after(3_000);
      expect(await said()).toEqual([]);
    });
  });
});
