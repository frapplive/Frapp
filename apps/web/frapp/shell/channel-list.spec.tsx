import {
  fireEvent,
  render as renderPlain,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadsState } from "@repo/hooks/first-try";
import {
  sharedConversationFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import type { SharedConversations } from "@repo/hooks/shared-conversations-cache";

type Channel = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  photo_album_id?: string | null;
};
const state = vi.hoisted(() => ({
  channels: undefined as Channel[] | undefined,
  channelsFailed: false,
  categories: [] as { id: string; name: string }[] | undefined,
  categoriesFailed: false,
  /** Where the setup section over the list stands. */
  setup: "in" as ReadsState,
  /** Each time that section was mounted. */
  setupMounted: vi.fn(),
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  levels: [] as { channel_id: string; level: string }[] | undefined,
  levelsFailed: false,
  collapsed: [] as string[],
  filters: { unreadOnly: false, hideMuted: false },
  setCollapsed: vi.fn(),
  setFilter: vi.fn(),
  /** The `onError` each write hook was handed. */
  writeErrors: [] as (() => void)[],
  permissions: [] as string[],
  pick: vi.fn(),
  markRead: vi.fn(),
  reorder: vi.fn(),
  reorderCategories: vi.fn(),
  setAlbum: vi.fn(),
  threads: [] as unknown[],
  /** What the council shares with the member. */
  shared: undefined as SharedConversations | undefined,
  push: vi.fn(),
  /** The thread open beside the conversation, from the address. */
  threadId: null as string | null,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
// A new chapter's setup over the list has its own spec.
vi.mock("./setup-row", async () => {
  const { HomePlace } = await import("./home-place");
  const { useEffect } = await import("react");
  return {
    SetupRow: () => {
      useEffect(() => state.setupMounted(), []);
      return (
        <HomePlace part="setup" state={state.setup}>
          <p>Setup row</p>
        </HomePlace>
      );
    },
  };
});
vi.mock("@/lib/shell-cache/use-kept-copy", () => ({
  useKeepHomeHeights: () => vi.fn(),
}));
vi.mock("@repo/hooks/shell-look", async (original) => {
  const { shellLook } =
    await original<typeof import("@repo/hooks/shell-look")>();
  const chapter = { name: "Northfield", enabled_modules: {}, kind: "chapter" };
  return { useShellLook: () => shellLook(chapter, []) };
});
vi.mock("./open-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./open-channel")>()),
  useOpenChannel: () => ({
    channelId: null,
    threadId: state.threadId,
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
  usePathname: () => "/chat",
}));

// The row menu's model reads these inside `@repo/hooks`, so they are mocked
// where it imports them from too.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelNotificationPreferences: () => ({
    data: state.levels,
    isError: state.levelsFailed,
  }),
  useMarkChannelRead: () => ({ mutate: state.markRead }),
  // The writes the rail and its menus hold (no server here).
  useReorderChannels: () => ({
    mutateAsync: state.reorder,
    isPending: false,
  }),
  useCreateCategory: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateCategory: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteCategory: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useReorderCategories: () => ({
    mutateAsync: state.reorderCategories,
    isPending: false,
  }),
}));
vi.mock(
  "../../../../packages/hooks/src/use-chat-sidebar",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../../packages/hooks/src/use-chat-sidebar")
    >()),
    useSidebarPreferences: () => ({
      pinnedIds: new Set<string>(),
      collapsed: new Set(state.collapsed),
      filters: state.filters,
    }),
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: vi.fn() }),
  }),
);
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  useSetChannelAlbum: () => ({ mutate: state.setAlbum, isPending: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => state.permissions,
}));
vi.mock("@repo/hooks/channel-notification-level", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/channel-notification-level")
  >()),
  useChannelNotificationWrites: () => ({
    pick: state.pick,
    muteFor: vi.fn(),
    unmute: vi.fn(),
  }),
}));

vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/shared-conversations")
  >()),
  useSharedConversations: () => ({ data: state.shared }),
  useAllUnread: () => ({ data: state.unread, isError: false }),
  useAllLevels: () => ({ data: state.levels, isError: state.levelsFailed }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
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
  return {
    ...actual,
    useChannels: () => ({
      data: state.channels,
      isError: state.channelsFailed,
      error: state.channelsFailed ? new TypeError("Failed to fetch") : null,
      isFetching: false,
      failureCount: state.channelsFailed ? 1 : 0,
      errorUpdateCount: state.channelsFailed ? 1 : 0,
      fetchStatus: "fetching",
      refetch: vi.fn(),
    }),
    useCategories: () => ({
      data: state.categories,
      failureCount: state.categoriesFailed ? 1 : 0,
      fetchStatus: state.categories ? "idle" : "fetching",
    }),
    // The threads under each channel (#5277), read as of now.
    useSidebarThreads: () => sidebarThreads(state.threads),
    // The other sections over the list, which have their own spec.
    useNowOrNextState: () => "in",
    useNeedsYouState: () => "in",
    useSidebarPreferences: () => ({
      pinnedIds: new Set<string>(),
      collapsed: new Set(state.collapsed),
      filters: state.filters,
    }),
    useSetSidebarFilter: (options?: { onError?: () => void }) => {
      if (options?.onError) state.writeErrors.push(options.onError);
      return { mutate: state.setFilter };
    },
    usePermissionList: () => state.permissions,
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: vi.fn() }),
    useMarkChannelRead: () => ({ mutate: state.markRead }),
    useChannelNotificationWrites: () => ({
      pick: state.pick,
      muteFor: vi.fn(),
      unmute: vi.fn(),
    }),
    useDeleteChannel: () => ({ mutate: vi.fn(), isPending: false }),
    useReorderChannels: () => ({
      mutateAsync: state.reorder,
      isPending: false,
    }),
    useSetSidebarSectionCollapsed: (options?: { onError?: () => void }) => {
      if (options?.onError) state.writeErrors.push(options.onError);
      return { mutate: state.setCollapsed };
    },
  };
});

