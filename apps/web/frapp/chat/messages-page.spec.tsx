import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  useEffect,
  useReducer,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import {
  FrappClientProvider,
  HIDDEN_CONVERSATIONS_LABEL,
  NEW_MESSAGE_TITLE,
} from "@repo/hooks";
import {
  CHANNEL_NOTIFICATIONS_LABEL,
  COPY_CHANNEL_LINK_LABEL,
  HIDE_CONVERSATION_LABEL,
  MARK_AS_READ_LABEL,
} from "@repo/hooks";
import {
  backLabel,
  BETWEEN_WORDS,
  CHANNEL_VIEW_WORDS,
  closeLabel,
  CONVERSATION_MENU_WORDS,
  ERROR_CARD_WORDS,
  MESSAGES_PAGE_WORDS,
  NEW_MESSAGE_WORDS,
  EMPTY_PLACES,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useOpen } from "@repo/ui/web/page-move";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ChatPage, MessagesPage } from "./chat-pages";
import { keepNewMessageDraft } from "@repo/chat-core/first-message";
import {
  receivedRequestFixture,
  sentRequestFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import { goBack, goForward, inShell, spotOf } from "@/tests/in-shell";
import { groupRow, outsideRow } from "@/tests/outside-row";

/**
 * Messages' own page (R6DMs, R15Messages; #6450): the pencil and the new
 * message it opens in the conversation's place, the empty list's way to
 * start one, and the conversations a member hid. The conversation and the
 * new message are stand-ins here; each has its own spec.
 */
const page = vi.hoisted(() => ({
  params: new URLSearchParams(),
  form: "wide" as "wide" | "narrow",
  channels: [] as unknown[],
  /** A list the order is made of is out for the first time. */
  coming: false,
  /** The list's last read failed; the rows it held stay. */
  listFailed: false,
  last: null as string | null,
  /** What is kept as the last one open. */
  wrote: vi.fn(),
  latest: [] as unknown[],
  /** What is between chapters besides the rows above, `undefined` unread. */
  shared: undefined as object | undefined,
  sharedFailed: false,
  pinned: new Set<string>(),
  reopen: vi.fn(),
  unread: [] as { channel_id: string; unread_count: number }[],
  permissions: [] as string[],
  leave: vi.fn<(id: string) => Promise<unknown>>(() => Promise.resolve()),
  threads: [] as unknown[],
  markRead: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
// `useReopenConversation` reads it inside `@repo/hooks`, so it is mocked
// where it imports it from.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useGetOrCreateDm: () => ({ mutateAsync: page.reopen, isPending: false }),
  // A row's right-click menu (`useChannelRowMenus`) reads and writes these
  // inside `@repo/hooks` (#7899).
  useMarkChannelRead: () => ({ mutate: page.markRead }),
  useLeaveChannel: () => ({ mutateAsync: page.leave }),
}));
vi.mock(
  "../../../../packages/hooks/src/use-chat-sidebar",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../../packages/hooks/src/use-chat-sidebar")
    >()),
    useSidebarPreferences: () => ({ pinnedIds: new Set<string>() }),
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: vi.fn() }),
  }),
);
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => page.permissions,
  useViewerUserId: () => "me",
}));
// A row's face reads the roster where `@repo/hooks` keeps it.
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => {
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
    ...(await importOriginal<typeof import("@repo/hooks")>()),
    useLeaveChannel: () => ({ mutateAsync: page.leave }),
    useSidebarPreferences: () => ({ pinnedIds: page.pinned }),
    useActiveChapterId: () => "chapter",
    // The threads under each group (#5300), read as of now.
    useSidebarThreads: () => sidebarThreads(page.threads),
    useMemberDisplayNames: () => ({
      byId: { me: "Elias Brandt", sam: "Sam Whitlock", ravi: "Ravi Shah" },
      nameFor: (id: string) => id,
      avatarFor: () => null,
      avatarTintFor: () => null,
    }),
  };
});
vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/shared-conversations")
  >()),
  useAllChannels: () => ({
    data: page.channels,
    coming: page.coming,
    isPending: false,
    isFetching: false,
    fetchStatus: "idle",
    isError: page.listFailed,
    refetch: page.refetch,
  }),
  useSharedConversations: () => ({
    data: page.shared,
    isError: page.sharedFailed,
    isFetching: false,
    fetchStatus: "idle",
    refetch: page.refetch,
  }),
  useAllLatest: () => ({ data: page.latest }),
  useAllUnread: () => ({ data: page.unread, isError: false }),
  // A row's right-click menu reads the level here.
  useAllLevels: () => ({
    data: [{ channel_id: "dm-sam", level: "all", source: "member_default" }],
  }),
}));
vi.mock("@/lib/chat/viewer-id", () => ({ useChatViewerId: () => "me" }));
vi.mock("@/lib/realtime/supabase-realtime", () => ({
  getRealtimeClient: () => null,
}));
vi.mock("@/lib/chat/last-channel", () => ({
  readLastChannel: () => page.last,
  writeLastChannel: page.wrote,
}));
vi.mock("./conversation", async () => {
  const { Link } = await import("@repo/ui/web/page-move");
  return {
    Conversation: ({ channel }: { channel: ChatChannel }) => (
      <div data-testid="middle">
        conversation {channel.id}
        <Link href="/events?event=e1" aria-label="an event" />
      </div>
    ),
  };
});
vi.mock("./request-pane", () => ({
  RequestPane: ({
    id,
    back,
    onAnswered,
  }: {
    id: string;
    back?: { to: string; onBack: () => void };
    onAnswered: (to: "requests" | "messages") => void;
  }) => (
    <div data-testid="middle">
      request {id}
      <button onClick={() => onAnswered("requests")}>answered</button>
      <button onClick={() => onAnswered("messages")}>last answered</button>
      {back ? <button onClick={back.onBack}>back to {back.to}</button> : null}
    </div>
  ),
}));
vi.mock("./new-message-pane", () => ({
  NewMessagePane: ({
    onOpen,
    onOtherChapters,
    back,
  }: {
    onOpen: (id: string) => void;
    onOtherChapters: () => void;
    back?: { onBack: () => void };
  }) => (
    <div data-testid="middle">
      new message
      <button onClick={() => onOpen("dm-sam")}>found</button>
      <button onClick={onOtherChapters}>other chapters</button>
      {back ? <button onClick={back.onBack}>back</button> : null}
    </div>
  ),
}));

