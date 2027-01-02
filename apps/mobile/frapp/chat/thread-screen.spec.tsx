import * as Sentry from "@sentry/react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { ComposerHold } from "@repo/chat-core/composer-hold";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOSE_SIGNUP_CONFIRM_LABEL,
  CLOSE_SIGNUP_LABEL,
} from "@repo/chat-core/signups";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";
import { UNREACHABLE_COPY } from "@repo/chat-core/jump";

const state = vi.hoisted(() => ({
  /** What holds the composer (`useComposerHold`, #8299). */
  hold: null as ComposerHold | null,
  isCouncil: false,
  channels: [] as Record<string, unknown>[],
  thread: {} as Record<string, unknown>,
  held: null as unknown,
  offline: false,
  permissions: [] as string[],
  reported: [] as unknown[],
  /** Whether the thread was told it is on screen when it was last drawn. */
  seen: null as unknown,
  toasts: [] as string[],
  writes: {} as Record<string, unknown>,
  viewerId: "u2" as string | null,
  /** The chapter as read, for a card's module gate (#7036). */
  chapter: undefined as unknown,
  /** Who can read the conversation (`useConversationReaders`). */
  readers: null as string[] | null,
  makeEvent: vi.fn(),
  /** Whom a card's Make the event is for (`find-time-schedule-screen.spec`). */
  makesEventFor: null as null | { channel: object; readers: string[] | null },
  blocked: new Set<string>(),
  /** Who the composer's `@` offers (`useMentionPickerSources`). */
  pickerMembers: [] as { user_id: string; display_name: string }[],
  gifsAvailable: true,
  /** Each refresh of a task's mentions list after a send (#7062). */
  refreshedMentions: [] as string[],
  /** What the sheet's Forward picker was handed (#7667). */
  forwardPicker: null as null | {
    open: boolean;
    onPick: (destination: {
      id: string;
      label: string;
      direct: boolean;
    }) => void;
  },
  replyPhotos: [
    {
      id: "a1",
      message_id: "r-photo",
      filename: "IMG_7.jpg",
      content_type: "image/jpeg",
      byte_size: 1024,
      width: 800,
      height: 600,
      download_url: "https://files.test/a1",
      preview_url: null,
    },
  ],
  requestUploadUrl: vi.fn(),
  sendLaterSchedule: vi.fn(),
  pickChatPhotos: vi.fn(),
  uploadChatPhoto: vi.fn(),
}));

/** The channel's next meeting (#7689), and its "Add to agenda". */
const meetingState = vi.hoisted(() => ({
  meeting: null as null | Record<string, unknown>,
  add: vi.fn(),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "member-a" }),
}));
vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  useChannelMeeting: () => meetingState.meeting,
  useMessageToAgenda: () => ({ add: meetingState.add, addingFrom: null }),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingSectionList } =
    await import("@/test/react-native-stub");
  // The emoji picker's sections are drawn, so a pick can be pressed (#6967).
  return { ...reactNativeStub, SectionList: RenderingSectionList };
});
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
// The press-and-hold menu a thread gained (#7590): its writes, and the
// pickers it hosts, which a spec never opens unless it holds a row.
vi.mock("@repo/hooks/use-message-reminders", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks/use-message-reminders")>(
    "@repo/hooks/use-message-reminders",
  )),
  useRemindMe: () => vi.fn(),
}));
vi.mock("./forward-picker", () => ({
  ForwardPicker: (props: NonNullable<typeof state.forwardPicker>) => {
    state.forwardPicker = props;
    return null;
  },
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
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ askAccess: "no" }),
}));
// Who is typing reads the roster's names and faces (`useTypingRow`).
/** On, the names and the roster catch-up are the real hooks (#8288). */
const liveRoster = vi.hoisted(() => ({ on: false }));
vi.mock("@repo/hooks/use-members", async (importOriginal) => {
  const real = await importOriginal<typeof import("@repo/hooks/use-members")>();
  // The same each time, as the hooks' are: new ones draw every row again.
  const names = {
    typistLabelFor: (id: string) =>
      ({ u1: "Jordan Ellis", u2: "Sam Rivera" })[id] ?? null,
    byId: { u1: "Jordan Ellis", u2: "Sam Rivera" },
    isPending: false,
    isError: false,
    nicknameFor: () => null,
    nameFor: (id: string) =>
      ({ u1: "Jordan Ellis", u2: "Sam Rivera" })[id] ?? null,
    chatNameFor: (id: string) =>
      ({ u1: "Jordan Ellis", u2: "Sam Rivera" })[id] ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
    roleColorFor: () => null,
  };
  const roster = { data: [] };
  return {
    ...real,
    useMemberDisplayNames: () =>
      liveRoster.on ? real.useMemberDisplayNames() : names,
    useChapterRoster: (...args: Parameters<typeof real.useChapterRoster>) =>
      liveRoster.on ? real.useChapterRoster(...args) : roster,
    useRosterCatchUp: (...args: Parameters<typeof real.useRosterCatchUp>) => {
      if (liveRoster.on) real.useRosterCatchUp(...args);
    },
  };
});
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelMembers: () => ({ data: undefined }),
  // Imported authors' own pictures (#1231): none here.
  useAuthorAvatars: () => ({ data: undefined }),
  useChannels: () => ({
    data: state.channels,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-background")>()),
  useHolidayFlair: () => false,
  useHanukkahCandles: () => null,
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => {
  const roles = { data: [] };
  return {
    ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
    useMentionRoles: () => roles,
  };
});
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
  const gates = await vi.importActual<
    typeof import("@repo/hooks/chapter-gates")
  >("@repo/hooks/chapter-gates");
  const typing = await vi.importActual<
    typeof import("@repo/hooks/use-typing-row")
  >("@repo/hooks/use-typing-row");
  const { betweenChaptersHooks } = await import("@/test/between-chapters");
  return {
    ...(await betweenChaptersHooks({
      useChannels: () => ({
        data: state.channels,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      }),
    })),
    ...names,
    ...gates,
    useTypingRow: typing.useTypingRow,
    // Send later's hook schedules through the API (`scheduled.spec.tsx`).
    useComposerHold: () => state.hold,
    useIsCouncil: () => state.isCouncil,
    useComposerSendLater: () => ({
      offline: false,
      schedule: state.sendLaterSchedule,
    }),
    useChapterAccent: () => null,
    useCurrentChapter: () => ({
      data: state.chapter,
      isError: false,
      isPending: state.chapter === undefined,
      fetchStatus: "idle",
      refetch: vi.fn(),
    }),
    useNow: () => Date.parse("2026-12-05T12:00:00Z"),
    // The press-and-hold menu a thread gained (#7590), and the reads its
    // rows and closed forms make.
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useReportMessage: () => ({ mutate: vi.fn(), isPending: false }),
    useToggleMessageGifFavorite: () => ({ mutate: vi.fn() }),
    useMemberByUserId: () => ({ data: undefined }),
    useTimeOutMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useLiftChatTimeout: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useMuteMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useUnmuteMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useBlockMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useRequestChatUploadUrls: () => ({
      mutateAsync: state.requestUploadUrl,
    }),
    // The reply's plus opens the photo + GIF menu.
    useGifAvailability: () => ({
      available: state.gifsAvailable,
      provider: "KLIPY",
    }),
    gifToSend: (gif: { id: string }, provider: string) => ({
      id: gif.id,
      provider,
    }),
    useGifFavorites: () => ({ isStarred: () => false }),
    useViewerUserId: () => state.viewerId,
    FrappClientProvider,
    useRosterCatchUp: members.useRosterCatchUp,
    useMemberDisplayNames: members.useMemberDisplayNames,
    useChannelMembers: () => ({ data: undefined }),
    useConversationReaders: () => state.readers,
    useNowDate: () => new Date("2026-12-05T12:00:00Z"),
    useAutoplayGifs: () => true,
    // Read only when a video's link has expired (`photo-viewer.spec.tsx`).
    useFreshMessageAttachments: () => ({ mutateAsync: vi.fn() }),
    // A reply's photos read like a channel row's (#7570). The same array
    // each render, as the query's cache hands back.
    useMessageAttachments: (_channel: string, messageId: string) =>
      messageId === "r-photo"
        ? { isPending: false, data: state.replyPhotos }
        : { isPending: true, data: undefined },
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
// The GIF picker reads these from their own files.
vi.mock("@repo/hooks/autoplay-gifs", () => ({ useAutoplayGifs: () => true }));
vi.mock("@repo/hooks/use-gifs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGifSearch: () => ({
    results: [
      {
        id: "g1",
        title: "Wave",
        preview: { url: "https://gifs.test/g1.webp", width: 1, height: 1 },
      },
    ],
    isLoading: false,
    isSearching: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useGifFavorites: () => ({
    favorites: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isStarred: () => false,
  }),
  useToggleGifFavorite: () => ({ mutate: vi.fn() }),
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
vi.mock("@repo/hooks/open-chat-transport", () => ({
  useReportOpenChatTransport: (status: unknown) => state.reported.push(status),
}));
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));
vi.mock("@/lib/chat/use-message-thread", () => ({
  useMessageThread: (...[, , , seen]: unknown[]) => {
    state.seen = seen;
    return state.thread;
  },
  useHeldChannelMessage: () => state.held,
}));
vi.mock("@/lib/chat/use-thread-row-writes", () => ({
  useThreadRowWrites: () => state.writes,
}));
vi.mock("@/lib/chat/attachment-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/attachment-upload")>()),
  pickChatPhotos: (...args: unknown[]) => state.pickChatPhotos(...args),
  // A pick's uploads: each photo runs this spec's own upload when its turn comes.
  uploadChatPick: (
    channelId: string,
    picked: readonly unknown[],
    requestUrl: unknown,
    options?: { forThread?: boolean },
  ) =>
    picked.map(
      (photo) => (onProgress: unknown) =>
        state.uploadChatPhoto(
          channelId,
          photo,
          requestUrl,
          onProgress,
          options,
        ),
    ),
  takeChatPhotoFor: vi.fn(async () => ({ ok: false, reason: "cancelled" })),
  recoverChatPhotos: vi.fn(async () => []),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@/lib/chat/use-thread-block-list", () => {
  const none = new Set<string>();
  let blockState = {
    status: "ready",
    ids: state.blocked,
    unblocked: none,
    cleared: none,
  };
  return {
    useThreadBlockList: (messages: ChatMessage[]) => {
      if (blockState.ids !== state.blocked) {
        blockState = { ...blockState, ids: state.blocked };
      }
      return {
        thread: {
          rows: messages.map((message) => ({ message, visibility: "visible" })),
          heldCount: 0,
        },
        blockState,
      };
    },
  };
});