import {
  CATEGORY_MENU_WORDS,
  CHANNEL_DETAILS_LABEL,
  CHANNEL_NOTIFICATIONS_LABEL,
  CHAPTER_CHANNELS_WORDS,
  COPY_CHANNEL_LINK_LABEL,
  FrappClientProvider,
  DELETE_CHANNEL_LABEL,
  EDIT_CHANNEL_LABEL,
  MARK_AS_READ_LABEL,
  newChannelHereLabel,
  FILTER_CHANNELS_LABEL,
  FILTER_CHANNELS_ON_LABEL,
  FOLD_ALL_LABEL,
  HIDE_MUTED_LABEL,
  SIDEBAR_SAVE_FAILED_LINE,
  UNFOLD_ALL_LABEL,
  UNREAD_ONLY_LABEL,
} from "@repo/hooks";
import {
  CHANNEL_ALBUM_WORDS,
  CHANNEL_LIST_WORDS,
  CONVERSATION_MENU_WORDS,
  categorySectionKey,
  UNREAD_JUMP_WORDS,
  showAllLabel,
} from "@repo/validation";
import {
  KeptShellContextProvider,
  keptShellFrom,
} from "@repo/hooks/kept-shell";
import { ChannelList } from "./channel-list";

/**
 * The writes the rail's menus and drag hold reach a client that never
 * answers: nothing here goes to a server.
 */
function render(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, enabled: false } },
  });
  const never = () => new Promise(() => {});
  const client = {
    GET: never,
    POST: never,
    PATCH: never,
    PUT: never,
    DELETE: never,
  };
  return renderPlain(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <FrappClientProvider client={client as never}>
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
  });
}

const channel = (
  id: string,
  name: string,
  category_id: string | null = null,
): Channel => ({
  id,
  name,
  type: "TEXT",
  category_id,
});