vi.mock("./other-chapters", () => ({
  OtherChaptersPane: ({
    at,
    onChapter,
    onList,
    onPicked,
    onOpenRequest,
    onBack,
  }: {
    at: string;
    onChapter: (id: string) => void;
    onList: () => void;
    onPicked: () => void;
    onOpenRequest: (id: string) => void;
    onBack: () => void;
  }) => (
    <div data-testid="middle">
      others {at}
      <button onClick={() => onChapter("delta")}>chapter</button>
      <button onClick={onList}>list</button>
      <button onClick={onPicked}>pick</button>
      <button onClick={() => onOpenRequest("q-1")}>asked</button>
      <button onClick={onBack}>back</button>
    </div>
  ),
}));

const DM_SAM = {
  id: "dm-sam",
  name: "",
  type: "DM",
  member_ids: ["me", "sam"],
};
const DM_RAVI = {
  id: "dm-ravi",
  name: "",
  type: "DM",
  member_ids: ["me", "ravi"],
  hidden: true,
};

/** Draws the pages again, over what `page` holds now. */
const redraws = new Set<() => void>();
function Live({ children }: { children: () => ReactElement }) {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    redraws.add(redraw);
    return () => void redraws.delete(redraw);
  }, []);
  return children();
}
const again = () => act(() => redraws.forEach((redraw) => redraw()));

/**
 * Every page here holds a row menu, whose writes reach a client that never
 * answers: nothing here goes to a server.
 */
function nowhere(): ComponentType<{ children: ReactNode }> {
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
  return function Nowhere({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <FrappClientProvider client={client as never}>
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    );
  };
}

/** The page in the shell's own panes, at its address. */
const render = (Page: typeof MessagesPage) => drawIn(Page, nowhere());

function drawIn(
  Page: typeof MessagesPage,
  wrapper: ComponentType<{ children: ReactNode }>,
) {
  const search = page.params.toString();
  const path = Page === ChatPage ? "/chat" : "/messages";
  return inShell({
    at: search ? `${path}?${search}` : path,
    form: page.form,
    draw: () => <Live>{() => <Page />}</Live>,
    wrapper,
  });
}

const address = () => `${window.location.pathname}${window.location.search}`;
const middle = () => screen.queryByTestId("middle")?.textContent ?? null;
const pencil = () => screen.getByRole("button", { name: NEW_MESSAGE_TITLE });

beforeEach(() => {
  page.params = new URLSearchParams();
  page.form = "wide";
  page.channels = [DM_SAM];
  page.coming = false;
  page.listFailed = false;
  page.refetch = vi.fn(async () => undefined);
  page.last = null;
  page.latest = [];
  page.shared = undefined;
  page.sharedFailed = false;
  page.pinned = new Set();
  page.reopen = vi.fn(async () => ({ id: "dm-ravi" }));
  page.unread = [];
  page.permissions = [];
  page.leave.mockReset();
  page.markRead = vi.fn();
  page.threads = [];
  keepNewMessageDraft("me", "chapter", { to: [], text: "" });
});
afterEach(cleanup);

describe("a list that didn't load again (#8993)", () => {
  it.each([
    ["Messages", MessagesPage, "dm-sam"],
    ["Chat", ChatPage, "general"],
  ])("leaves the conversation open on %s as it is", (_page, Page, id) => {
    page.channels = [DM_SAM, { id: "general", name: "general", type: "TEXT" }];
    page.params = new URLSearchParams(`channel=${id}`);
    page.listFailed = true;
    render(Page);
    expect(middle()).toBe(`conversation ${id}`);
  });

  it.each([
    ["Messages", MessagesPage, "wide"],
    ["Chat", ChatPage, "wide"],
    ["Messages in a narrow window", MessagesPage, "narrow"],
  ] as const)(
    "offers Try again on %s for a conversation it lacks, and says it is gone only once it has answered",
    async (_page, Page, form) => {
      page.form = form;
      page.params = new URLSearchParams("channel=new-dm");
      render(Page);
      expect(page.refetch).toHaveBeenCalledTimes(1);
      page.listFailed = true;
      again();
      expect(screen.queryByText(CHANNEL_VIEW_WORDS.gone)).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
      );
      expect(page.refetch).toHaveBeenCalledTimes(2);
      page.listFailed = false;
      again();
      expect(
        screen.queryByRole("button", { name: ERROR_CARD_WORDS.retry }),
      ).toBeNull();
      // One column shows the list in its place.
      expect(screen.queryAllByText(CHANNEL_VIEW_WORDS.gone)).toHaveLength(
        form === "wide" ? 1 : 0,
      );
    },
  );
});

