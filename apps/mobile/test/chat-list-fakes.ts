import type { SharedConversations } from "@repo/hooks/shared-conversations-cache";
import { vi } from "vitest";

/**
 * The data the phone's channel list reads, faked once for every spec that
 * draws the real list (`frapp/chat/channel-list.tsx`): the list's own spec,
 * and Chat home drawn whole (`frapp/shell/chat-tab.spec.tsx`, #8114).
 *
 * A spec mocks `@repo/hooks` with {@link channelListHooks} and sets
 * {@link chatList} per test; {@link resetChatList} puts the two-channel
 * chapter of day one back.
 */
export type FakeChannel = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  hidden?: boolean;
  is_read_only?: boolean;
};

export const chatList = {
  channels: undefined as FakeChannel[] | undefined,
  channelsError: false,
  categories: [] as { id: string; name: string }[] | undefined,
  categoriesFailed: false,
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  /** `GET /v1/channels/latest`: the last thing said in each. */
  latest: [] as unknown[],
  levels: [] as { channel_id: string; level: string }[],
  collapsed: new Set<string>(),
  pinned: new Set<string>(),
  filters: { unreadOnly: false, hideMuted: false },
  setFilter: vi.fn(),
  setCollapsed: vi.fn(),
  writeErrors: [] as { hook: "filter" | "fold"; onError: () => void }[],
  refetch: vi.fn(),
  permissions: [] as string[],
  /** `GET /v1/threads`, for the rows under each channel (#5277). */
  threads: [] as unknown[],
  /** The conversations between chapters, and whether this is the council. */
  shared: undefined as SharedConversations | undefined,
  council: false,
};

export const fakeChannel = (
  id: string,
  name: string,
  category_id: string | null = null,
): FakeChannel => ({ id, name, type: "PUBLIC", category_id });

export function resetChatList() {
  chatList.channels = [fakeChannel("a", "general"), fakeChannel("b", "rides")];
  chatList.channelsError = false;
  chatList.categoriesFailed = false;
  chatList.categories = [
    { id: "k1", name: "Chapter" },
    { id: "k2", name: "Events" },
    { id: "k3", name: "Exec" },
  ];
  chatList.unread = [];
  chatList.pinned = new Set();
  chatList.latest = [];
  chatList.levels = [];
  chatList.collapsed = new Set();
  chatList.filters = { unreadOnly: false, hideMuted: false };
  chatList.writeErrors = [];
  chatList.permissions = [];
  chatList.threads = [];
  chatList.shared = undefined;
  chatList.council = false;
}
resetChatList();

/**
 * `@repo/hooks` as the channel list reads it: the shared sidebar rules real,
 * the reads from {@link chatList}. Each read hands back a new object each
 * draw, as TanStack Query's result does, so a list that keys its memos on
 * the wrapper rather than the data loops here as it did on the phone.
 */
export async function channelListHooks() {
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
  const sidebar = await vi.importActual<
    typeof import("@repo/hooks/channel-sidebar")
  >("@repo/hooks/channel-sidebar");
  const sections = await vi.importActual<
    typeof import("@repo/hooks/channel-sections")
  >("@repo/hooks/channel-sections");
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const badge = await vi.importActual<
    typeof import("@repo/hooks/channel-badge")
  >("@repo/hooks/channel-badge");
  const { councilSections, isSharedRow, sharedChannelLine } =
    await vi.importActual<typeof import("@repo/hooks/shared-conversations")>(
      "@repo/hooks/shared-conversations",
    );
  const sharedRows = () =>
    (chatList.shared?.councils ?? []).flatMap(({ channels }) => channels);
  return {
    councilSections,
    isSharedRow,
    sharedChannelLine,
    useSharedConversations: () => ({ data: chatList.shared }),
    useIsCouncil: () => chatList.council,
    ...sidebar,
    ...sections,
    ...badge,
    ARRANGE_CHANNELS_LABEL: "Arrange channels",
    CHAPTER_CHANNELS_WORDS: { newChannel: "New channel" },
    usePermissionList: () => chatList.permissions,
    useChapterAccent: () => null,
    // The chapter's chat background, warmed with the list (#8028).
    useChapterChatBackgroundWhile: () => ({ data: undefined }),
    previewNames: names.previewNames,
    useViewerUserId: () => "me",
    useMemberDisplayNames: () => ({
      nameFor: (id: string) => ({ u1: "Sam Abernathy" })[id],
    }),
    // The direct conversations' own reads.
    useChannelLatestMessages: () => ({ data: chatList.latest }),
    useChannelUnreadCounts: () => ({ data: chatList.unread, isError: false }),
    // What the swipe to the last conversation opens.
    useAllChannels: () => ({
      data: chatList.channels && [...chatList.channels, ...sharedRows()],
    }),
    useAllLatest: () => ({
      data: [
        ...chatList.latest,
        ...sharedRows().flatMap(({ latest }) => latest ?? []),
      ],
    }),
    useChannels: () => ({
      data: chatList.channels,
      isError: chatList.channelsError,
      isFetching: false,
      failureCount: chatList.channelsError ? 1 : 0,
      errorUpdateCount: chatList.channelsError ? 1 : 0,
      fetchStatus: chatList.channels ? "idle" : "fetching",
      error: new Error("down"),
      refetch: chatList.refetch,
    }),
    useCategories: () => ({
      data: chatList.categories,
      failureCount: chatList.categoriesFailed ? 1 : 0,
      fetchStatus: chatList.categories ? "idle" : "fetching",
    }),
    useSidebarThreads: () => sidebarThreads(chatList.threads),
    useAllUnread: () => ({
      data: chatList.unread && [
        ...chatList.unread,
        ...sharedRows().map(({ unread }) => unread),
      ],
      isError: false,
    }),
    useAllLevels: () => ({
      data: [
        ...chatList.levels,
        ...sharedRows().map(({ notification }) => notification),
      ],
      isError: false,
    }),
    useSidebarPreferences: () => ({
      pinnedIds: chatList.pinned,
      collapsed: chatList.collapsed,
      filters: chatList.filters,
    }),
    useSetSidebarFilter: (options?: { onError?: () => void }) => {
      if (options?.onError)
        chatList.writeErrors.push({ hook: "filter", onError: options.onError });
      return { mutate: chatList.setFilter };
    },
    useSetSidebarSectionCollapsed: (options?: { onError?: () => void }) => {
      if (options?.onError)
        chatList.writeErrors.push({ hook: "fold", onError: options.onError });
      return { mutate: chatList.setCollapsed };
    },
  };
}