/** The channel list (R6Side), as drawn. */
describe("the channel list", () => {
  beforeEach(() => {
    state.channels = [];
    state.channelsFailed = false;
    state.categories = [];
    state.categoriesFailed = false;
    state.setup = "in";
    state.unread = [];
    state.levels = [];
    state.levelsFailed = false;
    state.collapsed = [];
    state.filters = { unreadOnly: false, hideMuted: false };
    state.setCollapsed.mockReset();
    state.setFilter.mockReset();
    state.writeErrors = [];
    state.permissions = [];
    state.pick.mockReset();
    state.markRead.mockReset();
    state.reorder.mockReset();
    state.reorder.mockResolvedValue(undefined);
    state.reorderCategories.mockReset().mockResolvedValue(undefined);
    state.setAlbum.mockReset();
    toast.mockReset();
    state.threads = [];
    state.shared = undefined;
    state.push.mockReset();
    state.threadId = null;
  });

  it("puts a chapter's first two channels under one heading on day one", () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { expanded: true })).toHaveTextContent(
      CHANNEL_LIST_WORDS.channels,
    );
    expect(
      screen.getByRole("button", { name: "announcements" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "everyone" }),
    ).toBeInTheDocument();
  });

  it("heads its sections from the kept copy while the categories are out (#8691)", () => {
    state.channels = [{ ...channel("a", "announcements"), category_id: "k1" }];
    state.categories = undefined;
    const kept = keptShellFrom(
      (part) =>
        part === "categories"
          ? [{ id: "k1", name: "Chapter", display_order: 0 }]
          : undefined,
      null,
    );
    const list = (
      <KeptShellContextProvider value={kept}>
        <ChannelList openChannelId={null} onOpen={vi.fn()} />
      </KeptShellContextProvider>
    );
    const { rerender } = render(list);
    expect(screen.getByRole("button", { expanded: true })).toHaveTextContent(
      "Chapter",
    );
    // The live answer wins the moment it lands.
    state.categories = [{ id: "k1", name: "Committees" }];
    rerender(
      <KeptShellContextProvider value={kept}>
        <ChannelList openChannelId={null} onOpen={vi.fn()} />
      </KeptShellContextProvider>,
    );
    expect(screen.getByRole("button", { expanded: true })).toHaveTextContent(
      "Committees",
    );
  });

  it("waits for its headings on a first visit, but not once they failed (#7607)", () => {
    state.channels = [channel("a", "announcements")];
    state.categories = undefined;
    const list = <ChannelList openChannelId={null} onOpen={vi.fn()} />;
    const { rerender } = render(list);
    expect(screen.queryByRole("button", { name: "announcements" })).toBeNull();
    expect(screen.getByRole("status")).toBeInTheDocument();
    state.categoriesFailed = true;
    rerender(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: "announcements" }),
    ).toBeInTheDocument();
  });

  it("lands with the sections over it on a first visit, and waits for none on a later one (#8784)", () => {
    state.channels = [channel("a", "announcements")];
    state.setup = "coming";
    state.setupMounted.mockClear();
    const row = () => screen.queryByRole("button", { name: "announcements" });
    const { rerender, unmount } = render(
      <ChannelList openChannelId={null} onOpen={vi.fn()} />,
    );
    expect(row()).toBeNull();
    // Nor the line under them, which would move as they land.
    expect(screen.queryByRole("button")).toBeNull();
    state.setup = "in";
    rerender(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(row()).toBeInTheDocument();
    // Mounted anew, the sections would drop the reads they still have out.
    expect(state.setupMounted).toHaveBeenCalledOnce();
    unmount();

    state.setup = "coming";
    const kept = keptShellFrom(
      (part) => (part === "home" ? { setup: 0 } : undefined),
      null,
    );
    render(
      <KeptShellContextProvider value={kept}>
        <ChannelList openChannelId={null} onOpen={vi.fn()} />
      </KeptShellContextProvider>,
    );
    expect(row()).toBeInTheDocument();
  });

  it("holds the sections back until the channels are in on a first visit, but not once they failed (#8784)", () => {
    state.channels = undefined;
    const list = () => <ChannelList openChannelId={null} onOpen={vi.fn()} />;
    const { rerender, unmount } = render(list());
    // Over the bars, they would push them down.
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("Setup row")).toBeNull();
    state.channels = [channel("a", "announcements")];
    rerender(list());
    expect(screen.getByText("Setup row")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "announcements" }),
    ).toBeInTheDocument();
    unmount();

    state.channels = undefined;
    state.channelsFailed = true;
    render(list());
    expect(screen.getByText("Setup row")).toBeInTheDocument();
  });

  it("draws emoji in a channel's name as Noto's, keeping the words (#6735)", () => {
    state.channels = [channel("a", "socials 🎉")];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    const row = screen.getByRole("button", { name: "socials 🎉" });
    expect(row.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f389.png",
    );
  });

  it("leaves direct messages to the Messages page", () => {
    state.channels = [
      channel("a", "announcements"),
      { id: "d", name: "Jordan Hale", type: "DM" },
    ];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Jordan Hale/ })).toBeNull();
  });

  it("marks the open channel, and opens the one pressed", async () => {
    const onOpen = vi.fn();
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    render(<ChannelList openChannelId="a" onOpen={onOpen} />);
    expect(
      screen.getByRole("button", { name: "announcements" }),
    ).toHaveAttribute("aria-current", "page");
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "everyone" }));
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("counts only what addresses you, and says what is unread", () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    state.unread = [
      { channel_id: "a", unread_count: 4, mention_count: 2 },
      { channel_id: "b", unread_count: 1, mention_count: 0 },
    ];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    const mentioned = screen.getByRole("button", { name: /announcements/ });
    expect(mentioned).toHaveTextContent("2");
    expect(mentioned).toHaveAttribute("data-unread", "true");
    expect(screen.getByRole("button", { name: /everyone/ })).toHaveAttribute(
      "data-unread",
      "true",
    );
  });

  it("says an unread channel scrolled past above, and scrolls back to it (#7872)", async () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    state.unread = [{ channel_id: "a", unread_count: 1, mention_count: 0 }];
    // The list shows 100 to 300; the unread row sits above it.
    const rect = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const box =
          this.getAttribute("role") === "group"
            ? { top: 100, bottom: 300 }
            : { top: 0, bottom: 20 };
        return {
          ...box,
          left: 0,
          right: 0,
          width: 0,
          height: 0,
          x: 0,
          y: 0,
        } as DOMRect;
      });
    const scrolled = vi.spyOn(Element.prototype, "scrollTo");
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(
      screen.queryByRole("button", { name: UNREAD_JUMP_WORDS.below }),
    ).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: UNREAD_JUMP_WORDS.above }));
    expect(scrolled).toHaveBeenCalledTimes(1);
    rect.mockRestore();
    scrolled.mockRestore();
  });

  it("scrolls only the list to the next unread channel below it", async () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    state.unread = [{ channel_id: "b", unread_count: 1, mention_count: 0 }];
    const scrolled = vi.spyOn(Element.prototype, "scrollTo");
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    // jsdom lays nothing out, so every unread row reads as below the fold.
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: UNREAD_JUMP_WORDS.below }));
    expect(scrolled).toHaveBeenCalledTimes(1);
    const [list] = scrolled.mock.contexts as HTMLElement[];
    expect(list?.getAttribute("role")).toBe("group");
    expect(
      list?.contains(screen.getByRole("button", { name: /everyone/ })),
    ).toBe(true);
    scrolled.mockRestore();
  });

  // #6471: one rule with the phone. A muted channel's plain unread stays
  // quiet through a failed refetch of the levels, and every channel's does
  // while they have never loaded; a mention lights either way.
  it("keeps plain unread quiet while the levels are unknown or a refetch failed", () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    state.unread = [
      { channel_id: "a", unread_count: 4, mention_count: 2 },
      { channel_id: "b", unread_count: 1, mention_count: 0 },
    ];
    state.levels = undefined;
    const { unmount } = render(
      <ChannelList openChannelId={null} onOpen={vi.fn()} />,
    );
    expect(
      screen.getByRole("button", { name: /announcements/ }),
    ).toHaveAttribute("data-unread", "true");
    expect(
      screen.getByRole("button", { name: /everyone/ }),
    ).not.toHaveAttribute("data-unread");
    unmount();

    state.levels = [{ channel_id: "b", level: "off" }];
    state.levelsFailed = true;
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: /everyone/ }),
    ).not.toHaveAttribute("data-unread");
  });

  it("folds a category to its heading, saved to the account", async () => {
    state.categories = [{ id: "k1", name: "Committees" }];
    state.channels = [
      channel("a", "announcements"),
      channel("r", "recruitment", "k1"),
    ];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    const heading = screen
      .getAllByRole("button", { expanded: true })
      .find((button) => button.textContent?.includes("Committees"))!;
    await userEvent.setup().click(heading);
    expect(state.setCollapsed).toHaveBeenCalledWith(
      expect.objectContaining({ collapsed: true }),
    );
  });

  it("says plainly when the channels didn't load", () => {
    state.channels = undefined;
    state.channelsFailed = true;
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(screen.getByText(CHANNEL_LIST_WORDS.failed)).toBeInTheDocument();
  });

  it("turns its filters on from a symbol anyone can see, not only a right click (#6670)", async () => {
    state.categories = [{ id: "k1", name: "Committees" }];
    state.channels = [
      channel("a", "announcements"),
      channel("r", "recruitment", "k1"),
    ];
    const user = userEvent.setup();
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    await user.click(
      screen.getByRole("button", { name: FILTER_CHANNELS_LABEL }),
    );
    const menu = await screen.findByRole("menu");
    expect(
      [...menu.querySelectorAll('[role^="menuitem"]')].map(
        (row) => row.textContent,
      ),
    ).toEqual([UNREAD_ONLY_LABEL, HIDE_MUTED_LABEL, FOLD_ALL_LABEL]);
    await user.click(
      within(menu).getByRole("menuitemcheckbox", { name: UNREAD_ONLY_LABEL }),
    );
    expect(state.setFilter).toHaveBeenCalledWith({ unread_only: true });
  });

  it("opens the same entries from the keyboard, and on a right click", async () => {
    state.categories = [{ id: "k1", name: "Committees" }];
    state.channels = [
      channel("a", "announcements"),
      channel("r", "recruitment", "k1"),
    ];
    const user = userEvent.setup();
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    const words = (menu: HTMLElement) =>
      [...menu.querySelectorAll('[role^="menuitem"]')].map(
        (row) => row.textContent,
      );

    await user.tab();
    expect(
      screen.getByRole("button", { name: FILTER_CHANNELS_LABEL }),
    ).toHaveFocus();
    await user.keyboard("{Enter}");
    const fromKeys = words(await screen.findByRole("menu"));
    await user.keyboard("{Escape}");

    fireEvent.contextMenu(
      screen.getByRole("group", { name: CHANNEL_LIST_WORDS.list }),
    );
    expect(words(await screen.findByRole("menu"))).toEqual(fromKeys);
    expect(fromKeys).toEqual([
      UNREAD_ONLY_LABEL,
      HIDE_MUTED_LABEL,
      FOLD_ALL_LABEL,
    ]);
  });

  it("opens a channel's own menu on a right click on its row (#7833)", async () => {
    state.channels = [channel("a", "announcements")];
    state.unread = [{ channel_id: "a", unread_count: 2, mention_count: 0 }];
    state.levels = [{ channel_id: "a", level: "all" }];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    fireEvent.contextMenu(screen.getByText("announcements"));
    const menu = await screen.findByRole("menu");
    const words = [...menu.querySelectorAll('[role^="menuitem"]')].map(
      (row) => row.textContent ?? "",
    );
    // One order everywhere (#7899): details, notifications, mark read, pin
    // to the top, copy link. The rail has no Pinned messages row.
    expect(
      words.map((word) =>
        word.startsWith(CHANNEL_NOTIFICATIONS_LABEL)
          ? CHANNEL_NOTIFICATIONS_LABEL
          : word,
      ),
    ).toEqual([
      CHANNEL_DETAILS_LABEL,
      CHANNEL_NOTIFICATIONS_LABEL,
      CONVERSATION_MENU_WORDS.pinnedMessages,
      MARK_AS_READ_LABEL,
      CONVERSATION_MENU_WORDS.pinToTop,
      COPY_CHANNEL_LINK_LABEL,
    ]);
    // A member is offered nothing an officer does.
    expect(words).not.toContain(EDIT_CHANNEL_LABEL);
    expect(words).not.toContain(DELETE_CHANNEL_LABEL);
    expect(words).not.toContain(UNREAD_ONLY_LABEL);
    const user = userEvent.setup();
    await user.click(
      within(menu).getByRole("menuitem", { name: MARK_AS_READ_LABEL }),
    );
    expect(state.markRead).toHaveBeenCalledWith("a");
  });

  it.each([
    [CHANNEL_DETAILS_LABEL, "details"],
    [CONVERSATION_MENU_WORDS.pinnedMessages, "pinned"],
  ])("opens the channel, then its pane, for %s", async (name, pane) => {
    state.channels = [channel("r", "recruitment")];
    const onOpen = vi.fn();
    render(<ChannelList openChannelId={null} onOpen={onOpen} />);
    fireEvent.contextMenu(screen.getByText("recruitment"));
    await userEvent.click(await screen.findByRole("menuitem", { name }));
    expect(onOpen).toHaveBeenCalledWith("r");
    expect(state.push.mock.calls).toEqual([[`/chat?channel=r&pane=${pane}`]]);
  });

  it("gives an officer Edit, New channel there and Delete, last (#7833)", async () => {
    state.permissions = ["channels:create", "channels:manage"];
    state.categories = [{ id: "k1", name: "Committees" }];
    state.channels = [channel("r", "recruitment", "k1")];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    fireEvent.contextMenu(screen.getByText("recruitment"));
    const menu = await screen.findByRole("menu");
    const words = [...menu.querySelectorAll('[role^="menuitem"]')].map(
      (row) => row.textContent ?? "",
    );
    expect(words).toContain(EDIT_CHANNEL_LABEL);
    expect(words).toContain(newChannelHereLabel("Committees"));
    expect(words.at(-1)).toBe(DELETE_CHANNEL_LABEL);
    // Edit stands in for Channel details: one way in, not two.
    expect(words).not.toContain(CHANNEL_DETAILS_LABEL);
  });

  describe("a channel's photo album in its menu (#6438)", () => {
    const openMenu = async (
      photo_album_id: string | null,
      type = "PUBLIC",
      permissions: string[] = [],
    ) => {
      state.permissions = permissions;
      state.channels = [{ ...channel("a", "exec"), type, photo_album_id }];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      fireEvent.contextMenu(screen.getByText("exec"));
      return within(await screen.findByRole("menu"));
    };

    it("opens the album for anyone who reads the channel", async () => {
      const menu = await openMenu("al 1", "PRIVATE");
      await userEvent.click(
        menu.getByRole("menuitem", { name: CHANNEL_ALBUM_WORDS.open }),
      );
      expect(state.push).toHaveBeenCalledWith("/photos?album=al%201");
      expect(state.setAlbum).not.toHaveBeenCalled();
    });

    it("offers a member no album to make", async () => {
      const menu = await openMenu(null);
      expect(menu.queryByRole("menuitem", { name: /photo album/i })).toBeNull();
    });

    it("makes one for whoever manages channels, a locked channel's too, and opens it", async () => {
      const menu = await openMenu(null, "ROLE_GATED", ["channels:manage"]);
      await userEvent.click(
        menu.getByRole("menuitem", { name: CHANNEL_ALBUM_WORDS.make }),
      );
      expect(state.setAlbum).toHaveBeenCalledExactlyOnceWith(
        { channelId: "a", following: true },
        expect.anything(),
      );
      expect(state.push).not.toHaveBeenCalled();
      const answer = state.setAlbum.mock.lastCall?.[1] as {
        onSuccess: (made: { album: { id: string } }) => void;
        onError: (error: unknown) => void;
      };
      answer.onSuccess({ album: { id: "al2" } });
      expect(state.push).toHaveBeenCalledWith("/photos?album=al2");
      answer.onError(new TypeError("Failed to fetch"));
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining(CHANNEL_ALBUM_WORDS.makeFailed),
        }),
      );
    });
  });

  it("offers New channel there on a right click on a category's heading, to who can make one (#7833)", async () => {
    const id = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
    state.categories = [{ id, name: "Committees" }];
    state.channels = [channel("r", "recruitment", id)];
    const { unmount } = render(
      <ChannelList openChannelId={null} onOpen={vi.fn()} />,
    );
    // A member's right click on the heading keeps the list's filters.
    fireEvent.contextMenu(screen.getByText("Committees"));
    let menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent(UNREAD_ONLY_LABEL);
    expect(menu).not.toHaveTextContent(newChannelHereLabel("Committees"));
    unmount();
    state.permissions = ["channels:create", "channels:manage"];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    fireEvent.contextMenu(screen.getByText("Committees"));
    menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent(newChannelHereLabel("Committees"));
  });

  it("gives whoever manages channels a category's Rename, Permissions, and Delete last behind a line (#7899)", async () => {
    const id = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
    state.categories = [{ id, name: "Committees" }];
    state.channels = [channel("r", "recruitment", id)];
    const entries = (menu: HTMLElement) =>
      [...menu.querySelectorAll('[role^="menuitem"], [role="separator"]')].map(
        (row) =>
          row.getAttribute("role") === "separator"
            ? "—"
            : (row.textContent ?? ""),
      );
    // A chair without channels:manage (which the category's PATCH and
    // DELETE check) gets none of them: the heading keeps the list's filters.
    state.permissions = ["channels:create"];
    const { unmount } = render(
      <ChannelList openChannelId={null} onOpen={vi.fn()} />,
    );
    fireEvent.contextMenu(screen.getByText("Committees"));
    const chairs = entries(await screen.findByRole("menu"));
    expect(chairs).toContain(UNREAD_ONLY_LABEL);
    for (const word of Object.values(CATEGORY_MENU_WORDS))
      expect(chairs).not.toContain(word);
    unmount();
    state.permissions = ["channels:create", "channels:manage"];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    fireEvent.contextMenu(screen.getByText("Committees"));
    const menu = await screen.findByRole("menu");
    expect(entries(menu)).toEqual([
      newChannelHereLabel("Committees"),
      CATEGORY_MENU_WORDS.rename,
      CATEGORY_MENU_WORDS.access,
      "—",
      CATEGORY_MENU_WORDS.delete,
    ]);
    // Rename asks for the new name first, as Settings does.
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: CATEGORY_MENU_WORDS.rename }),
    );
    expect(
      await screen.findByRole("dialog", { name: CATEGORY_MENU_WORDS.rename }),
    ).toBeInTheDocument();
  });

  describe("the council's channels", () => {
    const presidents = sharedConversationFixture("p");
    beforeEach(() => {
      state.channels = [channel("a", "announcements")];
      state.shared = sharedListFixture([presidents]);
      state.levels = [{ channel_id: "p", level: "all" }];
    });

    it("come last, under the council's name, as any channel is", async () => {
      const onOpen = vi.fn();
      render(<ChannelList openChannelId={null} onOpen={onOpen} />);
      const list = screen.getByRole("group", { name: CHANNEL_LIST_WORDS.list });
      const text = list.textContent ?? "";
      expect(text.indexOf("State IFC")).toBeGreaterThan(
        text.indexOf("announcements"),
      );
      const row = screen.getByRole("button", { name: /Presidents/ });
      expect(row).toHaveTextContent(/^Presidents$/);
      await userEvent.click(row);
      expect(onOpen).toHaveBeenCalledWith("p");
    });

    it("offer nothing that changes the channel, to an officer too", async () => {
      state.permissions = ["channels:create", "channels:manage"];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      expect(
        screen
          .getAllByRole("button", { name: /^Reorder / })
          .map((grip) => grip.getAttribute("aria-label")),
      ).not.toContain("Reorder Presidents");
      fireEvent.contextMenu(screen.getByText("Presidents"));
      const menu = await screen.findByRole("menu");
      const words = [...menu.querySelectorAll('[role^="menuitem"]')].map(
        (row) => row.textContent ?? "",
      );
      expect(words).toEqual([
        CONVERSATION_MENU_WORDS.people,
        expect.stringContaining(CHANNEL_NOTIFICATIONS_LABEL),
        COPY_CHANNEL_LINK_LABEL,
      ]);
    });

    it("stay in Unread only while something is new there", () => {
      state.filters = { unreadOnly: true, hideMuted: false };
      state.unread = [{ channel_id: "p", unread_count: 1, mention_count: 0 }];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      expect(screen.getByText("Presidents")).toBeInTheDocument();
      expect(screen.queryByText("announcements")).toBeNull();
      // Both are what turning the filter off shows.
      expect(
        screen.getByRole("button", { name: showAllLabel(2) }),
      ).toBeInTheDocument();
    });
  });

  it("shows the + for a new channel only to who can make one (#7833)", () => {
    state.channels = [channel("a", "announcements")];
    const { unmount } = render(
      <ChannelList openChannelId={null} onOpen={vi.fn()} />,
    );
    expect(
      screen.queryByRole("button", { name: CHAPTER_CHANNELS_WORDS.newChannel }),
    ).toBeNull();
    unmount();
    state.permissions = ["channels:create", "channels:manage"];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: CHAPTER_CHANNELS_WORDS.newChannel }),
    ).toBeInTheDocument();
  });

  it("unfolds a folded section a filter hides too, as legacy and the phone do", async () => {
    state.categories = [
      { id: "k1", name: "Committees" },
      { id: "k2", name: "Social" },
    ];
    state.channels = [
      channel("a", "announcements"),
      channel("r", "recruitment", "k1"),
      channel("s", "socials", "k2"),
    ];
    // Committees has nothing new, so Unread only hides it.
    state.unread = [
      { channel_id: "a", unread_count: 1, mention_count: 0 },
      { channel_id: "s", unread_count: 1, mention_count: 0 },
    ];
    state.collapsed = [
      "channels",
      categorySectionKey("k1"),
      categorySectionKey("k2"),
    ];
    state.filters = { unreadOnly: true, hideMuted: false };
    const user = userEvent.setup();
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    await user.click(
      screen.getByRole("button", { name: FILTER_CHANNELS_ON_LABEL }),
    );
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: UNFOLD_ALL_LABEL,
      }),
    );
    expect(
      state.setCollapsed.mock.calls
        .map(([write]) => write)
        .sort((x, y) =>
          String(x.sectionKey).localeCompare(String(y.sectionKey)),
        ),
    ).toEqual(
      ["channels", categorySectionKey("k1"), categorySectionKey("k2")]
        .sort()
        .map((sectionKey) => ({ sectionKey, collapsed: false })),
    );
  });

  it("says a filter is on in the symbol's name and colour", () => {
    state.channels = [channel("a", "announcements")];
    state.filters = { unreadOnly: false, hideMuted: true };
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: FILTER_CHANNELS_ON_LABEL }),
    ).toHaveClass("ui-icon-button-frame--ink-on");
  });

  it("says so when a fold or a filter didn't save", () => {
    state.channels = [channel("a", "announcements")];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    // The filters' and the folds' writes, however often the list drew.
    const onErrors = [...new Set(state.writeErrors)];
    expect(onErrors.length).toBeGreaterThan(0);
    for (const onError of onErrors) onError();
    expect(toast).toHaveBeenCalledTimes(onErrors.length);
    expect(toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        line: SIDEBAR_SAVE_FAILED_LINE,
      }),
    );
  });
  // #7899 row 13: an officer drags channels into place in the rail, as the
  // phone's Arrange channels does; the grip's arrows move it a row.
  describe("arranging by drag", () => {
    const CAT = "0f6a3b4c-1d2e-4f50-8a9b-0c1d2e3f4a5b";
    beforeEach(() => {
      state.categories = [{ id: CAT, name: "Committees" }];
      state.channels = [
        channel("a", "announcements"),
        channel("b", "everyone"),
        channel("c", "rush", CAT),
      ];
    });

    it("gives no grip without channels:manage", () => {
      state.permissions = ["channels:create"];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      expect(screen.queryByRole("button", { name: /^Reorder / })).toBeNull();
    });

    it.each([
      ["are out, over the kept headings", false],
      ["failed", true],
    ])(
      "moves nothing while the live categories %s, so no channel loses its own (#9513)",
      (_, failed) => {
        state.permissions = ["channels:manage"];
        const kept = keptShellFrom(
          (part) =>
            part === "categories" && !failed
              ? [{ id: CAT, name: "Committees", display_order: 0 }]
              : undefined,
          null,
        );
        state.categories = undefined;
        state.categoriesFailed = failed;
        render(
          <KeptShellContextProvider value={kept}>
            <ChannelList openChannelId={null} onOpen={vi.fn()} />
          </KeptShellContextProvider>,
        );
        expect(screen.queryByRole("button", { name: /^Reorder / })).toBeNull();
        const row = screen.getByText("announcements").closest("button")!;
        const press = {
          button: 0,
          buttons: 1,
          pointerId: 1,
          pointerType: "mouse",
        };
        fireEvent.pointerDown(row, { ...press, clientX: 10, clientY: 10 });
        fireEvent.pointerMove(row, { ...press, clientX: 10, clientY: 60 });
        fireEvent.pointerUp(row, { ...press, clientX: 10, clientY: 60 });
        expect(state.reorder).not.toHaveBeenCalled();
      },
    );

    it("gives each channel a grip for an officer", () => {
      state.permissions = ["channels:manage"];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      expect(
        screen
          .getAllByRole("button", { name: /^Reorder / })
          .map((grip) => grip.getAttribute("aria-label")),
      ).toEqual(["Reorder announcements", "Reorder everyone", "Reorder rush"]);
    });

    it("moves a channel down a row with its grip's arrow, saving its section", () => {
      state.permissions = ["channels:manage"];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      fireEvent.keyDown(
        screen.getByRole("button", { name: "Reorder announcements" }),
        { key: "ArrowDown" },
      );
      expect(state.reorder).toHaveBeenCalledWith({
        category_id: null,
        channel_ids: ["b", "a"],
      });
    });

    it("moves a channel over a heading into that category", () => {
      state.permissions = ["channels:manage"];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      fireEvent.keyDown(screen.getByRole("button", { name: "Reorder rush" }), {
        key: "ArrowUp",
      });
      expect(state.reorder).toHaveBeenCalledWith({
        category_id: null,
        channel_ids: ["a", "b", "c"],
      });
    });

    it("drags a channel by its row, and the click that ends the drag opens nothing (Paul, 12-14)", () => {
      state.permissions = ["channels:manage"];
      const onOpen = vi.fn();
      render(<ChannelList openChannelId={null} onOpen={onOpen} />);
      const row = screen.getByText("announcements").closest("button")!;
      const press = {
        button: 0,
        buttons: 1,
        pointerId: 1,
        pointerType: "mouse",
      };
      fireEvent.pointerDown(row, { ...press, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(row, { ...press, clientX: 10, clientY: 60 });
      fireEvent.pointerUp(row, { ...press, clientX: 10, clientY: 60 });
      fireEvent.click(row);
      expect(state.reorder).toHaveBeenCalled();
      expect(onOpen).not.toHaveBeenCalled();
    });

    it("keeps a press that barely moves a click that opens the channel", () => {
      state.permissions = ["channels:manage"];
      const onOpen = vi.fn();
      render(<ChannelList openChannelId={null} onOpen={onOpen} />);
      const row = screen.getByText("announcements").closest("button")!;
      const press = {
        button: 0,
        buttons: 1,
        pointerId: 1,
        pointerType: "mouse",
      };
      fireEvent.pointerDown(row, { ...press, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(row, { ...press, clientX: 11, clientY: 12 });
      fireEvent.pointerUp(row, { ...press, clientX: 11, clientY: 12 });
      fireEvent.click(row);
      expect(state.reorder).not.toHaveBeenCalled();
      expect(onOpen).toHaveBeenCalledWith("a");
    });

    describe("a category by its heading (Paul, 2027-01-01)", () => {
      const OTHER = "1f6a3b4c-1d2e-4f50-8a9b-0c1d2e3f4a5b";
      const mouse = {
        button: 0,
        buttons: 1,
        pointerId: 1,
        pointerType: "mouse",
        clientX: 10,
      };
      const heading = (name: string) =>
        screen.getByText(name).closest("button")!;
      beforeEach(() => {
        state.permissions = ["channels:manage"];
        state.categories = [
          { id: CAT, name: "Committees" },
          { id: OTHER, name: "Cabinet" },
        ];
        state.channels = [...state.channels!, channel("d", "exec", OTHER)];
      });

      it("drags the category with its channels, and the click that ends it folds nothing", () => {
        render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
        const cabinet = heading("Cabinet");
        expect(cabinet).toHaveAttribute("aria-expanded", "true");
        fireEvent.pointerDown(cabinet, { ...mouse, clientY: 100 });
        fireEvent.pointerMove(cabinet, { ...mouse, clientY: 90 });
        // Held, it is drawn folded, with how many channels go with it.
        expect(heading("Cabinet")).toHaveAttribute("aria-expanded", "false");
        expect(heading("Cabinet")).toHaveTextContent(/^Cabinet1$/);
        expect(heading("Committees")).toHaveAttribute("aria-expanded", "true");
        fireEvent.pointerUp(cabinet, { ...mouse, clientY: 90 });
        fireEvent.click(cabinet);
        expect(state.reorderCategories).toHaveBeenCalledWith([OTHER, CAT]);
        expect(state.reorder).not.toHaveBeenCalled();
        expect(state.setCollapsed).not.toHaveBeenCalled();
      });

      it("moves it a place with its grip's arrows, and says where it is", async () => {
        render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
        fireEvent.keyDown(
          screen.getByRole("button", { name: "Reorder Committees" }),
          { key: "ArrowDown" },
        );
        expect(state.reorderCategories).toHaveBeenCalledWith([OTHER, CAT]);
        await waitFor(() =>
          expect(toast).toHaveBeenCalledWith(
            expect.objectContaining({
              line: "Moved Committees",
              spoken: "Committees moved to 2 of 2 categories",
            }),
          ),
        );
      });

      it("is still held when a message comes in a folded category", () => {
        state.collapsed = [categorySectionKey(CAT)];
        const list = () => (
          <ChannelList openChannelId={null} onOpen={vi.fn()} />
        );
        const { rerender } = render(list());
        const inside = state.channels!.find(
          (each) => each.category_id === CAT,
        )!;
        expect(screen.queryByText(inside.name)).toBeNull();
        fireEvent.pointerDown(heading("Cabinet"), { ...mouse, clientY: 100 });
        fireEvent.pointerMove(heading("Cabinet"), { ...mouse, clientY: 90 });
        state.unread = [
          { channel_id: inside.id, unread_count: 1, mention_count: 0 },
        ];
        rerender(list());
        expect(heading("Cabinet")).toHaveAttribute("aria-expanded", "false");
        expect(screen.queryByText(inside.name)).toBeNull();
        fireEvent.pointerUp(heading("Cabinet"), { ...mouse, clientY: 90 });
        expect(state.reorderCategories).toHaveBeenCalledWith([OTHER, CAT]);
        // Moved, the list draws it.
        state.categories = [...state.categories!].reverse();
        rerender(list());
        expect(screen.getByText(inside.name)).toBeInTheDocument();
      });

      it("leaves the headings alone for a finger, and for anyone else", () => {
        const touch = { ...mouse, pointerType: "touch" };
        const { unmount } = render(
          <ChannelList openChannelId={null} onOpen={vi.fn()} />,
        );
        fireEvent.pointerDown(heading("Cabinet"), { ...touch, clientY: 100 });
        fireEvent.pointerMove(heading("Cabinet"), { ...touch, clientY: 50 });
        fireEvent.pointerUp(heading("Cabinet"), { ...touch, clientY: 50 });
        unmount();
        state.permissions = [];
        render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
        fireEvent.pointerDown(heading("Cabinet"), { ...mouse, clientY: 100 });
        fireEvent.pointerMove(heading("Cabinet"), { ...mouse, clientY: 50 });
        fireEvent.pointerUp(heading("Cabinet"), { ...mouse, clientY: 50 });
        expect(state.reorderCategories).not.toHaveBeenCalled();
      });
    });

    it("keeps the keyboard on a channel that leaves its category", () => {
      state.permissions = ["channels:manage"];
      const list = () => <ChannelList openChannelId={null} onOpen={vi.fn()} />;
      const { rerender } = render(list());
      const inside = state.channels!.find((each) => each.category_id === CAT)!;
      const grip = screen.getByRole("button", {
        name: `Reorder ${inside.name}`,
      });
      grip.focus();
      state.channels = state.channels!.map((each) =>
        each === inside ? { ...each, category_id: null } : each,
      );
      rerender(list());
      expect(grip).toHaveFocus();
    });

    it("lets a finger scroll past a row rather than drag it", () => {
      state.permissions = ["channels:manage"];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      const row = screen.getByText("announcements").closest("button")!;
      const touch = {
        button: 0,
        buttons: 1,
        pointerId: 2,
        pointerType: "touch",
      };
      fireEvent.pointerDown(row, { ...touch, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(row, { ...touch, clientX: 10, clientY: 80 });
      fireEvent.pointerUp(row, { ...touch, clientX: 10, clientY: 80 });
      expect(state.reorder).not.toHaveBeenCalled();
    });

    it("leaves a channel's # alone on hover", () => {
      state.permissions = ["channels:manage"];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      const hash = screen
        .getByText("announcements")
        .closest("button")!
        .querySelector("svg")!;
      expect(hash.getAttribute("class")).not.toMatch(/hover/);
    });

    it("shows the grip only to the keyboard, never on hover", () => {
      state.permissions = ["channels:manage"];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      const grip = screen.getByRole("button", {
        name: "Reorder announcements",
      });
      expect(grip.className).not.toMatch(/group-hover/);
      expect(grip.className).toMatch(/focus-visible:opacity-shown/);
    });

    it("draws no grips on Unread only, which has no headings", () => {
      state.permissions = ["channels:manage"];
      state.filters = { unreadOnly: true, hideMuted: false };
      state.unread = [{ channel_id: "a", unread_count: 1, mention_count: 0 }];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      expect(screen.queryByRole("button", { name: /^Reorder / })).toBeNull();
    });
  });

  /** Threads under their channel, as Discord lists them (#5277, #8210). */
  describe("threads", () => {
    const thread = (
      id: string,
      channelId: string,
      words: string,
      extra: Record<string, unknown> = {},
    ) => ({
      thread_root_id: id,
      channel_id: channelId,
      unread_count: 0,
      state: "following",
      last_reply_at: new Date().toISOString(),
      root: {
        id,
        channel_id: channelId,
        sender_id: "u1",
        content: words,
        kind: "text",
        created_at: new Date().toISOString(),
      },
      ...extra,
    });

    it("lists a channel's active threads under it, and none under one with none", () => {
      state.channels = [
        channel("a", "announcements"),
        channel("b", "everyone"),
      ];
      state.threads = [thread("t1", "b", "grill is in my garage")];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      const list = screen.getByRole("list", {
        name: CHANNEL_LIST_WORDS.threadsIn("#everyone"),
      });
      expect(
        within(list).getByRole("button", {
          name: "Thread: grill is in my garage, in #everyone",
        }),
      ).toHaveTextContent("grill is in my garage");
      expect(
        screen.queryByRole("list", {
          name: CHANNEL_LIST_WORDS.threadsIn("#announcements"),
        }),
      ).toBeNull();
    });

    it("makes an open thread the current row in its channel's place, as Discord does", () => {
      state.channels = [channel("b", "everyone")];
      state.threads = [
        thread("t1", "b", "grill is in my garage", { unread_count: 1 }),
      ];
      const { rerender } = render(
        <ChannelList openChannelId="b" onOpen={vi.fn()} />,
      );
      const row = screen.getByRole("button", { name: /^Thread: grill/ });
      // Not open: the channel is current, and the thread's news is unread.
      expect(screen.getByRole("button", { name: "everyone" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(row).toHaveAttribute("data-unread", "true");
      state.threadId = "t1";
      rerender(<ChannelList openChannelId="b" onOpen={vi.fn()} />);
      expect(
        screen.getByRole("button", { name: "everyone" }),
      ).not.toHaveAttribute("aria-current");
      expect(
        screen.getByRole("button", { name: /^Thread: grill/ }),
      ).toHaveAttribute("aria-current", "page");
      expect(
        screen.getByRole("button", { name: /^Thread: grill/ }),
      ).not.toHaveAttribute("data-unread");
    });

    it("opens the thread beside its channel", async () => {
      state.channels = [channel("b", "everyone")];
      state.threads = [thread("t1", "b", "grill is in my garage")];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      await userEvent
        .setup()
        .click(screen.getByRole("button", { name: /^Thread: grill/ }));
      expect(state.push).toHaveBeenCalledWith("/chat?channel=b&thread=t1");
    });

    it("reads a thread with new replies as unread, and keeps its channel on Unread only", () => {
      state.channels = [
        channel("a", "announcements"),
        channel("b", "everyone"),
      ];
      state.filters = { unreadOnly: true, hideMuted: false };
      state.threads = [
        thread("t1", "b", "grill is in my garage", { unread_count: 2 }),
      ];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      expect(
        screen.getByRole("button", {
          name: "Thread: grill is in my garage, in #everyone, 2 new",
        }),
      ).toHaveClass("ui-thread-row-frame--is-unread");
      expect(screen.getByRole("button", { name: "everyone" })).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "announcements" }),
      ).toBeNull();
    });

    it("reads a muted thread as faint", () => {
      state.channels = [channel("b", "everyone")];
      state.threads = [
        thread("t1", "b", "grill is in my garage", { state: "muted" }),
      ];
      render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
      expect(
        screen.getByRole("button", {
          name: "Thread: grill is in my garage, in #everyone, muted",
        }),
      ).toHaveClass("ui-thread-row-frame--is-muted");
    });
  });
});