describe("the first drawing of the list", () => {
  it("waits for all that decides its order, and isn't taken back after", () => {
    page.coming = true;
    render(MessagesPage);
    const loading = () =>
      screen.queryByRole("status", { name: MESSAGES_PAGE_WORDS.loading });
    const sam = () => screen.queryByRole("button", { name: /Sam Whitlock/ });
    expect(loading()).toBeInTheDocument();
    expect(sam()).toBeNull();
    page.coming = false;
    again();
    expect(loading()).toBeNull();
    expect(sam()).toBeInTheDocument();
    page.coming = true;
    again();
    expect(sam()).toBeInTheDocument();
  });

  it("never says there are none while some may be on their way", () => {
    page.channels = [];
    page.coming = true;
    page.form = "narrow";
    render(MessagesPage);
    const start = () => screen.queryAllByRole("button", { name: /message/i });
    const before = start().length;
    page.coming = false;
    again();
    expect(start().length).toBeGreaterThan(before);
  });
});

describe("the pencil in Messages' header (R6DMs)", () => {
  it("starts a new message as a step in the address", async () => {
    render(MessagesPage);
    expect(pencil()).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(pencil());
    expect(address()).toBe("/messages?new=1");
  });

  it("puts the new message in the conversation's place, and closes it by going back", async () => {
    page.params = new URLSearchParams("channel=dm-sam&new=1");
    render(MessagesPage);
    expect(middle()).toContain("new message");
    // The row under it isn't marked as the one open.
    expect(screen.queryByRole("button", { current: "page" })).toBeNull();
    expect(pencil()).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(pencil());
    expect(address()).toBe("/messages?channel=dm-sam");
  });

  it("opens on the new message a link names, without landing on the last conversation", () => {
    page.last = "dm-sam";
    page.params = new URLSearchParams("new=1");
    render(MessagesPage);
    expect(middle()).toContain("new message");
    expect(address()).toBe("/messages?new=1");
  });

  it("writes the conversation a new message found over its own address", async () => {
    page.params = new URLSearchParams("new=1");
    render(MessagesPage);
    await userEvent.click(screen.getByRole("button", { name: "found" }));
    expect(address()).toBe("/messages?channel=dm-sam");
  });

  it("says a message left unsent is kept", () => {
    keepNewMessageDraft("me", "chapter", { to: ["sam"], text: "" });
    render(MessagesPage);
    expect(
      screen.getByRole("button", { name: NEW_MESSAGE_WORDS.draftKept }),
    ).toBeInTheDocument();
  });

  it("in a narrow window gives the new message the middle, with a way back to the list", async () => {
    page.form = "narrow";
    page.params = new URLSearchParams("new=1");
    render(MessagesPage);
    expect(middle()).toContain("new message");
    expect(
      screen.queryByRole("heading", { name: MESSAGES_PAGE_WORDS.title }),
    ).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "back" }));
    expect(address()).toBe("/messages");
  });
});

describe("the other chapters, over a new message", () => {
  const press = (name: string) =>
    userEvent.click(screen.getByRole("button", { name }));

  it("are a step of their own in the address", async () => {
    page.params = new URLSearchParams("new=1");
    render(MessagesPage);
    await press("other chapters");
    expect(address()).toBe("/messages?new=1&others=all");
  });

  it.each(["wide", "narrow"] as const)(
    "take the new message's place in a %s window, a chapter over the list",
    async (form) => {
      page.form = form;
      page.params = new URLSearchParams("new=1&others=all");
      render(MessagesPage);
      expect(middle()).toContain("others all");
      await press("chapter");
      expect(address()).toBe("/messages?new=1&others=delta");
    },
  );

  it("give back one step at a time, and the new message once someone is picked", async () => {
    page.params = new URLSearchParams("new=1&others=delta");
    render(MessagesPage);
    expect(middle()).toContain("others delta");
    await press("list");
    expect(address()).toBe("/messages?new=1&others=all");
    await press("pick");
    expect(address()).toBe("/messages?new=1");
    await press("other chapters");
    await press("back");
    await waitFor(() => expect(middle()).toContain("new message"));
  });

  it("show nothing without the new message they stand over", () => {
    page.params = new URLSearchParams("channel=dm-sam&others=all");
    render(MessagesPage);
    expect(middle()).toBe("conversation dm-sam");
  });
});

describe("a conversation with someone at another chapter", () => {
  const latest = (channel_id: string, created_at: string) => ({
    channel_id,
    message_id: `last-${channel_id}`,
    sender_id: "kai",
    author_name: "Kai Reyes",
    content: "see you there",
    kind: "text",
    payload: null,
    attachment_count: 0,
    created_at,
  });
  const row = () => screen.getByRole("button", { name: /Kai Reyes/ });

  beforeEach(() => {
    page.channels = [DM_SAM, outsideRow("dm-kai")];
    page.latest = [
      latest("dm-sam", "2026-12-04T12:00:00Z"),
      latest("dm-kai", "2026-12-05T12:00:00Z"),
    ];
  });

  it("stands with the rest by time, its chapter said and its line without a name", () => {
    render(MessagesPage);
    const rows = screen
      .getAllByRole("button")
      .filter((button) => /Kai Reyes|Sam Whitlock/.test(button.textContent!));
    expect(rows.map((button) => /Kai/.test(button.textContent!))).toEqual([
      true,
      false,
    ]);
    expect(row()).toHaveTextContent("ΔΝΡ");
    expect(row()).toHaveTextContent("Delta Nu Rho");
    expect(row()).toHaveTextContent("see you there");
    expect(row()).not.toHaveTextContent("Kai Reyes: ");
  });

  it("is reported from its right click, whole", async () => {
    render(MessagesPage);
    fireEvent.contextMenu(row());
    const report = await screen.findByRole("menuitem", {
      name: BETWEEN_WORDS.report,
    });
    const rows = screen.getAllByRole("menuitem");
    expect(rows.at(-1)).toBe(report);
    await userEvent.click(report);
    expect(
      screen.getByRole("dialog", { name: BETWEEN_WORDS.reportConversation }),
    ).toHaveTextContent(BETWEEN_WORDS.reportLine);
  });
});