import {
  ARCHIVED_CHANNEL_LINE,
  CHAT_CARD_WORDS,
  CHAT_PICKER_WORDS,
  COMPOSER_WORDS,
  CONTROL_WORDS,
  GIF_PICKER_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  REACTORS_WORDS,
  BETWEEN_WORDS,
  SIDE_PANE_WORDS,
  EMPTY_PLACES,
} from "@repo/validation";
import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import * as expoRouter from "expo-router";
import { receiveStagedForward } from "@repo/chat-core/staged-forward";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { FrappClientProvider } from "@repo/hooks";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { startTapTiming } from "@/lib/notifications/tap-timing";
import { ThreadScreen } from "@/frapp/chat/thread-screen";
import { AskCardForms } from "@/frapp/ask/ask-card-forms";
import { JumpLine } from "@/frapp/chat/jump-line";
import { channelPath } from "@/frapp/shell/places";
import { TopPlace } from "@repo/ui/phone/top-name";
import { FrappUi } from "@/frapp/ui/provider";
import { suggestRow } from "@/test/suggest-rows";
import { peopleAround } from "@/test/between-chapters";
import {
  sharedConversationFixture,
  sharedPersonFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import { drawnText, screenText } from "@/test/screen-text";

const { __blur: blur, __refocus: refocus } = expoRouter as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

let sequence = 0;
function message(
  sender: string,
  content: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  sequence += 1;
  const at = `2026-12-04T18:0${sequence}:00Z`;
  // The row as the API serves it, read the way the app reads one.
  return {
    ...normalizeRow({
      id: `m${sequence}`,
      client_message_id: `c${sequence}`,
      channel_id: "ch1",
      sender_id: sender,
      content,
      kind: "text",
      created_at: at,
      edited_at: null,
      deleted_at: null,
    }),
    ...extra,
  } as ChatMessage;
}

/** A reply in the thread under `m1`, as the API serves one. */
function reply(
  sender: string,
  content: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  return message(sender, content, { thread_root_id: "m1", ...extra });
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
 * A thread on the phone (#6979), pushed over its channel: web's
 * `ThreadPane` (`apps/web/frapp/chat/thread-pane.spec.tsx`) as a screen.
 * Today's thread hooks are stood in for; what is checked is what the screen
 * does with them, in web's words.
 */
describe("a thread on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.hold = null;
    state.isCouncil = false;
    scheduled.line = null;
    vi.clearAllMocks();
    state.pickerMembers = [];
    state.gifsAvailable = true;
    sequence = 0;
    state.channels = [
      { id: "ch1", name: "general", type: "TEXT", can_post: true },
    ];
    state.held = null;
    state.viewerId = "u2";
    state.chapter = undefined;
    state.readers = null;
    state.blocked = new Set();
    state.offline = false;
    state.reported = [];
    state.toasts = [];
    state.refreshedMentions = [];
    state.forwardPicker = null;
    state.requestUploadUrl = vi.fn(async () => ({
      upload_url: "https://upload.test/put",
      upload_token: "tok",
      storage_key: "k1",
    }));
    state.sendLaterSchedule = vi.fn(async () => undefined);
    state.pickChatPhotos = vi.fn(async () => ({
      status: "picked" as const,
      photos: [
        {
          uri: "file:///tmp/thread-shot.jpg",
          previewUri: "file:///tmp/thread-shot.jpg",
          filename: "thread-shot.jpg",
          contentType: "image/jpeg",
          byteSize: 2048,
          width: 800,
          height: 600,
        },
      ],
    }));
    state.uploadChatPhoto = vi.fn(
      async (
        channelId: string,
        photo: {
          filename: string;
          contentType: string;
          byteSize: number;
          width: number | null;
          height: number | null;
        },
        requestUrl: (arg: {
          channelId: string;
          filename: string;
          contentType: string;
          byteSize: number;
          forThread?: boolean;
        }) => Promise<{ storage_key: string; upload_token: string }>,
        _onProgress?: (fraction: number) => void,
        options?: { forThread?: boolean },
      ) => {
        const minted = await requestUrl({
          channelId,
          filename: photo.filename,
          contentType: photo.contentType,
          byteSize: photo.byteSize,
          forThread: options?.forThread,
        });
        return {
          status: "attached" as const,
          attachment: {
            storagePath: minted.storage_key,
            filename: photo.filename,
            contentType: photo.contentType,
            byteSize: photo.byteSize,
            width: photo.width ?? undefined,
            height: photo.height ?? undefined,
          },
        };
      },
    );
    state.writes = {
      react: vi.fn(async () => undefined),
      unreact: vi.fn(async () => undefined),
      edit: vi.fn(async () => undefined),
      flag: vi.fn(async () => undefined),
      reactionError: null,
      clearReactionError: vi.fn(),
    };
    state.thread = {
      connection: "live",
      root: message("u1", "Who's driving Friday?", {
        thread: { reply_count: 2, last_reply_at: null, recent_sender_ids: [] },
      } as Partial<ChatMessage>),
      followState: null,
      metaError: null,
      isLoading: false,
      isReadingReplies: false,
      repliesError: null,
      retryLoad: vi.fn(),
      refreshRoot: vi.fn(),
      messages: [reply("u2", "I can take four"), reply("u1", "Count me in")],
      hasOlder: false,
      isLoadingOlder: false,
      loadOlder: vi.fn(async () => ({ error: null })),
      typingUsers: [],
      setFollow: vi.fn(async () => undefined),
      send: vi.fn(async () => ({ error: null })),
      sendGif: vi.fn(async () => ({ error: null })),
      retry: vi.fn(async () => ({ error: null })),
      discard: vi.fn(),
      emitTyping: vi.fn(),
    };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const settled = vi.fn();
  const scrolls: { y?: number }[] = [];
  const toEnd = vi.fn();
  const screen = (rootId: string, messageId: string | null) => (
    <FrappUi>
      <ThreadScreen
        channelId="ch1"
        rootId={rootId}
        messageId={messageId}
        onMessageSettled={settled}
      />
    </FrappUi>
  );
  const draw = async (rootId = "m1", messageId: string | null = null) => {
    scrolls.length = 0;
    await act(async () => {
      tree = create(screen(rootId, messageId), {
        createNodeMock: (element) =>
          element.type === "ScrollView"
            ? {
                scrollTo: (to: { y?: number }) => scrolls.push(to),
                scrollToEnd: toEnd,
              }
            : null,
      });
    });
    return tree!;
  };
  const labelled = (label: string) =>
    tree!.root.findAll((node) => node.props.accessibilityLabel === label);
  const press = async (label: string) => {
    const node = tree!.root
      .findAll((each) => (each.type as unknown) === "Pressable")
      .find((each) => each.props.accessibilityLabel === label);
    if (!node) throw new Error(`No button "${label}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  const field = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === SIDE_PANE_WORDS.threadPlaceholder,
    );
  const type = async (words: string) =>
    act(async () => field().props.onChangeText(words));
  const sendButton = () =>
    tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .find((node) => node.props.accessibilityLabel === COMPOSER_WORDS.send)!;
  const more = () => tree!.root.findByType(TopPlace).props.entries;

  describe("someone who joined after the roster loaded (#8288)", () => {
    beforeEach(() => {
      liveRoster.on = true;
    });
    afterEach(() => {
      liveRoster.on = false;
    });
    const joined = () =>
      vi
        .fn()
        .mockResolvedValueOnce({ data: ROSTER, error: null })
        .mockResolvedValue({ data: [...ROSTER, JOINED], error: null });
    const screen = () => (
      <FrappUi>
        <ThreadScreen channelId="ch1" rootId="m1" />
      </FrappUi>
    );

    it("is named above their reply a moment after they post", async () => {
      const get = joined();
      const Roster = withRoster(get, "phone-reply");
      await act(async () => {
        tree = create(<Roster>{screen()}</Roster>);
      });
      await vi.waitFor(() => expect(get).toHaveBeenCalled());
      expect(get).toHaveBeenCalledTimes(1);
      state.thread = {
        ...state.thread,
        messages: [
          ...(state.thread.messages as ChatMessage[]),
          reply("new-joiner", "hi all"),
        ],
      };
      await act(async () => tree!.update(<Roster>{screen()}</Roster>));
      await vi.waitFor(() => expect(screenText(tree!)).toContain("Alex Kim"));
      expect(get).toHaveBeenCalledTimes(2);
    });

    it("is named above a first message the channel doesn't hold", async () => {
      state.thread = {
        ...state.thread,
        root: {
          ...(state.thread.root as ChatMessage),
          sender_id: "new-joiner",
        },
      };
      const Roster = withRoster(joined(), "phone-root");
      await act(async () => {
        tree = create(<Roster>{screen()}</Roster>);
      });
      await vi.waitFor(() => expect(screenText(tree!)).toContain("Alex Kim"));
    });
  });

  it("draws its title, the way back to the conversation, the first message, how many replied, and the replies", async () => {
    await draw();
    const text = screenText(tree!);
    // Its title is the first message's first line (#7602).
    // A suggestion under a reply opens its form over all of it.
    const forms = tree!.root.findByType(AskCardForms);
    expect(forms.findByType(TopPlace).props.title).toBe(
      "Who's driving Friday?",
    );
    expect(labelled("Back to # general").length).toBeGreaterThan(0);
    expect(text).toContain("Who's driving Friday?");
    expect(text).toContain(MESSAGE_WORDS.replies(2));
    expect(text).toContain("I can take four");
    expect(text).toContain("Count me in");
    // A reply holds no thread of its own: no summary under any row.
    expect(
      tree!.root.findAll(
        (node) => node.props.testID === "thread-summary.frame",
      ),
    ).toHaveLength(0);
  });

  it("opens the channel's sheet on a held reply, with no Reply, pin or Mark unread (#7590)", async () => {
    await draw();
    const row = tree!.root.findAll(
      (node) =>
        typeof node.props.onLongPress === "function" &&
        String(node.props.accessibilityLabel).includes("I can take four"),
    )[0];
    if (!row) throw new Error("No reply to hold");
    await act(async () => row.props.onLongPress());
    const rows = tree!.root
      .findAll((node) => node.props.accessibilityRole === "menuitem")
      .map((node) => node.props.accessibilityLabel as string);
    expect(rows).toContain(MESSAGE_MENU_WORDS.copyText);
    // The viewer's own reply: Delete in Report's place.
    expect(rows).toContain(MESSAGE_MENU_WORDS.delete);
    expect(rows).not.toContain(MESSAGE_MENU_WORDS.reply);
    expect(rows).not.toContain(MESSAGE_MENU_WORDS.pin);
    expect(rows).not.toContain(MESSAGE_MENU_WORDS.markUnread);
  });

  describe("a held row's Edit, Forward and Flag (#7667)", () => {
    const holdOn = async (words: string) => {
      const row = tree!.root
        .findAll(
          (node) =>
            typeof node.props.onLongPress === "function" &&
            String(node.props.accessibilityLabel).includes(words),
        )
        .at(0);
      if (!row) throw new Error(`No row holding "${words}"`);
      await act(async () => row.props.onLongPress());
    };
    const rows = () =>
      tree!.root
        .findAll((node) => node.props.accessibilityRole === "menuitem")
        .map((node) => node.props.accessibilityLabel as string);
    const router = () => vi.mocked(expoRouter.useRouter)();

    it("opens and closes without drawing any message again, as the channel's", async () => {
      await draw();
      expect(rowsDrawn.count).toBeGreaterThan(0);
      rowsDrawn.count = 0;
      await holdOn("Count me in");
      expect(rows()).toContain(MESSAGE_MENU_WORDS.copyText);
      expect(rowsDrawn.count).toBe(0);
      await press(CONTROL_WORDS.close);
      expect(rows()).toEqual([]);
      expect(rowsDrawn.count).toBe(0);
    });

    it("keeps the replies still under its menu, and lets go when the held one is deleted", async () => {
      await draw();
      const scrolls = () =>
        tree!.root.findAllByType(ScrollView)[0]!.props.scrollEnabled;
      expect(scrolls()).toBe(true);
      await holdOn("Count me in");
      expect(scrolls()).toBe(false);
      const replies = state.thread.messages as ChatMessage[];
      const gone = replies.find((one) => one.content === "Count me in")!;
      state.thread = {
        ...state.thread,
        messages: [
          ...replies.map((one) =>
            one === gone ? { ...one, is_deleted: true } : one,
          ),
          {
            ...gone,
            id: "late",
            client_message_id: "late",
            content: "Leaving at six",
          },
        ],
      };
      await act(async () => tree!.update(screen("m1", null)));
      expect(rows()).toEqual([]);
      expect(screenText(tree!)).toContain("Leaving at six");
      expect(scrolls()).toBe(true);
    });

    it("offers the channel's rows on a reply, in the channel's order, with no Copy link (#7033)", async () => {
      await draw();
      // Someone else's reply.
      await holdOn("Count me in");
      const others = rows();
      expect(others).toContain(MESSAGE_MENU_WORDS.forward);
      expect(others).toContain(MESSAGE_MENU_WORDS.flag);
      // A reply isn't in the channel's list, so it has no link of its own,
      // and holds no thread (web's thread pane, #7033).
      expect(others).not.toContain(MESSAGE_MENU_WORDS.copyLink);
      expect(others).not.toContain(MESSAGE_MENU_WORDS.replyInThread);
      expect(others).not.toContain(MESSAGE_MENU_WORDS.edit);
      // Forward right after the main rows' lead, as the channel's sheet.
      expect(others.indexOf(MESSAGE_MENU_WORDS.forward)).toBeLessThan(
        others.indexOf(MESSAGE_MENU_WORDS.copyText),
      );
      expect(others.indexOf(MESSAGE_MENU_WORDS.flag)).toBeGreaterThan(
        others.indexOf(MESSAGE_MENU_WORDS.copyText),
      );
    });

    it("keeps Copy link on the first message, which is the channel's own (#7033)", async () => {
      await draw();
      await holdOn("Who's driving Friday?");
      expect(rows()).toContain(MESSAGE_MENU_WORDS.copyLink);
    });

    it("edits the viewer's own reply in the composer and saves it through the thread's writes", async () => {
      await draw();
      await holdOn("I can take four");
      const own = rows();
      // Edit leads the viewer's own, in Reply's place.
      expect(own[0]).toBe(MESSAGE_MENU_WORDS.edit);
      await press(MESSAGE_MENU_WORDS.edit);
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.editing);
      expect(field().props.value).toBe("I can take four");
      await type("I can take five");
      const save = tree!.root
        .findAll((node) => (node.type as unknown) === "Pressable")
        .find(
          (node) => node.props.accessibilityLabel === COMPOSER_WORDS.saveEdit,
        )!;
      await act(async () => save.props.onPress());
      expect(state.writes.edit).toHaveBeenCalledWith(
        "m2",
        "I can take five",
        [],
        [],
      );
      // Never sent as a reply of its own.
      expect(state.thread.send).not.toHaveBeenCalled();
      // The edit leaves, the box is the thread's again, and the tasks the
      // new words link are read again (#7062).
      expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.editing);
      expect(field().props.value).toBe("");
      expect(state.refreshedMentions).toEqual(["I can take five"]);
    });

    it("closes an edit whose message is deleted underneath it", async () => {
      await draw();
      await holdOn("I can take four");
      await press(MESSAGE_MENU_WORDS.edit);
      expect(screenText(tree!)).toContain(COMPOSER_WORDS.editing);
      state.thread = {
        ...state.thread,
        messages: (state.thread.messages as ChatMessage[]).map((one) =>
          one.id === "m2" ? { ...one, is_deleted: true } : one,
        ),
      };
      await act(async () => tree!.update(screen("m1", null)));
      expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.editing);
      expect(field().props.value).toBe("");
    });

    it("offers no Edit on the first message where the member can only reply, as web's", async () => {
      // A read-only channel takes replies in a thread but no posts.
      state.channels = [
        {
          id: "ch1",
          name: "announcements",
          type: "TEXT",
          can_post: false,
          is_read_only: true,
        },
      ];
      state.thread = {
        ...state.thread,
        // The thread's own first message, as its address names it.
        root: message("u2", "Formal is Saturday", {
          id: "m1",
          thread: {
            reply_count: 1,
            last_reply_at: null,
            recent_sender_ids: [],
          },
        } as Partial<ChatMessage>),
        messages: [reply("u2", "Bring a date")],
      };
      await draw();
      await holdOn("Formal is Saturday");
      expect(rows()).not.toContain(MESSAGE_MENU_WORDS.edit);
      await act(async () => tree!.unmount());
      tree = undefined;
      await draw();
      await holdOn("Bring a date");
      expect(rows()).toContain(MESSAGE_MENU_WORDS.edit);
    });

    it("forwards a reply to another conversation, pushed over the thread with the message waiting", async () => {
      await draw();
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.forward);
      expect(state.forwardPicker?.open).toBe(true);
      await act(async () =>
        state.forwardPicker!.onPick({
          id: "ch2",
          label: "#rides",
          direct: false,
        }),
      );
      expect(router().push).toHaveBeenCalledWith(channelPath("ch2"));
      // The conversation picked takes it as it opens.
      const box = vi.fn();
      receiveStagedForward("ch2", box)();
      expect(box.mock.calls).toMatchObject([[{ messageId: "m3" }]]);
    });

    it("forwards to its own channel by going down to it, which takes the message", async () => {
      await draw();
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.forward);
      await act(async () =>
        state.forwardPicker!.onPick({
          id: "ch1",
          label: "#general",
          direct: false,
        }),
      );
      // Down to the channel, never a plain back: a thread opened from a
      // notification or the Threads list has something else under it.
      expect(router().dismissTo).toHaveBeenCalledWith(channelPath("ch1"));
      expect(router().back).not.toHaveBeenCalled();
      expect(router().push).not.toHaveBeenCalled();
      const box = vi.fn();
      receiveStagedForward("ch1", box)();
      expect(box.mock.calls).toMatchObject([[{ messageId: "m3" }]]);
    });

    it("flags a reply through the thread's writes, and says when that was refused", async () => {
      await draw();
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.flag);
      await press("Important");
      expect(state.writes.flag).toHaveBeenLastCalledWith("m3", "important");
      state.writes.flag = vi.fn(async () => {
        throw new Error("Couldn't flag message.");
      });
      await act(async () => tree!.unmount());
      tree = undefined;
      await draw();
      await holdOn("Count me in");
      await press(MESSAGE_MENU_WORDS.flag);
      await press("Important");
      expect(state.toasts.join(" ")).toContain("Couldn't change the flag");
    });
  });

  it("draws a reply's photo, as a channel row does (#7570)", async () => {
    state.thread = {
      ...state.thread,
      messages: [
        message("u2", "", {
          id: "r-photo",
          attachment_count: 1,
        } as Partial<ChatMessage>),
      ],
    };
    await draw();
    const photos = tree!.root.findAll(
      (node) =>
        node.props.testID === "message-files.photo" &&
        typeof node.type === "string",
    );
    expect(photos).toHaveLength(1);
    expect(photos[0]!.props.accessibilityLabel).toBe(
      MESSAGE_WORDS.openPhoto("IMG_7.jpg"),
    );
  });

  it("prefers the channel's copy of the first message, which its realtime keeps current", async () => {
    state.held = message("u1", "Who's driving Saturday?", { id: "m1" });
    await draw();
    expect(screenText(tree!)).toContain("Who's driving Saturday?");
    expect(screenText(tree!)).not.toContain("Who's driving Friday?");
  });

  it("sends a reply into the thread and empties the box", async () => {
    await draw();
    await type("On my way");
    expect(state.thread.emitTyping).toHaveBeenCalled();
    await act(async () => sendButton().props.onPress());
    expect(state.thread.send).toHaveBeenCalledWith(
      "On my way",
      undefined,
      [],
      undefined,
      [],
      [],
    );
    expect(field().props.value).toBe("");
    // The tasks a reply links are read again, as web's thread does (#7062).
    expect(state.refreshedMentions).toEqual(["On my way"]);
  });

  it("sends an @ pick beside the reply's words (#6996)", async () => {
    state.pickerMembers = [{ user_id: "u1", display_name: "Jordan Ellis" }];
    await draw();
    await act(async () => field().props.onFocus());
    await type("ride? @jo");
    const row = suggestRow(tree!.root, "Jordan Ellis");
    await act(async () => row.props.onPress());
    // A picked @ is drawn as a chip: the field's words are its runs then.
    expect(drawnText(field())).toBe("ride? @Jordan Ellis ");
    await act(async () => sendButton().props.onPress());
    expect(state.thread.send).toHaveBeenCalledWith(
      "ride? @Jordan Ellis",
      undefined,
      [{ user_id: "u1", label: "Jordan Ellis" }],
      undefined,
      [],
      [],
    );
  });

  it("keeps an unsent reply when the member goes back and opens the thread again", async () => {
    await draw("m1");
    await type("Half a thought");
    act(() => tree!.unmount());
    await draw("m1");
    expect(field().props.value).toBe("Half a thought");
    await type("");
  });

  it("follows the thread from its More, and offers Stop following once followed", async () => {
    await draw();
    expect(more()[0].label).toBe(SIDE_PANE_WORDS.follow);
    await act(async () => more()[0].onSelect());
    expect(state.thread.setFollow).toHaveBeenCalledWith("following");
    act(() => tree!.unmount());
    state.thread = { ...state.thread, followState: "following" };
    await draw();
    expect(more()[0].label).toBe(SIDE_PANE_WORDS.unfollow);
    await act(async () => more()[0].onSelect());
    expect(state.thread.setFollow).toHaveBeenCalledWith("none");
  });

  it("says when following didn't change", async () => {
    state.thread = {
      ...state.thread,
      setFollow: vi.fn(async () => Promise.reject(new Error("no"))),
    };
    await draw();
    await act(async () => more()[0].onSelect());
    expect(state.toasts).toContain(SIDE_PANE_WORDS.followFailed);
  });

  it("names a direct conversation's people, never the key it is stored under", async () => {
    state.channels = [
      {
        id: "ch1",
        name: "group-dm-1796000000000",
        type: "GROUP_DM",
        can_post: true,
        member_ids: ["u1", "u2"],
      },
    ];
    await draw();
    const place = tree!.root.findByType(TopPlace).props.place as string;
    expect(place).toMatch(/^Thread with /);
    expect(place).not.toContain("group-dm");
    expect(
      labelled(`Back to ${place.replace("Thread with ", "")}`),
    ).not.toHaveLength(0);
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

  it("says where the member can't reply, in place of the box", async () => {
    state.channels = [
      { id: "ch1", name: "general", type: "TEXT", can_post: false },
    ];
    scheduled.line = "Roses at 5, on Friday";
    await draw();
    expect(screenText(tree!)).toContain(COMPOSER_WORDS.readOnly);
    expect(screenText(tree!)).toContain("Roses at 5, on Friday");
    expect(
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.accessibilityLabel === SIDE_PANE_WORDS.threadPlaceholder,
      ),
    ).toHaveLength(0);
  });

  it("offers earlier replies, and says when they didn't load", async () => {
    state.thread = {
      ...state.thread,
      hasOlder: true,
      loadOlder: vi.fn(async () => ({ error: "down" })),
    };
    await draw();
    await press(SIDE_PANE_WORDS.earlierReplies);
    expect(state.thread.loadOlder).toHaveBeenCalled();
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.earlierFailed);
  });

  it("shows a load error with Try again when the thread can't be read", async () => {
    state.thread = { ...state.thread, root: null, metaError: new Error("x") };
    await draw();
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.threadFailed);
  });

  it("draws the thread's shape while it loads", async () => {
    state.thread = { ...state.thread, root: null };
    await draw();
    expect(labelled(SIDE_PANE_WORDS.threadLoading)).not.toHaveLength(0);
  });

  it("says when nobody has replied yet", async () => {
    state.thread = {
      ...state.thread,
      root: message("u1", "Anyone?"),
      messages: [],
    };
    await draw();
    expect(screenText(tree!)).toContain(EMPTY_PLACES.thread.line);
  });

  describe("opened at a reply (#8577)", () => {
    const rowOf = (id: string) =>
      tree!.root.findAll((node) => node.props.message?.id === id)[0]!;
    /** The phone measuring: the list, and a reply at 900 in it. */
    const measure = async (id: string) =>
      act(async () => {
        tree!.root
          .find((node) => (node.type as unknown) === "ScrollView")
          .props.onLayout({
            nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 600 } },
          });
        rowOf(id).parent!.props.onLayout({
          nativeEvent: { layout: { x: 0, y: 900, width: 390, height: 60 } },
        });
      });

    it("goes to the reply once, lights it, and takes it off the route", async () => {
      await draw("m1", "m2");
      await measure("m2");
      expect(rowOf("m2").props.lit).toBe(true);
      expect(rowOf("m3").props.lit).toBe(false);
      expect(scrolls).toHaveLength(1);
      // In view: under the top of the list, not past it.
      expect(scrolls[0]!.y).toBeGreaterThan(300);
      expect(scrolls[0]!.y).toBeLessThan(900);
      expect(settled).toHaveBeenCalled();
      await measure("m2");
      expect(scrolls).toHaveLength(1);
    });

    it("times the notification that opened it, until it goes to the reply or closes first (#9003)", async () => {
      const span = vi.mocked(Sentry.startInactiveSpan);
      const ended = () =>
        span.mock.calls.map(
          ([{ attributes }]) => attributes?.["notification_open.outcome"],
        );
      span.mockClear();
      recordRows();
      const tapped = () =>
        startTapTiming(
          "push",
          () => ({
            id: "push",
            category: "chat",
            was: "open",
            promises: null,
          }),
          { messageId: "m2", inThread: true },
        );
      tapped();
      await draw("m1", "m2");
      expect(ended()).toEqual(["shown"]);

      await act(async () => tree!.unmount());
      state.thread = { ...state.thread, messages: [], isLoading: true };
      tapped();
      await draw("m1", "m2");
      await act(async () => tree!.unmount());
      expect(ended()).toEqual(["shown", "left"]);
      setRecorder(null);
    });

    it("still follows the newest reply when the landing had nowhere to scroll", async () => {
      const list = () =>
        tree!.root.find((node) => (node.type as unknown) === "ScrollView");
      const keyboardOpens = () =>
        act(async () =>
          list().props.onLayout({
            nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 300 } },
          }),
        );
      // All of it is 980 tall, so its end shows with the reply in view, and
      // the list, already there, sends no scroll.
      await draw("m1", "m2");
      await act(async () => list().props.onContentSizeChange(390, 980));
      await measure("m2");
      toEnd.mockClear();
      await keyboardOpens();
      expect(toEnd).toHaveBeenCalledWith({ animated: false });
      act(() => tree!.unmount());

      // With plenty below the reply, the member stays where the link led.
      await draw("m1", "m2");
      await act(async () => list().props.onContentSizeChange(390, 3000));
      await measure("m2");
      toEnd.mockClear();
      await keyboardOpens();
      expect(toEnd).not.toHaveBeenCalled();
    });

    it("pages back for an older one, then goes to it", async () => {
      const older = reply("u1", "From last week");
      state.thread.hasOlder = true;
      state.thread.loadOlder = vi.fn(async () => {
        state.thread = {
          ...state.thread,
          hasOlder: false,
          messages: [older, ...(state.thread.messages as ChatMessage[])],
        };
        return { error: null };
      });
      await draw("m1", older.id);
      await act(async () => tree!.update(screen("m1", older.id)));
      await measure(older.id);
      expect(state.thread.loadOlder).toHaveBeenCalledTimes(1);
      expect(scrolls).toHaveLength(1);
      expect(rowOf(older.id).props.lit).toBe(true);
    });

    it("says why when the reply is gone", async () => {
      await draw("m1", "deleted-long-ago");
      expect(tree!.root.findByType(JumpLine).props.notice).toMatchObject({
        seeking: false,
      });
      expect(scrolls).toHaveLength(0);
    });

    it("says the replies didn't load when there are none to look in", async () => {
      state.thread.messages = [];
      state.thread.repliesError = "nope";
      state.thread.hasOlder = true;
      await draw("m1", "m2");
      expect(tree!.root.findByType(JumpLine).props.notice).toMatchObject({
        line: UNREACHABLE_COPY.unloaded,
      });
      act(() => tree!.unmount());

      // A later read that failed leaves the replies already here to look in.
      settled.mockClear();
      state.thread.messages = [reply("u2", "Bring a coat")];
      state.thread.hasOlder = false;
      await draw("m1", "deleted-long-ago");
      expect(tree!.root.findByType(JumpLine).props.notice).toMatchObject({
        line: UNREACHABLE_COPY.missing,
      });
    });

    it("keeps the link while the thread loads, and lets it go when it can't be read", async () => {
      state.thread.root = null;
      await draw("m1", "m2");
      expect(settled).not.toHaveBeenCalled();
      act(() => tree!.unmount());

      state.thread.metaError = new Error("nope");
      await draw("m1", "m2");
      expect(settled).toHaveBeenCalled();
      expect(scrolls).toHaveLength(0);
    });

    it("looks for nothing when the link names the first message", async () => {
      await draw("m1", "m1");
      expect(settled).not.toHaveBeenCalled();
      expect(scrolls).toHaveLength(0);
    });

    it("opens at the newest reply with none named", async () => {
      await draw();
      await measure("m2");
      expect(scrolls).toHaveLength(0);
      expect(settled).not.toHaveBeenCalled();
    });
  });

  it("reacts through the thread's writes, which name the row's home", async () => {
    const replies = state.thread.messages as ChatMessage[];
    replies[0] = { ...replies[0]!, reactions: { "reaction:👍": ["u1"] } };
    await draw();
    await press(MESSAGE_WORDS.reactedWith(1, "👍"));
    expect(state.writes.react).toHaveBeenCalledWith("m2", "👍");
  });

  it("takes the viewer's own reaction back from its chip", async () => {
    const replies = state.thread.messages as ChatMessage[];
    replies[0] = {
      ...replies[0]!,
      reactions: { "reaction:👍": ["u1", "u2"] },
    };
    await draw();
    await press(MESSAGE_WORDS.reactedWith(2, "👍"));
    expect(state.writes.unreact).toHaveBeenCalledWith("m2", "👍");
    expect(state.writes.react).not.toHaveBeenCalled();
  });

  it("opens the emoji picker from a reply's chips' +, and reacts in the chips' spelling (#6967)", async () => {
    const replies = state.thread.messages as ChatMessage[];
    replies[0] = { ...replies[0]!, reactions: { "reaction:👍": ["u1"] } };
    await draw();
    const search = () =>
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.accessibilityLabel === CHAT_PICKER_WORDS.searchEmoji,
      );
    expect(search()).toHaveLength(0);
    await press(MESSAGE_MENU_WORDS.react);
    expect(search()).toHaveLength(1);
    await act(async () => search()[0]!.props.onChangeText("thumbs up"));
    await press("thumbs up");
    expect(state.writes.react).toHaveBeenCalledWith("m2", "👍");
    expect(search()).toHaveLength(0);
  });

  it("opens the emoji picker from the first message's chips' + too (#6967)", async () => {
    state.thread = {
      ...state.thread,
      root: {
        ...(state.thread.root as ChatMessage),
        reactions: { "reaction:🎉": ["u1"] },
      },
    };
    await draw();
    await press(MESSAGE_MENU_WORDS.react);
    const search = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === CHAT_PICKER_WORDS.searchEmoji,
    );
    expect(search).toHaveLength(1);
  });

  it("shows who reacted to a reply, or the first message, on a chip's long-press (#6627)", async () => {
    const replies = state.thread.messages as ChatMessage[];
    replies[0] = { ...replies[0]!, reactions: { "reaction:👍": ["u1"] } };
    state.thread = {
      ...state.thread,
      root: {
        ...(state.thread.root as ChatMessage),
        reactions: { "reaction:🎉": ["u1", "u2"] },
      },
    };
    await draw();
    const chip = (label: string) =>
      tree!.root
        .findAll((node) => (node.type as unknown) === "Pressable")
        .find((node) => node.props.accessibilityLabel === label);
    expect(screenText(tree!)).not.toContain(REACTORS_WORDS.title);
    await act(async () =>
      chip(MESSAGE_WORDS.reactedWith(1, "👍"))!.props.onLongPress(),
    );
    expect(screenText(tree!)).toContain(REACTORS_WORDS.title);
    expect(chip(`${REACTORS_WORDS.title}, 👍`)).toBeDefined();
    // Named from the chapter's names, through the screen's own lookup.
    expect(
      drawnText(tree!.root.findByProps({ testID: "reactor-row-u1" })),
    ).toContain("Jordan Ellis");
    // Who reacted only shows, so it closes by an X.
    await act(async () => {
      const foot = tree!.root.findByProps({ testID: "sheet-foot" });
      foot
        .findAll(
          (node) =>
            node.props.accessibilityLabel === CONTROL_WORDS.close &&
            typeof node.props.onPress === "function",
        )[0]!
        .props.onPress();
    });
    expect(screenText(tree!)).not.toContain(REACTORS_WORDS.title);
    await act(async () =>
      chip(MESSAGE_WORDS.reactedWith(2, "🎉"))!.props.onLongPress(),
    );
    expect(chip(`${REACTORS_WORDS.title}, 🎉`)).toBeDefined();
  });

  it("says why a reply didn't send, and keeps it as a row to retry", async () => {
    const failed = message("u2", "Lost words", { _status: "failed" });
    state.thread = {
      ...state.thread,
      messages: [failed],
      retry: vi.fn(async () => ({ error: "No signal." })),
    };
    await draw();
    expect(screenText(tree!)).toContain("Lost words");
    await press(MESSAGE_WORDS.retry);
    expect(state.thread.retry).toHaveBeenCalledWith(failed.client_message_id);
    expect(state.toasts).toContain(
      `${SIDE_PANE_WORDS.replyNotSent} No signal.`,
    );
  });

  it("holds a reply offline and says why, since a reply has no outbox", async () => {
    state.offline = true;
    await draw();
    await type("Later");
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.offline);
    expect(sendButton().props.disabled).toBe(true);
    await type("");
  });

  it("is on screen, and reports its connection, only while it is the screen in front", async () => {
    await draw();
    expect(state.reported.at(-1)).toBe("live");
    expect(state.seen).toBe(true);
    act(() => blur());
    expect(state.reported.at(-1)).toBeNull();
    expect(state.seen).toBe(false);
    act(() => refocus());
    expect(state.reported.at(-1)).toBe("live");
    expect(state.seen).toBe(true);
  });

  it("keeps an unsent reply for the member who typed it, never the next one on the phone", async () => {
    await draw("m1");
    await type("Only mine");
    act(() => tree!.unmount());
    // Another member signs in on the same phone.
    state.viewerId = "u9";
    await draw("m1");
    expect(field().props.value).toBe("");
    act(() => tree!.unmount());
    state.viewerId = "u2";
    await draw("m1");
    expect(field().props.value).toBe("Only mine");
    await type("");
  });

  it("draws a blocked member's first message as one line, however the thread was reached", async () => {
    state.blocked = new Set(["u1"]);
    await draw();
    expect(screenText(tree!)).not.toContain("Who's driving Friday?");
  });

  it("takes no reaction where the member can't reply, as web", async () => {
    state.channels = [
      { id: "ch1", name: "general", type: "TEXT", can_post: false },
    ];
    const replies = state.thread.messages as ChatMessage[];
    replies[0] = { ...replies[0]!, reactions: { "reaction:👍": ["u1"] } };
    await draw();
    const chip = tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .find(
        (node) =>
          node.props.accessibilityLabel === MESSAGE_WORDS.reactedWith(1, "👍"),
      )!;
    // The tap is held still; who reacted stays open (#6627).
    expect(chip.props.onPress).toBeUndefined();
    expect(chip.props.accessibilityState).toMatchObject({ disabled: true });
    expect(typeof chip.props.onLongPress).toBe("function");
  });

  it("offers no reply in the audit log", async () => {
    state.channels = [
      {
        id: "ch1",
        name: "audit",
        type: "TEXT",
        can_post: true,
        is_audit_log: true,
      },
    ];
    await draw();
    expect(screenText(tree!)).toContain("Only Frapp posts here.");
  });

  it("says an archived conversation is archived, as the conversation does", async () => {
    state.channels = [
      {
        id: "ch1",
        name: "formal",
        type: "GROUP_DM",
        can_post: false,
        archived_at: "2026-12-01T00:00:00Z",
      },
    ];
    await draw();
    expect(screenText(tree!)).toContain(ARCHIVED_CHANNEL_LINE);
  });

  it("says when a reaction didn't land", async () => {
    state.writes = { ...state.writes, reactionError: "Couldn't react." };
    await draw();
    expect(state.toasts).toContain("Couldn't react.");
    expect(state.writes.clearReactionError).toHaveBeenCalled();
  });

  it("says once when a card's answer in the thread was refused (#7036)", async () => {
    state.writes = {
      ...state.writes,
      actionError: "That spot was just taken.",
      clearActionError: vi.fn(),
    };
    await draw();
    expect(
      state.toasts.filter((line) => line === "That spot was just taken."),
    ).toHaveLength(1);
    expect(state.writes.clearActionError).toHaveBeenCalledTimes(1);
  });

  it("says why a first reply didn't send", async () => {
    state.thread = {
      ...state.thread,
      send: vi.fn(async () => ({ error: "No signal." })),
    };
    await draw();
    await type("Hello");
    await act(async () => sendButton().props.onPress());
    expect(state.toasts).toContain(
      `${SIDE_PANE_WORDS.replyNotSent} No signal.`,
    );
  });

  it("says who is typing in the thread", async () => {
    state.thread = { ...state.thread, typingUsers: ["u1"] };
    await draw();
    expect(screenText(tree!)).toContain("Jordan Ellis");
    expect(screenText(tree!)).toMatch(/typing/);
  });

  it("keeps the newest reply in sight as the typing row or the keyboard opens, and leaves a member reading back (Paul, 2026-12-22)", async () => {
    await draw();
    const list = () =>
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "ScrollView" &&
          node.props.accessibilityLabel === SIDE_PANE_WORDS.thread,
      );
    const at = (y: number) =>
      act(async () =>
        list().props.onScroll({
          nativeEvent: {
            contentOffset: { y },
            contentSize: { height: 1000 },
            layoutMeasurement: { height: 400 },
          },
        }),
      );
    await at(600);
    toEnd.mockClear();
    await act(async () => list().props.onContentSizeChange(390, 1036));
    expect(toEnd).toHaveBeenCalledWith({ animated: false });
    // The keyboard opening makes the list itself shorter, and closing under
    // a drag gives the height back without taking the list from the finger.
    const tall = (height: number) =>
      act(async () =>
        list().props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
        }),
      );
    await tall(700);
    toEnd.mockClear();
    await tall(400);
    expect(toEnd).toHaveBeenCalledWith({ animated: false });
    toEnd.mockClear();
    await tall(700);
    expect(toEnd).not.toHaveBeenCalled();
    await at(200);
    toEnd.mockClear();
    await act(async () => list().props.onContentSizeChange(390, 1072));
    await tall(400);
    expect(toEnd).not.toHaveBeenCalled();
  });

  it("opens the GIF sheet from the reply's plus, and sends the pick in the thread", async () => {
    await draw();
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.gif);
    expect(labelled(GIF_PICKER_WORDS.label)).not.toHaveLength(0);
    await press(GIF_PICKER_WORDS.send("Wave"));
    expect(state.thread.sendGif).toHaveBeenCalledWith({
      id: "g1",
      provider: "KLIPY",
    });
  });

  it("says why a GIF reply didn't send", async () => {
    state.thread = {
      ...state.thread,
      sendGif: vi.fn(async () => ({ error: "No signal." })),
    };
    await draw();
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.gif);
    await press(GIF_PICKER_WORDS.send("Wave"));
    expect(state.toasts).toContain(
      `${SIDE_PANE_WORDS.replyNotSent} No signal.`,
    );
  });

  it("offers no plus offline, and keeps photo attach when GIF search isn't set up", async () => {
    state.offline = true;
    await draw();
    expect(labelled(COMPOSER_WORDS.add)).toHaveLength(0);
    expect(labelled(COMPOSER_WORDS.sendGif)).toHaveLength(0);
    act(() => tree?.unmount());
    state.offline = false;
    state.gifsAvailable = false;
    await draw();
    expect(labelled(COMPOSER_WORDS.add)).not.toHaveLength(0);
    await press(COMPOSER_WORDS.add);
    expect(labelled(COMPOSER_WORDS.photos)).not.toHaveLength(0);
    expect(labelled(COMPOSER_WORDS.gif)).toHaveLength(0);
    // A thread's reply has nothing to make: no pills.
    expect(
      tree!.root.findAll((node) => node.props.testID === "composer-pills"),
    ).toHaveLength(0);
  });
  it("answers a card in the thread through the channel's act, and counts its readers (#7036)", async () => {
    const actOnCard = vi.fn(async () => undefined);
    state.writes = { ...state.writes, act: actOnCard };
    state.chapter = { enabled_modules: {}, subscription_status: "active" };
    state.readers = Array.from({ length: 47 }, (_, index) => `p${index}`);
    state.thread = {
      ...state.thread,
      root: message("u1", "formal date", {
        kind: "poll",
        payload: {
          question: "formal date",
          options: [
            { id: "a", label: "april 11" },
            { id: "b", label: "april 18" },
          ],
          closes_at: "2026-12-07T21:00:00Z",
        },
        actions: [
          {
            id: "v1",
            message_id: "m4",
            user_id: "u1",
            action_type: "vote",
            payload: { option_id: "a" },
            created_at: "2026-12-04T18:00:00Z",
          },
        ],
        thread: { reply_count: 2, last_reply_at: null, recent_sender_ids: [] },
      } as Partial<ChatMessage>),
    };
    await draw((state.thread.root as ChatMessage).id);
    expect(screenText(tree!)).toContain("1 of 47 voted");
    // Make the event from here invites the same people (#9181).
    expect(state.makesEventFor?.readers).toBe(state.readers);
    await press(CHAT_CARD_WORDS.option("april 18", 0, 0));
    const rootId = (state.thread.root as ChatMessage).id;
    expect(actOnCard).toHaveBeenCalledWith(rootId, "vote", {
      option_id: "b",
    });
  });

  it("closes its own sign-up early from the held card, through the thread's write (#7590)", async () => {
    const closeCard = vi.fn(async () => undefined);
    state.writes = { ...state.writes, closeCard };
    state.chapter = { enabled_modules: {}, subscription_status: "active" };
    state.thread = {
      ...state.thread,
      root: message("u2", "Car wash", {
        kind: "signup",
        payload: {
          title: "Car wash",
          slots: [{ id: "s1", label: "Friday", capacity: 2 }],
        },
        actions: [],
        thread: { reply_count: 2, last_reply_at: null, recent_sender_ids: [] },
      } as Partial<ChatMessage>),
    };
    const rootId = (state.thread.root as ChatMessage).id;
    await draw(rootId);
    // The first message's card, which holds its own press (`openActions`).
    const held = tree!.root.findAll(
      (node) =>
        typeof node.props.onLongPress === "function" &&
        node.props.accessibilityLabel === undefined,
    );
    await act(async () => held[0]!.props.onLongPress());
    await press(CLOSE_SIGNUP_LABEL);
    await press(CLOSE_SIGNUP_CONFIRM_LABEL);
    expect(closeCard).toHaveBeenCalledWith(rootId, "signup");
  });

  it("answers nothing in an archived channel's thread", async () => {
    const actOnCard = vi.fn(async () => undefined);
    state.writes = { ...state.writes, act: actOnCard };
    state.chapter = { enabled_modules: {}, subscription_status: "active" };
    state.channels = [
      {
        id: "ch1",
        name: "general",
        type: "TEXT",
        can_post: true,
        archived_at: "2026-12-01T00:00:00Z",
      },
    ];
    state.thread = {
      ...state.thread,
      root: message("u1", "formal date", {
        kind: "poll",
        payload: {
          question: "formal date",
          options: [
            { id: "a", label: "april 11" },
            { id: "b", label: "april 18" },
          ],
        },
        actions: [],
      } as Partial<ChatMessage>),
    };
    await draw((state.thread.root as ChatMessage).id);
    const option = tree!.root
      .findAll((each) => (each.type as unknown) === "Pressable")
      .find(
        (each) =>
          each.props.accessibilityLabel ===
          CHAT_CARD_WORDS.option("april 11", 0, 0),
      );
    expect(option?.props.disabled).toBe(true);
    expect(actOnCard).not.toHaveBeenCalled();
  });

  it("uploads a photo with forThread in a read-only announcement channel's thread and sends it", async () => {
    state.channels = [
      {
        id: "ch1",
        name: "announcements",
        type: "ANNOUNCEMENT",
        is_read_only: true,
        can_post: false,
        allow_thread_replies: true,
      },
    ];
    await draw();
    // No phone here to draw its library: the plus's row opens the whole one.
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.photos);
    expect(state.requestUploadUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: "ch1",
        forThread: true,
      }),
    );
    await act(async () => sendButton().props.onPress());
    expect(state.thread.send).toHaveBeenCalledWith(
      "",
      undefined,
      [],
      undefined,
      [],
      [
        expect.objectContaining({
          storagePath: "k1",
          filename: "thread-shot.jpg",
        }),
      ],
    );
  });

  it("carries staged photos when Send later schedules a thread reply", async () => {
    await draw();
    // No phone here to draw its library: the plus's row opens the whole one.
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.photos);
    await type("Check this photo later");
    await act(async () => sendButton().props.onLongPress());
    const inAnHour = tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .find((node) => drawnText(node).includes(SCHEDULE_COPY.inAnHour));
    expect(inAnHour).toBeDefined();
    await act(async () => inAnHour!.props.onPress());
    expect(state.sendLaterSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Check this photo later",
        attachments: [
          expect.objectContaining({
            storagePath: "k1",
            filename: "thread-shot.jpg",
          }),
        ],
      }),
    );
  });

  describe("between chapters", () => {
    const drawBetween = async (
      channel: Parameters<typeof sharedConversationFixture>[1] = {},
    ) => {
      state.channels = [
        {
          ...sharedConversationFixture("ch1", channel),
          council: { id: "ifc", name: "State IFC" },
        },
      ];
      state.thread = {
        ...state.thread,
        messages: [
          reply("kai", "Friday works", {
            from_chapter_id: "b",
            reactions: { "reaction:👍": ["kai"] },
          } as Partial<ChatMessage>),
        ],
      };
      const Around = await peopleAround(async () => ({
        data: {
          chapters: [
            { id: "b", name: "Beta Test", mark_text: "ΒΤ", color: "#6C2D7E" },
          ],
          people: [
            sharedPersonFixture("kai", { name: "Kai Brooks", chapter_id: "b" }),
          ],
        },
      }));
      await act(async () => {
        tree = create(<Around>{screen("m1", null)}</Around>);
      });
      await act(() => new Promise((answered) => setTimeout(answered)));
    };
    const fields = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput");
    const chip = () =>
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === MESSAGE_WORDS.reactedWith(1, "👍"),
      )[0]!;
    beforeEach(() => {
      liveRoster.on = true;
    });
    afterEach(() => {
      liveRoster.on = false;
    });

    it("names and tags who replied, and takes a reply now or not at all", async () => {
      scheduled.line = "Roses at 5, on Friday";
      await drawBetween();
      expect(screenText(tree!).split("\n")).toEqual(
        expect.arrayContaining(["Kai Brooks", "ΒΤ", "President"]),
      );
      expect(fields()).toHaveLength(1);
      expect(screenText(tree!)).not.toContain("Roses at 5, on Friday");
    });

    it("lets a chapter react under what its council announced, not reply", async () => {
      await drawBetween({
        type: "COUNCIL_ANNOUNCEMENTS",
        job: null,
        can_post: false,
      });
      expect(fields()).toEqual([]);
      expect(screenText(tree!)).toContain(BETWEEN_WORDS.onlyCouncil);
      await act(async () => chip().props.onPress());
      expect(state.writes.react).toHaveBeenCalled();
    });

    it("says why nobody can reply while Frapp has stopped them", async () => {
      state.hold = {
        kind: "stop",
        title: BETWEEN_WORDS.stopped,
        detail: "Until December 9",
        label: `${BETWEEN_WORDS.stopped}, until December 9`,
        endsAt: null,
      } as typeof state.hold;
      await drawBetween({ can_post: false });
      expect(screenText(tree!)).toContain(BETWEEN_WORDS.stopped);
      expect(fields()).toEqual([]);
      expect(chip().props.onPress).toBeUndefined();
    });

    it("gives a job's thread its composer back the moment a stop ends", async () => {
      await drawBetween({ can_post: false });
      expect(fields()).toHaveLength(1);
      expect(screenText(tree!)).not.toContain(BETWEEN_WORDS.onlyCouncil);
    });
  });
});