describe("a group between chapters", () => {
  const row = () => screen.queryByRole("button", { name: /Mixer plan/ });

  beforeEach(() => {
    page.channels = [DM_SAM, groupRow("sg", { name: "Mixer plan" })];
    page.latest = [
      {
        channel_id: "sg",
        message_id: "m-sg",
        sender_id: "reid",
        author_name: "Reid Miller",
        content: "we can do the 16th",
        kind: "text",
        is_deleted: false,
        created_at: "2026-12-05T12:00:00Z",
      },
    ];
  });

  it("says who wrote its last line, and opens", async () => {
    render(MessagesPage);
    expect(row()).toHaveTextContent("we can do the 16th");
    expect(row()).toHaveTextContent(/reid(?: Miller)?: we can/i);
    await userEvent.click(row()!);
    expect(address()).toBe("/messages?channel=sg");
  });

  it("is found by its name, or by someone in it whom its name leaves out", async () => {
    render(MessagesPage);
    const search = screen.getByPlaceholderText(MESSAGES_PAGE_WORDS.search);
    await userEvent.type(search, "kai rey");
    expect(row()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sam Whitlock/ })).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, "mixer");
    expect(row()).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, "sam");
    expect(row()).toBeNull();
  });
});

describe("requests between chapters", () => {
  const theirs = (id: string, name: string, over: object = {}) =>
    receivedRequestFixture(id, {
      person: { ...receivedRequestFixture(id).person, user_id: name, name },
      ...over,
    });
  const COLIN = theirs("q-1", "Colin Marsh");
  const LEE = theirs("q-2", "Lee Park", { opened: true });
  const MINE = sentRequestFixture("s-1", {
    sent_at: "2026-12-05T12:00:00.000Z",
  });
  const holding = (
    received: ReturnType<typeof receivedRequestFixture>[],
    sent: ReturnType<typeof sentRequestFixture>[] = [],
  ) => {
    page.shared = sharedListFixture([], { requests: { received, sent } });
  };
  const at = (search: string) => {
    page.params = new URLSearchParams(search);
  };
  const requests = () =>
    screen.queryByRole("button", { name: BETWEEN_WORDS.requestsCounted("2") });
  const list = (name: string) => screen.queryByRole("region", { name });
  const row = (name: RegExp) => screen.getByRole("button", { name });
  const search = () => screen.getByPlaceholderText(MESSAGES_PAGE_WORDS.search);

  describe("on Messages", () => {
    it("wait behind one row over the list, which opens them", async () => {
      holding([COLIN, LEE]);
      render(MessagesPage);
      expect(
        requests()!.compareDocumentPosition(row(/Sam Whitlock/)) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // Their names are behind it, not on it.
      expect(screen.queryByText("Colin Marsh")).toBeNull();
      await userEvent.click(row(/Sam Whitlock/));
      await userEvent.click(requests()!);
      // Their list takes the other's place, and the conversation stays.
      expect(list(BETWEEN_WORDS.requests)).toBeInTheDocument();
      expect(middle()).toBe("conversation dm-sam");
    });

    it("have no row when none waits", () => {
      holding([], [MINE]);
      render(MessagesPage);
      expect(screen.queryByRole("button", { name: /^Requests/ })).toBeNull();
    });

    it("stand while a name is searched only for someone of that name", async () => {
      holding([COLIN, LEE], [MINE]);
      render(MessagesPage);
      await userEvent.type(search(), "colin");
      expect(requests()).toBeInTheDocument();
      expect(screen.queryByText(MESSAGES_PAGE_WORDS.noMatch)).toBeNull();
      expect(screen.queryByRole("button", { name: /Kai Reyes/ })).toBeNull();
      await userEvent.clear(search());
      await userEvent.type(search(), "kai");
      expect(requests()).toBeNull();
      expect(row(/Kai Reyes/)).toBeInTheDocument();
      await userEvent.clear(search());
      await userEvent.type(search(), "zzz");
      expect(screen.getByText(MESSAGES_PAGE_WORDS.noMatch)).toBeInTheDocument();
    });

    it("the member sent stand among the conversations by time, under a pinned one, saying they were sent", async () => {
      holding([], [MINE]);
      const latest = (channel_id: string, created_at: string) => ({
        channel_id,
        message_id: `last-${channel_id}`,
        sender_id: "sam",
        author_name: "Sam Whitlock",
        content: "ok",
        kind: "text",
        payload: null,
        attachment_count: 0,
        created_at,
      });
      page.channels = [DM_SAM, { ...DM_RAVI, hidden: false }];
      page.latest = [
        latest("dm-sam", "2026-12-06T12:00:00Z"),
        latest("dm-ravi", "2026-12-04T12:00:00Z"),
      ];
      const names = () =>
        screen
          .getAllByRole("button")
          .map(
            (each) =>
              /Sam Whitlock|Kai Reyes|Ravi Shah/.exec(each.textContent!)?.[0],
          )
          .filter(Boolean);
      render(MessagesPage);
      expect(names()).toEqual(["Sam Whitlock", "Kai Reyes", "Ravi Shah"]);
      page.pinned = new Set(["dm-ravi"]);
      again();
      expect(names()).toEqual(["Ravi Shah", "Sam Whitlock", "Kai Reyes"]);

      const kai = row(/Kai Reyes/);
      expect(kai).toHaveTextContent("Can we split the bus?");
      // It can't be muted, pinned or hidden: it is no conversation yet.
      fireEvent.contextMenu(kai);
      expect(screen.queryByRole("menu")).toBeNull();
      await userEvent.click(kai);
      expect(address()).toBe("/messages?request=s-1");
    });

    it.each([
      ["one waits", () => holding([COLIN])],
      ["one was sent", () => holding([], [MINE])],
    ])("aren't an empty place while %s", (_what, hold) => {
      page.channels = [];
      hold();
      render(MessagesPage);
      expect(screen.queryByText(EMPTY_PLACES.messages.line)).toBeNull();
    });
  });

  describe("at their address", () => {
    it("are listed in Messages' place, with none opened for the member", () => {
      page.last = "dm-sam";
      at("request=all");
      holding([COLIN, LEE]);
      render(MessagesPage);
      expect(list(BETWEEN_WORDS.requests)).toBeInTheDocument();
      expect(list(MESSAGES_PAGE_WORDS.title)).toBeNull();
      // The one not looked at is said to be new.
      expect(row(/Colin Marsh/)).toHaveAccessibleName(
        new RegExp(BETWEEN_WORDS.requestNew),
      );
      expect(row(/Lee Park/)).not.toHaveAccessibleName(
        new RegExp(BETWEEN_WORDS.requestNew),
      );
      expect(screen.getByText(BETWEEN_WORDS.pickRequest)).toBeInTheDocument();
      expect(middle()).toBeNull();
      expect(address()).toBe("/messages?request=all");
    });

    it("go back to Messages on Escape, wherever the focus is, as by their arrow", async () => {
      at("request=q-1");
      holding([COLIN, LEE]);
      render(MessagesPage);
      expect(document.body).toHaveFocus();
      await userEvent.keyboard("{Escape}");
      expect(address()).toBe("/messages");
      expect(list(MESSAGES_PAGE_WORDS.title)).toBeInTheDocument();
    });

    it("open beside their list, and win over a conversation named with them", async () => {
      at("request=q-1&channel=dm-sam");
      holding([COLIN, LEE]);
      render(MessagesPage);
      expect(middle()).toContain("request q-1");
      expect(screen.getByRole("button", { current: "page" })).toBe(
        row(/Colin Marsh/),
      );
      await userEvent.click(row(/Lee Park/));
      expect(address()).toBe("/messages?request=q-2");
      await userEvent.click(
        screen.getByRole("button", {
          name: backLabel(MESSAGES_PAGE_WORDS.title),
        }),
      );
      expect(address()).toBe("/messages");
    });

    it("are never what Back opens again once their arrow closed them", async () => {
      holding([COLIN, LEE]);
      render(MessagesPage);
      await userEvent.click(row(/Sam Whitlock/));
      await userEvent.click(requests()!);
      await userEvent.click(row(/Lee Park/));
      expect(address()).toBe("/messages?request=q-2");
      await userEvent.click(
        screen.getByRole("button", {
          name: backLabel(MESSAGES_PAGE_WORDS.title),
        }),
      );
      // The conversation that was open beside the list is there again.
      await waitFor(() => expect(address()).toBe("/messages?channel=dm-sam"));
      await goBack();
      expect(address()).toBe("/messages");
    });

    it("open one the member sent beside Messages, whose row it is", () => {
      at("request=s-1");
      holding([COLIN], [MINE]);
      render(MessagesPage);
      expect(middle()).toContain("request s-1");
      expect(list(MESSAGES_PAGE_WORDS.title)).toBeInTheDocument();
      expect(screen.getByRole("button", { current: "page" })).toBe(
        row(/Kai Reyes/),
      );
    });

    it("keep Messages beside one that is a conversation by now", () => {
      at("request=q-9");
      holding([COLIN]);
      page.channels = [DM_SAM, outsideRow("dm-kai", { request_id: "q-9" })];
      render(MessagesPage);
      expect(list(MESSAGES_PAGE_WORDS.title)).toBeInTheDocument();
    });

    it("give way to a new message written over them", () => {
      at("request=q-1&new=1");
      holding([COLIN]);
      render(MessagesPage);
      expect(middle()).toContain("new message");
      expect(list(MESSAGES_PAGE_WORDS.title)).toBeInTheDocument();
    });

    it("hold their place while they load, and say so when they didn't, or there are none", async () => {
      at("request=all");
      render(MessagesPage);
      expect(
        screen.getByRole("status", { name: BETWEEN_WORDS.requestsLoading }),
      ).toBeInTheDocument();
      page.sharedFailed = true;
      again();
      expect(
        screen.getByText(BETWEEN_WORDS.requestsFailed),
      ).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
      );
      expect(page.refetch).toHaveBeenCalled();
      page.sharedFailed = false;
      holding([]);
      again();
      expect(screen.getByText(BETWEEN_WORDS.noRequests)).toBeInTheDocument();
      expect(screen.queryByText(BETWEEN_WORDS.pickRequest)).toBeNull();
    });

    it("are opened in New message's place by picking someone they are with", async () => {
      at("new=1&others=delta");
      render(MessagesPage);
      await userEvent.click(screen.getByRole("button", { name: "asked" }));
      expect(address()).toBe("/messages?request=q-1");
    });
  });

  describe("in a narrow window", () => {
    beforeEach(() => {
      page.form = "narrow";
    });

    it("go back a step at a time: the one open, the others, Messages", async () => {
      at("request=q-1");
      holding([COLIN, LEE]);
      render(MessagesPage);
      expect(middle()).toContain("request q-1");
      expect(list(BETWEEN_WORDS.requests)).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: "back to Requests" }),
      );
      expect(address()).toBe("/messages?request=all");
      expect(middle()).toBeNull();
      // Back where they were in the list.
      expect(row(/Colin Marsh/)).toHaveFocus();
      await userEvent.click(
        screen.getByRole("button", {
          name: backLabel(MESSAGES_PAGE_WORDS.title),
        }),
      );
      expect(address()).toBe("/messages");
    });

    it("go back to Messages from one the member sent", async () => {
      at("request=s-1");
      holding([COLIN], [MINE]);
      render(MessagesPage);
      await userEvent.click(
        screen.getByRole("button", { name: "back to Messages" }),
      );
      expect(address()).toBe("/messages");
    });
  });

  describe("once one is answered", () => {
    it("go on from the next, which takes the focus", async () => {
      at("request=q-1");
      holding([COLIN, LEE]);
      render(MessagesPage);
      // The answer takes it off the list, then the page moves on.
      holding([LEE]);
      again();
      await userEvent.click(screen.getByRole("button", { name: "answered" }));
      expect(address()).toBe("/messages?request=all");
      expect(row(/Lee Park/)).toHaveFocus();
    });

    it("go on from Messages after the last", async () => {
      at("request=q-1");
      holding([COLIN]);
      render(MessagesPage);
      await userEvent.click(
        screen.getByRole("button", { name: "last answered" }),
      );
      expect(address()).toBe("/messages");
      holding([]);
      again();
      expect(list(MESSAGES_PAGE_WORDS.title)).toHaveFocus();
    });
  });
});

describe("opened over another page", () => {
  /** The calendar, with a press that opens `href` beside it. */
  function Calendar({ href }: { href: string }) {
    const open = useOpen();
    return (
      <Pane aria-label="Calendar">
        <PaneHeader title="Calendar" />
        <button onClick={() => open(href, "side")}>open beside</button>
      </Pane>
    );
  }
  const beside = async (href: string, Page = MessagesPage) => {
    inShell({
      at: "/events",
      draw: ({ address: at }) =>
        at === "/events" ? (
          <Calendar href={href} />
        ) : (
          <Live>{() => <Page />}</Live>
        ),
      wrapper: nowhere(),
    });
    await userEvent.click(screen.getByRole("button", { name: "open beside" }));
  };
  const calendar = () => screen.getByRole("region", { name: "Calendar" });
  const side = () => spotOf(screen.queryByTestId("middle"));
  const noList = () =>
    expect(
      screen.queryByRole("region", { name: MESSAGES_PAGE_WORDS.title }),
    ).toBeNull();

  beforeEach(() => page.wrote.mockClear());

  it("is the conversation alone, and not where Messages opens next time", async () => {
    await beside("/messages?channel=dm-sam");
    expect(middle()).toBe("conversation dm-sam");
    expect(side()).toBe("side");
    expect(spotOf(calendar())).toBe("middle");
    noList();
    expect(page.wrote).not.toHaveBeenCalled();
  });

  it("opens a direct conversation a chat link names, as it is", async () => {
    await beside("/chat?channel=dm-sam", ChatPage);
    expect(middle()).toBe("conversation dm-sam");
    expect(address()).toBe("/chat?channel=dm-sam");
  });

  it("keeps a new message there as it becomes the conversation", async () => {
    await beside("/messages?new=1");
    expect(middle()).toContain("new message");
    noList();
    await userEvent.click(screen.getByRole("button", { name: "found" }));
    expect(middle()).toBe("conversation dm-sam");
    expect(side()).toBe("side");
    expect(spotOf(calendar())).toBe("middle");
    await goBack();
    expect(middle()).toBeNull();
    expect(address()).toBe("/events");
  });

  it("leaves a request for the page once it is answered", async () => {
    await beside("/messages?request=q-1");
    expect(middle()).toContain("request q-1");
    noList();
    await userEvent.click(screen.getByRole("button", { name: "answered" }));
    await waitFor(() => expect(middle()).toBeNull());
    expect(address()).toBe("/events");
  });

  it("can still be closed when the conversations didn't load", async () => {
    page.listFailed = true;
    await beside("/messages?channel=dm-gone");
    expect(
      screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", {
        name: closeLabel(MESSAGES_PAGE_WORDS.title),
      }),
    );
    await waitFor(() => expect(address()).toBe("/events"));
  });
});

describe("Back to Messages with none open", () => {
  it("asks which to open, as it did before one was picked", async () => {
    page.wrote.mockImplementation((_viewer, _chapter, id) => {
      page.last = id;
    });
    render(MessagesPage);
    const asks = () => screen.queryByText(MESSAGES_PAGE_WORDS.pick);
    expect(asks()).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Sam Whitlock/ }));
    expect(middle()).toBe("conversation dm-sam");
    await goBack();
    expect(address()).toBe("/messages");
    expect(asks()).toBeVisible();
    await goForward();
    expect(middle()).toBe("conversation dm-sam");
    page.wrote.mockReset();
  });
});

describe("something opened from Messages", () => {
  it("takes the room of its list, and the conversation keeps its own", async () => {
    page.params = new URLSearchParams("channel=dm-sam");
    inShell({
      at: "/messages?channel=dm-sam",
      draw: ({ address: at }) =>
        at.startsWith("/messages") ? <MessagesPage /> : <p>the event</p>,
      wrapper: nowhere(),
    });
    const conversation = screen.getByTestId("middle");
    const list = () =>
      screen.queryByRole("region", { name: MESSAGES_PAGE_WORDS.title });
    expect(list()).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: "an event" }));
    expect(spotOf(screen.getByText("the event"))).toBe("side");
    expect(list()).toBeNull();
    // The same one, as it was scrolled and with what was written in it.
    expect(screen.getByTestId("middle")).toBe(conversation);
    await goBack();
    expect(list()).toBeVisible();
    expect(screen.getByTestId("middle")).toBe(conversation);
  });
});

describe("Messages with nothing in it (R15Empty)", () => {
  it("shows its empty place, with the way to start a conversation", async () => {
    // The chapter's channels are no conversation.
    page.channels = [{ id: "general", name: "general", type: "TEXT" }];
    render(MessagesPage);
    expect(screen.getByText(EMPTY_PLACES.messages.line)).toBeInTheDocument();
    // The pencil in the header, then the empty place's own.
    const [, own] = screen.getAllByRole("button", {
      name: EMPTY_PLACES.messages.add,
    });
    await userEvent.click(own!);
    expect(address()).toBe("/messages?new=1");
  });
});

describe("conversations the member hid", () => {
  it("wait folded at the end of the list, and opening one brings it back", async () => {
    page.channels = [DM_SAM, DM_RAVI];
    render(MessagesPage);
    expect(screen.queryByText("Ravi Shah")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: HIDDEN_CONVERSATIONS_LABEL }),
    );
    await userEvent.click(screen.getByRole("button", { name: /Ravi Shah/ }));
    expect(page.reopen).toHaveBeenCalledWith({ member_id: "ravi" });
    await vi.waitFor(() => expect(address()).toBe("/messages?channel=dm-ravi"));
  });

  it("keep their usual place, marked, while one is the conversation open", () => {
    // A link or a notification opens a hidden conversation by its id.
    page.channels = [DM_SAM, DM_RAVI];
    page.params = new URLSearchParams("channel=dm-ravi");
    render(MessagesPage);
    expect(middle()).toContain("conversation dm-ravi");
    expect(
      screen.getByRole("button", { name: /Ravi Shah/, current: "page" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: HIDDEN_CONVERSATIONS_LABEL }),
    ).toBeNull();
  });

  it("are listed even when every conversation is hidden", () => {
    page.channels = [DM_RAVI];
    render(MessagesPage);
    expect(
      screen.getByRole("button", { name: HIDDEN_CONVERSATIONS_LABEL }),
    ).toBeInTheDocument();
  });

  it("draw no heading when there are none", () => {
    render(MessagesPage);
    expect(
      screen.queryByRole("button", { name: HIDDEN_CONVERSATIONS_LABEL }),
    ).toBeNull();
  });
});

describe("a conversation's right click on Messages (#7899)", () => {
  const GROUP = {
    id: "group-social",
    name: "Social",
    type: "GROUP_DM",
    member_ids: ["me", "sam", "ravi"],
  };
  /** The menu's rows and lines, a Notifications row by its name alone. */
  const entries = async () => {
    const menu = await screen.findByRole("menu");
    return [
      ...menu.querySelectorAll('[role^="menuitem"], [role="separator"]'),
    ].map((row) => {
      if (row.getAttribute("role") === "separator") return "—";
      const words = row.textContent ?? "";
      return words.startsWith(CHANNEL_NOTIFICATIONS_LABEL)
        ? CHANNEL_NOTIFICATIONS_LABEL
        : words;
    });
  };

  it("gives a one-to-one its header's rows, Hide last behind a line, whatever the viewer's role", async () => {
    for (const permissions of [[], ["channels:create", "channels:manage"]]) {
      page.permissions = permissions;
      const { unmount } = render(MessagesPage);
      fireEvent.contextMenu(
        screen.getByRole("button", { name: /Sam Whitlock/ }),
      );
      expect(await entries()).toEqual([
        CHANNEL_NOTIFICATIONS_LABEL,
        CONVERSATION_MENU_WORDS.pinnedMessages,
        CONVERSATION_MENU_WORDS.pinToTop,
        COPY_CHANNEL_LINK_LABEL,
        "—",
        HIDE_CONVERSATION_LABEL,
      ]);
      unmount();
    }
  });

  it("gives a group its Name and Leave, and Mark as read while it is unread", async () => {
    page.channels = [GROUP];
    page.unread = [{ channel_id: "group-social", unread_count: 2 }];
    render(MessagesPage);
    fireEvent.contextMenu(screen.getByRole("button", { name: /Social/ }));
    expect(await entries()).toEqual([
      CONVERSATION_MENU_WORDS.name,
      CHANNEL_NOTIFICATIONS_LABEL,
      CONVERSATION_MENU_WORDS.pinnedMessages,
      MARK_AS_READ_LABEL,
      CONVERSATION_MENU_WORDS.pinToTop,
      COPY_CHANNEL_LINK_LABEL,
      "—",
      CONVERSATION_MENU_WORDS.leave,
    ]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: MARK_AS_READ_LABEL }),
    );
    expect(page.markRead).toHaveBeenCalledWith("group-social");
  });

  it("says how many are unread in the conversation's own name", () => {
    page.channels = [GROUP];
    const { unmount } = render(MessagesPage);
    expect(screen.queryByRole("button", { name: /Social.*unread/ })).toBeNull();
    unmount();
    page.unread = [{ channel_id: "group-social", unread_count: 2 }];
    render(MessagesPage);
    expect(
      screen.getByRole("button", { name: /Social.*2 unread/ }),
    ).toBeInTheDocument();
  });

  it("opens the conversation's pinned messages beside it", async () => {
    render(MessagesPage);
    fireEvent.contextMenu(screen.getByRole("button", { name: /Sam Whitlock/ }));
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: CONVERSATION_MENU_WORDS.pinnedMessages,
      }),
    );
    expect(address()).toBe("/messages?channel=dm-sam&pane=pinned");
    // Back closes them, and the conversation stays.
    await goBack();
    expect(address()).toBe("/messages?channel=dm-sam");
  });

  it("asks before hiding a one-to-one, then hides it", async () => {
    render(MessagesPage);
    fireEvent.contextMenu(screen.getByRole("button", { name: /Sam Whitlock/ }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: HIDE_CONVERSATION_LABEL }),
    );
    expect(page.leave).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Hide" }),
    );
    expect(page.leave).toHaveBeenCalledExactlyOnceWith("dm-sam");
  });

  it("stays on the open conversation when another is hidden from its row, and shows the list when the open one is", async () => {
    page.params = new URLSearchParams("channel=dm-sam");
    page.channels = [DM_SAM, { ...DM_RAVI, hidden: false }];
    render(MessagesPage);
    expect(middle()).toBe("conversation dm-sam");
    const hide = async (row: RegExp) => {
      fireEvent.contextMenu(screen.getByRole("button", { name: row }));
      await userEvent.click(
        await screen.findByRole("menuitem", { name: HIDE_CONVERSATION_LABEL }),
      );
      await userEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Hide",
        }),
      );
    };

    await hide(/Ravi Shah/);
    expect(page.leave).toHaveBeenLastCalledWith("dm-ravi");
    expect(address()).toBe("/messages?channel=dm-sam");

    await hide(/Sam Whitlock/);
    expect(page.leave).toHaveBeenLastCalledWith("dm-sam");
    expect(address()).toBe("/messages");
  });

  it("gives no menu to a hidden conversation waiting folded at the end", async () => {
    page.channels = [DM_SAM, DM_RAVI];
    render(MessagesPage);
    await userEvent.click(
      screen.getByRole("button", { name: HIDDEN_CONVERSATIONS_LABEL }),
    );
    fireEvent.contextMenu(screen.getByRole("button", { name: /Ravi Shah/ }));
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("emoji in Messages' list (#6735)", () => {
  it("draws a group's name and its last line in Noto, keeping the words", () => {
    page.channels = [
      {
        id: "group-social",
        name: "Social 🎉",
        type: "GROUP_DM",
        member_ids: ["me", "sam", "ravi"],
      },
    ];
    page.latest = [
      {
        channel_id: "group-social",
        message_id: "m1",
        sender_id: "sam",
        author_name: null,
        content: "see you there 👍🏽",
        kind: "text",
        payload: null,
        attachment_count: 0,
        created_at: "2026-12-04T12:00:00Z",
      },
    ];
    render(MessagesPage);
    const row = screen.getByRole("button", { name: /Social/ });
    expect(row).toHaveTextContent("Social 🎉");
    expect(row).toHaveTextContent("see you there 👍🏽");
    expect(
      [...row.querySelectorAll("img")].map((img) => img.getAttribute("src")),
    ).toEqual(["/emoji/16.0.0/1f389.png", "/emoji/16.0.0/1f44d-1f3fd.png"]);
  });
});

describe("conversation prefetching on Messages", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderWithProviders() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const client = createFrappClient({
      baseUrl: "https://api.test",
      getAuthToken: () => `token-messages-${Math.random()}`,
      getChapterId: () => "chapter",
      batchFirstScreenReads: true,
    });
    return drawIn(MessagesPage, ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <FrappClientProvider client={client} chapterId="chapter">
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ));
  }

  it("skips /open prefetch on a bare narrow window where land is false", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    page.form = "narrow";
    page.channels = [DM_SAM];
    page.last = DM_SAM.id;

    renderWithProviders();
    await new Promise((r) => setTimeout(r, 30));

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips /open prefetch when last conversation is not in candidates (state.kind === 'none')", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    page.form = "wide";
    page.channels = [DM_SAM];
    page.last = "dm-gone";

    renderWithProviders();
    await new Promise((r) => setTimeout(r, 30));

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("prefetches /open on a bare wide window when landing on the member's last conversation", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(
      async () =>
        new Response(
          JSON.stringify({
            messages: [],
            actions: [],
            channel: DM_SAM,
            members: [],
            mention_roles: [],
            background: { channel_id: DM_SAM.id, background: null },
            attachments: {},
            link_preview_images: {},
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    page.form = "wide";
    page.channels = [DM_SAM];
    page.last = DM_SAM.id;

    renderWithProviders();

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([input, init]) => {
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        return new URL(req.url).pathname;
      });
      expect(urls).toEqual([`/v1/channels/${DM_SAM.id}/open`]);
    });
  });
});

/** A group's threads under it, as Discord's sidebar lists them (#5300, #8210). */
describe("threads on Messages", () => {
  const GROUP = {
    id: "group-social",
    name: "Social",
    type: "GROUP_DM",
    member_ids: ["me", "sam", "ravi"],
  };
  const THREAD = {
    thread_root_id: "t1",
    channel_id: "group-social",
    unread_count: 1,
    state: "following",
    last_reply_at: new Date().toISOString(),
    root: {
      id: "t1",
      channel_id: "group-social",
      sender_id: "sam",
      content: "who has the cooler",
      kind: "text",
      created_at: new Date().toISOString(),
    },
  };

  it("lists a group's threads under it, and opens one beside it", async () => {
    page.channels = [GROUP];
    page.threads = [THREAD];
    render(MessagesPage);
    const row = screen.getByRole("button", {
      name: "Thread: who has the cooler, in Social, 1 new",
    });
    await userEvent.setup().click(row);
    expect(address()).toBe("/messages?channel=group-social&thread=t1");
  });

  it("lists no threads under search results", async () => {
    page.channels = [GROUP];
    page.threads = [THREAD];
    render(MessagesPage);
    await userEvent.setup().type(screen.getByRole("searchbox"), "Soc");
    expect(screen.queryByRole("button", { name: /^Thread:/ })).toBeNull();
  });
});
