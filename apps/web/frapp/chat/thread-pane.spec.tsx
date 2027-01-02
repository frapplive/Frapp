import { useRef, type ReactNode } from "react";
import {
  CLOSE_POLL_CONFIRM_LABEL,
  CLOSE_POLL_LABEL,
} from "@repo/chat-core/polls";
import {
  CLOSE_SIGNUP_CONFIRM_LABEL,
  CLOSE_SIGNUP_LABEL,
} from "@repo/chat-core/signups";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  JUMP_MAX_OLDER_PAGES,
  JUMP_SEEKING_COPY,
  UNREACHABLE_COPY,
} from "@repo/chat-core/jump";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import {
  FrappClientProvider,
  resolveAuthorLabel,
  SCHEDULE_COPY,
  useMemberDisplayNames,
} from "@repo/hooks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  COMPOSER_WORDS,
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  SIDE_PANE_WORDS,
  backLabel,
  closeLabel,
  moreLabel,
  EMPTY_PLACES,
} from "@repo/validation";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { Composer } from "./composer";
import { ThreadPane, type ThreadTools } from "./thread-pane";
import type { ComposerMentions } from "@repo/hooks/composer-mentions";
import { messageMenuButton } from "@/tests/message-rows";
import { resetStagedFilesForTests, useStagedFiles } from "./staged-files";
import { emojiSources, notoPath } from "@/tests/emoji";
import { InSidePane } from "@/tests/in-side-pane";

/**
 * The thread beside a conversation (#6450's second slice, R6Thread). The
 * thread's data is today's hook (`useMessageThread`, specified where it
 * lives); these pin what the pane draws and which write each act sends.
 */
const thread = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  seen: undefined as boolean | undefined,
}));
const page = vi.hoisted(() => ({ seen: true }));
vi.mock("../new-version/use-page-seen", () => ({
  usePageSeen: () => page.seen,
}));
// jsdom lays nothing out: a link's reply is scrolled to with this.
vi.mock("@repo/ui/web/scroll-within", () => ({ scrollWithin: vi.fn() }));
vi.mock("@/lib/chat/use-message-thread", () => ({
  useMessageThread: (_c: string, _r: string, _v: string, seen: boolean) => {
    thread.seen = seen;
    return thread.current;
  },
}));
vi.mock("@/lib/chat/use-thread-block-list", () => ({
  useThreadBlockList: (messages: ChatMessage[]) => ({
    blockState: {
      status: "ready",
      // A member the viewer blocked, for the reactions' block list.
      ids: new Set(["blocked-member"]),
      unblocked: new Set(),
      cleared: new Set(),
    },
    thread: {
      rows: messages.map((message) => ({ message, visibility: "visible" })),
      heldCount: 0,
    },
  }),
}));
const network = vi.hoisted(() => ({ isOffline: false }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => network,
}));
const toasts = vi.hoisted(() => ({ lines: [] as string[] }));
// GIF search, off unless a test turns it on.
const gifs = vi.hoisted(() => ({ available: false }));
const uploads = vi.hoisted(() => ({
  mint: vi.fn(),
  put: vi.fn(),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: { line: string }) => toasts.lines.push(message.line),
  ),
}));
// A poll card reads whether Polls is on; the thread's chapter has it on.
const { taskLabelForStub, refreshTaskMentionsStub } = vi.hoisted(() => ({
  taskLabelForStub: () => "+Task",
  refreshTaskMentionsStub: () => undefined,
}));
// The scheduled line and Send later read the API; `scheduled.spec.tsx`
// covers them.
vi.mock("./scheduled", () => ({
  ScheduledLine: () => <div data-testid="scheduled-line" />,
}));
const sendLaterMock = vi.hoisted(() => ({
  schedule: vi.fn(async () => undefined),
}));
vi.mock("@repo/hooks/use-scheduled-messages", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-scheduled-messages")
  >()),
  useComposerSendLater: () => ({
    offline: network.isOffline,
    schedule: sendLaterMock.schedule,
  }),
}));
// Who is typing reads the roster's names and faces (`useTypingRow`).
/** On, the names and the roster catch-up are the real hooks (#8288). */
const liveRoster = vi.hoisted(() => ({ on: false }));
vi.mock("@repo/hooks/use-members", async (importOriginal) => {
  const real = await importOriginal<typeof import("@repo/hooks/use-members")>();
  return {
    ...real,
    useMemberDisplayNames: () =>
      liveRoster.on
        ? real.useMemberDisplayNames()
        : {
            typistLabelFor: (id: string) => `Person ${id}`,
            nicknameFor: () => null,
            avatarFor: () => null,
            avatarTintFor: () => null,
          },
    useRosterCatchUp: (...args: Parameters<typeof real.useRosterCatchUp>) => {
      if (liveRoster.on) real.useRosterCatchUp(...args);
    },
  };
});
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useGifAvailability: () => ({ available: gifs.available, provider: "KLIPY" }),
  useAutoplayGifs: () => true,
  useRequestChatUploadUrls: () => ({ mutateAsync: uploads.mint }),
  useUploadSignedUrl: () => ({ mutateAsync: uploads.put }),
  useCurrentChapter: () => ({
    data: { enabled_modules: {} },
    isPending: false,
    fetchStatus: "idle",
    refetch: vi.fn(),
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
        title: "thumbs up",
        preview: {
          url: "https://static.klipy.com/p.webp",
          width: 100,
          height: 80,
        },
        full: {
          url: "https://static.klipy.com/f.webp",
          width: 400,
          height: 320,
        },
        token: "signed",
      },
    ],
    isLoading: false,
    isError: false,
    isSearching: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useGifFavorites: () => ({
    favorites: [],
    isStarred: () => false,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useToggleGifFavorite: () => ({ mutate: vi.fn() }),
}));
// An edit's `+` links read as the label a pick writes (#6990).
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
  useRecordMentionLabelFor: () => taskLabelForStub,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => refreshTaskMentionsStub,
}));
vi.mock("@repo/chat-core/blocks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/chat-core/blocks")>()),
  visibleTypingUsers: (ids: readonly string[]) => ids,
}));

function message(
  id: string,
  sender: string,
  content: string,
  overrides: Partial<ChatMessage> = {},
): ChatMessage {
  return {
    ...normalizeRow({
      id,
      channel_id: "c1",
      sender_id: sender,
      content,
      created_at: "2026-11-28T19:02:00Z",
    } as Parameters<typeof normalizeRow>[0]),
    ...overrides,
  };
}

const ROOT_TITLE = "chapter is 6:48 sunday. mandatory";
const ROOT = message("root", "u2", ROOT_TITLE);
const REPLIES = [
  message("r1", "u3", "in the chapter room?"),
  message("r2", "u1", "yes"),
];

/** A conversation's `@` list holding one person. */
const MAYA: ComposerMentions = {
  members: [{ user_id: "u9", display_name: "Maya Kim" }],
  roles: [],
  spacedNames: ["Maya Kim"],
  titleOf: () => null,
  avatarFor: () => null,
  avatarTintFor: () => ({ fill: "#333", text: "#eee" }) as never,
};

function tools(overrides: Partial<ThreadTools> = {}): ThreadTools {
  return {
    viewerId: "u1",
    authorOf: (m) => ({ name: `Person ${m.sender_id}`, src: null, tint: null }),
    openProfile: null,
    mentionedIn: () => null,
    forwardOf: () => null,
    nameOf: (id) => `Person ${id}`,
    isMember: () => true,
    canManage: false,
    canReply: true,
    canReact: true,
    closedLine: null,
    canPost: true,
    held: null,
    isAuditLog: false,
    between: false,
    react: vi.fn(async () => undefined),
    unreact: vi.fn(async () => undefined),
    edit: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    setPinned: vi.fn(async () => undefined),
    remind: vi.fn(),
    remindPick: vi.fn(),
    report: vi.fn(),
    act: vi.fn(async () => undefined),
    readerIds: null,
    closePoll: vi.fn(() => Promise.resolve()),
    closeCard: vi.fn(() => Promise.resolve()),
    forward: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  thread.current = {
    root: ROOT,
    followState: null,
    metaError: null,
    isLoading: false,
    isReadingReplies: false,
    repliesError: null,
    retryLoad: vi.fn(),
    refreshRoot: vi.fn(),
    messages: REPLIES,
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
  cleanup();
  vi.mocked(scrollWithin).mockClear();
  network.isOffline = false;
  toasts.lines = [];
  gifs.available = false;
});

type PaneProps = Partial<Parameters<typeof ThreadPane>[0]> &
  Pick<Parameters<typeof InSidePane>[0], "onClose" | "over" | "cameBack">;

function drawn({ onClose, over, cameBack, ...props }: PaneProps) {
  return (
    <InSidePane onClose={onClose} over={over} cameBack={cameBack}>
      <ThreadPane
        channelId="c1"
        name="Brothers"
        direct={false}
        rootId="root"
        heldRoot={null}
        tools={tools()}
        {...props}
      />
    </InSidePane>
  );
}

function pane(
  props: PaneProps = {},
  options?: Parameters<typeof render>[1],
): ReturnType<typeof render> {
  return render(drawn(props), options);
}

/** The pane again, over whatever `thread.current` now holds. */
const again = (view: ReturnType<typeof render>, props: PaneProps) =>
  view.rerender(drawn(props));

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

// First, while no other test has left a draft behind.
it("reads nothing on a page nobody has seen, and holds a new version back for a draft", () => {
  const view = pane();
  expect(thread.seen).toBe(true);
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "On my way" } });
  view.unmount();
  expect(hasUnsavedWork()).toBe(true);
  pane();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
  expect(hasUnsavedWork()).toBe(false);
  page.seen = false;
  cleanup();
  pane();
  expect(thread.seen).toBe(false);
  page.seen = true;
});

describe("someone who joined after the roster loaded (#8288)", () => {
  beforeEach(() => {
    liveRoster.on = true;
  });
  afterEach(() => {
    liveRoster.on = false;
  });

  /** The pane as its conversation hands it names: read off the roster. */
  function Named() {
    const { nameFor } = useMemberDisplayNames();
    return (
      <ThreadPane
        channelId="c1"
        name="Brothers"
        direct={false}
        rootId="root"
        heldRoot={null}
        tools={tools({
          authorOf: (m) => ({
            name: resolveAuthorLabel(m, nameFor, null),
            src: null,
            tint: null,
          }),
        })}
      />
    );
  }

  it("is named above their reply a moment after they post", async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce({ data: ROSTER, error: null })
      .mockResolvedValue({ data: [...ROSTER, JOINED], error: null });
    thread.current = { ...thread.current, messages: [] };
    const { rerender } = render(<Named />, {
      wrapper: withRoster(get, "pane-reply"),
    });
    await screen.findByText("Maya Kim");
    expect(get).toHaveBeenCalledTimes(1);

    thread.current = {
      ...thread.current,
      messages: [message("r1", "new-joiner", "hi all")],
    };
    rerender(<Named />);
    expect(await screen.findByText("Alex Kim")).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("is named above a first message the channel doesn't hold", async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce({ data: ROSTER, error: null })
      .mockResolvedValue({ data: [...ROSTER, JOINED], error: null });
    thread.current = {
      ...thread.current,
      root: message("root", "new-joiner", ROOT_TITLE),
      messages: [],
    };
    render(<Named />, { wrapper: withRoster(get, "pane-root") });
    expect(await screen.findByText("Alex Kim")).toBeInTheDocument();
  });
});

describe("the thread pane", () => {
  it("draws its title, the conversation, the first message, how many replied, and the replies", () => {
    pane();
    // Its title is the first message's first line (#7602).
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      ROOT_TITLE,
    );
    expect(screen.getByText("# Brothers")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: SIDE_PANE_WORDS.thread });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((item) => item.dataset.messageId)).toEqual([
      "root",
      "r1",
      "r2",
    ]);
    expect(screen.getByText(MESSAGE_WORDS.replies(2))).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder),
    ).toBeInTheDocument();
  });

  it("stacks a run of replies in Bubbles, the face beside its last (#6960)", () => {
    thread.current = {
      ...thread.current,
      messages: [
        message("r1", "u3", "in the chapter room?"),
        message("r3", "u3", "or upstairs"),
      ],
    };
    pane({ tools: tools({ density: "bubbles" }) });
    const row = (id: string) =>
      document.querySelector<HTMLElement>(`[data-message-id="${id}"]`)!;
    const bubble = (id: string) =>
      row(id).querySelector<HTMLElement>('[data-slot="bubble-theirs"]')!;
    // The first message stands alone: its own face, round corners.
    expect(row("root").querySelector(".ui-face-frame")).not.toBeNull();
    // The run's first reply has no face yet and tucks its bottom corner.
    expect(row("r1").querySelector(".ui-face-frame")).toBeNull();
    expect(bubble("r1").className).toContain("ui-bubble-frame--below-theirs");
    // Its last wears the face, rounded at the bottom.
    expect(row("r3").querySelector(".ui-face-frame")).not.toBeNull();
    expect(bubble("r3").className).not.toContain(
      "ui-bubble-frame--below-theirs",
    );
  });

  it("prefers the channel's copy of the first message, which its realtime keeps current", () => {
    pane({ heldRoot: { ...ROOT, content: "chapter moved to 7" } });
    // In the title and in the row.
    expect(screen.getAllByText("chapter moved to 7")).toHaveLength(2);
  });

  it("sends a reply into the thread and empties the box", async () => {
    pane();
    const box = screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder);
    await userEvent.type(box, "after roll call, yes{Enter}");
    expect(thread.current.send).toHaveBeenCalledWith(
      "after roll call, yes",
      undefined,
      [],
      undefined,
      [],
      [],
    );
    expect(box).toHaveValue("");
  });

  it("offers the conversation's @ list in a reply, and sends the person picked into the thread", async () => {
    pane({ tools: tools({ mentions: MAYA }) });
    const box = screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder);
    await userEvent.type(box, "ask @ma");
    await userEvent.click(screen.getByRole("option", { name: /Maya Kim/ }));
    await userEvent.type(box, "{Enter}");
    expect(thread.current.send).toHaveBeenCalledWith(
      "ask @Maya Kim",
      undefined,
      [{ user_id: "u9", label: "Maya Kim" }],
      undefined,
      [],
      [],
    );
  });

  it("keeps an unsent reply when the thread closes and opens again", async () => {
    const first = pane({ rootId: "keep" });
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder),
      "half a thought",
    );
    first.unmount();
    pane({ rootId: "keep" });
    expect(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder),
    ).toHaveValue("half a thought");
  });

  it("keeps the person picked in an unsent reply with its words (#6844)", async () => {
    const first = pane({ rootId: "picked", tools: tools({ mentions: MAYA }) });
    const box = screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder);
    await userEvent.type(box, "ask @ma");
    await userEvent.click(screen.getByRole("option", { name: /Maya Kim/ }));
    first.unmount();

    pane({ rootId: "picked", tools: tools({ mentions: MAYA }) });
    const again = screen.getByPlaceholderText(
      SIDE_PANE_WORDS.threadPlaceholder,
    );
    expect(again).toHaveValue("ask @Maya Kim ");
    await userEvent.type(again, "{Enter}");
    expect(thread.current.send).toHaveBeenCalledWith(
      "ask @Maya Kim",
      undefined,
      [{ user_id: "u9", label: "Maya Kim" }],
      undefined,
      [],
      [],
    );
  });

  it("edits a reply in the thread, and the first message in the channel", async () => {
    const edit = vi.fn(async () => undefined);
    pane({ tools: tools({ edit }) });
    // Your own reply: its menu opens with Edit.
    const own = screen
      .getAllByRole("listitem")
      .find((item) => item.dataset.messageId === "r2")!;
    await userEvent.click(messageMenuButton(own));
    await userEvent.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.edit }),
    );
    const box = screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder);
    await userEvent.clear(box);
    await userEvent.type(box, "yes, in the chapter room{Enter}");
    expect(edit).toHaveBeenCalledWith(
      "r2",
      "yes, in the chapter room",
      "root",
      [],
      [],
    );
  });

  it("lets an edit go when its message is deleted underneath it (#9020)", async () => {
    const view = pane();
    const own = screen
      .getAllByRole("listitem")
      .find((item) => item.dataset.messageId === "r2")!;
    await userEvent.click(messageMenuButton(own));
    await userEvent.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.edit }),
    );
    const box = screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder);
    expect(box).not.toHaveValue("");
    thread.current = {
      ...thread.current,
      messages: REPLIES.map((reply) =>
        reply.id === "r2" ? { ...reply, is_deleted: true } : reply,
      ),
    };
    again(view, {});
    expect(box).toHaveValue("");
  });

  it("offers no Reply or thread rows on a reply, which answers the thread", async () => {
    pane();
    const other = screen
      .getAllByRole("listitem")
      .find((item) => item.dataset.messageId === "r1")!;
    await userEvent.click(messageMenuButton(other));
    expect(
      screen.queryByRole("menuitem", { name: MESSAGE_MENU_WORDS.reply }),
    ).toBeNull();
    expect(
      screen.queryByRole("menuitem", {
        name: MESSAGE_MENU_WORDS.replyInThread,
      }),
    ).toBeNull();
    expect(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.copyText }),
    ).toBeInTheDocument();
  });

  it("follows the thread from its More", async () => {
    pane();
    await userEvent.click(
      screen.getByRole("button", { name: moreLabel(ROOT_TITLE) }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: SIDE_PANE_WORDS.follow }),
    );
    expect(thread.current.setFollow).toHaveBeenCalledWith("following");
  });

  it("offers Stop following once the member follows it", async () => {
    thread.current.followState = "following";
    pane();
    await userEvent.click(
      screen.getByRole("button", { name: moreLabel(ROOT_TITLE) }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: SIDE_PANE_WORDS.unfollow }),
    );
    expect(thread.current.setFollow).toHaveBeenCalledWith("none");
  });

  it("closes with its X beside the conversation", async () => {
    const onClose = vi.fn();
    pane({ onClose });
    await userEvent.click(
      screen.getByRole("button", { name: closeLabel(ROOT_TITLE) }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("goes back to the conversation in a narrow window, with no X", async () => {
    const onBack = vi.fn();
    pane({ over: true, onClose: onBack });
    expect(
      screen.queryByRole("button", {
        name: closeLabel(ROOT_TITLE),
      }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: backLabel("# Brothers") }),
    );
    expect(onBack).toHaveBeenCalled();
  });

  it("says where the member can't reply, in place of the box", () => {
    pane({
      tools: tools({ canReply: false, closedLine: COMPOSER_WORDS.readOnly }),
    });
    expect(
      screen.queryByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder),
    ).toBeNull();
    expect(screen.getByText(COMPOSER_WORDS.readOnly)).toBeInTheDocument();
  });

  // #8299: a timeout or mute holds the thread's box as it does the channel's.
  it("draws the held box in the composer's place while timed out", () => {
    pane({
      tools: tools({
        canReply: false,
        held: {
          kind: "timeout",
          title: "Timed out",
          detail: "42 minutes left",
          label: "Timed out, 42 minutes left",
          endsAt: Date.now() + 42 * 60_000,
        },
      }),
    });
    expect(
      screen.getByRole("status", { name: "Timed out, 42 minutes left" }),
    ).toHaveTextContent("Timed out42 minutes left");
    expect(screen.queryByText(COMPOSER_WORDS.readOnly)).toBeNull();
    expect(
      screen.queryByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder),
    ).toBeNull();
  });

  it("offers earlier replies, and says when they didn't load", async () => {
    thread.current.hasOlder = true;
    thread.current.loadOlder = vi.fn(async () => ({ error: "offline" }));
    pane();
    await userEvent.click(
      screen.getByRole("button", { name: SIDE_PANE_WORDS.earlierReplies }),
    );
    expect(
      await screen.findByText(SIDE_PANE_WORDS.earlierFailed),
    ).toBeInTheDocument();
  });

  it("keeps the keyboard in the thread as earlier replies load, so Escape still closes it (#9041)", async () => {
    thread.current.hasOlder = true;
    thread.current.loadOlder = vi.fn(async () => ({ error: null }));
    const onClose = vi.fn();
    const view = pane({ onClose });
    const earlier = () =>
      screen.queryByRole("button", { name: SIDE_PANE_WORDS.earlierReplies });
    await userEvent.click(earlier()!);
    // A page on its way, with more behind it: the button keeps its focus.
    thread.current = { ...thread.current, isLoadingOlder: true };
    again(view, { onClose });
    expect(earlier()).toHaveFocus();
    expect(earlier()).toBeEnabled();
    thread.current = { ...thread.current, isLoadingOlder: false };
    again(view, { onClose });
    expect(earlier()).toHaveFocus();
    // The last page: the button goes, and the pane has the focus.
    thread.current = { ...thread.current, hasOlder: false };
    again(view, { onClose });
    expect(earlier()).toBeNull();
    expect(
      screen.getByRole("region", { name: SIDE_PANE_WORDS.thread }),
    ).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("leaves the focus where the member took it while earlier replies loaded", async () => {
    thread.current.hasOlder = true;
    thread.current.loadOlder = vi.fn(async () => ({ error: null }));
    const view = pane();
    await userEvent.click(
      screen.getByRole("button", { name: SIDE_PANE_WORDS.earlierReplies }),
    );
    const box = screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder);
    await userEvent.click(box);
    thread.current = { ...thread.current, hasOlder: false };
    again(view, {});
    expect(box).toHaveFocus();
  });

  it("shows a load error with Try again when the thread can't be read", async () => {
    thread.current.root = null;
    // A busy server: one Try again may cure.
    thread.current.metaError = { status: 503 };
    pane();
    expect(screen.getByText(SIDE_PANE_WORDS.threadFailed)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(thread.current.retryLoad).toHaveBeenCalled();
  });

  it("says when nobody has replied yet", () => {
    thread.current.messages = [];
    pane();
    expect(screen.getByText(EMPTY_PLACES.thread.line)).toBeInTheDocument();
  });

  it("offers Forward in a reply's More, and hands the message to the conversation's picker (#6524)", async () => {
    const forward = vi.fn();
    pane({ tools: tools({ forward }) });
    const reply = screen
      .getAllByRole("listitem")
      .find((item) => item.dataset.messageId === "r1")!;
    await userEvent.click(messageMenuButton(reply));
    await userEvent.click(
      screen.getByRole("menuitem", { name: CONTROL_WORDS.more }),
    );
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: MESSAGE_MENU_WORDS.forward,
      }),
    );
    expect(forward).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }));
  });

  it("asks before a reply is deleted, and deletes it from the thread", async () => {
    const remove = vi.fn(async () => undefined);
    pane({ tools: tools({ remove }) });
    const own = screen
      .getAllByRole("listitem")
      .find((item) => item.dataset.messageId === "r2")!;
    await userEvent.click(messageMenuButton(own));
    await userEvent.click(
      screen.getByRole("menuitem", { name: CONTROL_WORDS.more }),
    );
    await userEvent.keyboard("{ArrowRight}");
    const del = await screen.findByRole("menuitem", {
      name: MESSAGE_MENU_WORDS.delete,
    });
    await userEvent.click(del);
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: MESSAGE_MENU_WORDS.delete,
      }),
    );
    expect(remove).toHaveBeenCalledWith("r2", "root");
  });

  it("offers Close poll on the member's own poll in a reply, asks, and closes it in the thread (#6804)", async () => {
    const closePoll = vi.fn(async () => undefined);
    const poll = {
      kind: "poll",
      payload: {
        question: "formal date",
        options: [
          { id: "a", label: "april 11" },
          { id: "b", label: "april 18" },
        ],
        closes_at: null,
      },
    } as Partial<ChatMessage>;
    thread.current.messages = [message("r1", "u1", "formal date", poll)];
    pane({ tools: tools({ closePoll }) });
    const own = screen
      .getAllByRole("listitem")
      .find((item) => item.dataset.messageId === "r1")!;
    await userEvent.click(messageMenuButton(own));
    await userEvent.click(
      screen.getByRole("menuitem", { name: CONTROL_WORDS.more }),
    );
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.click(
      await screen.findByRole("menuitem", { name: CLOSE_POLL_LABEL }),
    );
    expect(closePoll).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: CLOSE_POLL_CONFIRM_LABEL,
      }),
    );
    expect(closePoll).toHaveBeenCalledWith("r1", "root");
  });

  it("closes a sign-up in a reply in the thread, and offers it only where answers are taken (#7590)", async () => {
    const closeCard = vi.fn(async () => undefined);
    const signup = {
      kind: "signup",
      payload: {
        title: "Setup crew",
        slots: [{ id: "a", label: "Tables", capacity: 2 }],
        closes_at: null,
      },
    } as Partial<ChatMessage>;
    thread.current.messages = [message("r1", "u1", "Setup crew", signup)];
    const more = async () => {
      const own = screen
        .getAllByRole("listitem")
        .find((item) => item.dataset.messageId === "r1")!;
      await userEvent.click(messageMenuButton(own));
      await userEvent.click(
        screen.getByRole("menuitem", { name: CONTROL_WORDS.more }),
      );
      await userEvent.keyboard("{ArrowRight}");
      await screen.findByRole("menuitem", { name: MESSAGE_MENU_WORDS.delete });
      return screen.queryByRole("menuitem", { name: CLOSE_SIGNUP_LABEL });
    };
    // The card's row reads who signed up.
    const wrapper = withRoster(
      vi.fn(async () => ({ data: [] })),
      "ch-signup",
    );
    pane({ tools: tools({ closeCard, act: null }) }, { wrapper });
    expect(await more()).toBeNull();
    cleanup();

    pane({ tools: tools({ closeCard }) }, { wrapper });
    await userEvent.click((await more())!);
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: CLOSE_SIGNUP_CONFIRM_LABEL,
      }),
    );
    expect(closeCard).toHaveBeenCalledWith("r1", "root", "signup");
  });

  it("reads the first message again once it is deleted, where the channel doesn't hold it", async () => {
    const own = { ...ROOT, sender_id: "u1" };
    const remove = vi.fn(async () => undefined);
    const deleteFirst = async () => {
      const first = screen
        .getAllByRole("listitem")
        .find((item) => item.dataset.messageId === "root")!;
      await userEvent.click(messageMenuButton(first));
      await userEvent.click(
        screen.getByRole("menuitem", { name: CONTROL_WORDS.more }),
      );
      await userEvent.keyboard("{ArrowRight}");
      await userEvent.click(
        await screen.findByRole("menuitem", {
          name: MESSAGE_MENU_WORDS.delete,
        }),
      );
      await userEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: /delete/i,
        }),
      );
    };
    const { refreshRoot } = thread.current;
    pane({ heldRoot: own, tools: tools({ remove }) });
    await deleteFirst();
    expect(remove).toHaveBeenCalledWith("root", null);
    expect(refreshRoot).not.toHaveBeenCalled();
    cleanup();

    thread.current.root = own;
    pane({ tools: tools({ remove }) });
    await deleteFirst();
    await waitFor(() => expect(refreshRoot).toHaveBeenCalledTimes(1));
  });

  it("edits the first message as a channel message, not a reply", async () => {
    const edit = vi.fn(async () => undefined);
    pane({
      heldRoot: { ...ROOT, sender_id: "u1" },
      tools: tools({ edit }),
    });
    const first = screen
      .getAllByRole("listitem")
      .find((item) => item.dataset.messageId === "root")!;
    await userEvent.click(messageMenuButton(first));
    await userEvent.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.edit }),
    );
    const box = screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder);
    await userEvent.clear(box);
    await userEvent.type(box, "chapter is at 7{Enter}");
    expect(edit).toHaveBeenCalledWith("root", "chapter is at 7", null, [], []);
  });

  it("reacts on a reply in the thread, and on the first message in the channel", async () => {
    const react = vi.fn(async () => undefined);
    pane({
      tools: tools({ react }),
    });
    thread.current.messages = [
      {
        ...REPLIES[0]!,
        reactions: { "reaction:\u{1F44D}": ["u3"] },
      },
    ];
    cleanup();
    pane({
      heldRoot: { ...ROOT, reactions: { "reaction:\u{1F44D}": ["u2"] } },
      tools: tools({ react }),
    });
    const chips = screen.getAllByRole("button", { name: /reacted with/ });
    // A chip draws its emoji as Noto's image (#6735).
    expect(chips[0]!.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f44d.png",
    );
    await userEvent.click(chips[0]!);
    await userEvent.click(chips[1]!);
    expect(react).toHaveBeenNthCalledWith(1, "root", "\u{1F44D}", null);
    expect(react).toHaveBeenNthCalledWith(2, "r1", "\u{1F44D}", "root");
  });

  it("takes the viewer's own reaction back from a reply, naming its thread", async () => {
    const react = vi.fn(async () => undefined);
    const unreact = vi.fn(async () => undefined);
    thread.current.messages = [
      { ...REPLIES[0]!, reactions: { "reaction:\u{1F44D}": ["u3", "u1"] } },
    ];
    pane({ tools: tools({ react, unreact }) });
    await userEvent.click(screen.getByRole("button", { name: /reacted with/ }));
    expect(unreact).toHaveBeenCalledExactlyOnceWith("r1", "\u{1F44D}", "root");
    expect(react).not.toHaveBeenCalled();
  });

  it("takes a reaction where the member may react and not reply", async () => {
    const react = vi.fn(async () => undefined);
    thread.current.messages = [
      { ...REPLIES[0]!, reactions: { "reaction:\u{1F44D}": ["u3"] } },
    ];
    const chip = () => screen.getByRole("button", { name: /reacted with/ });
    const { unmount } = pane({ tools: tools({ canReply: false, react }) });
    await userEvent.click(chip());
    expect(react).toHaveBeenCalledExactlyOnceWith("r1", "\u{1F44D}", "root");
    unmount();

    pane({ tools: tools({ canReact: false, react }) });
    expect(chip()).toBeDisabled();
  });

  it("counts and names a reply's reactors after the block list (#2632, #6627)", async () => {
    thread.current.messages = [
      {
        ...REPLIES[0]!,
        reactions: { "reaction:\u{1F44D}": ["u3", "blocked-member"] },
      },
    ];
    pane();
    const chip = screen.getByRole("button", {
      name: "1 reacted with \u{1F44D}",
    });
    chip.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Reacted with \u{1F44D} by Person u3",
    );
  });

  it("votes on a poll in a reply in the thread, and on the first message in the channel", async () => {
    const poll = {
      kind: "poll",
      payload: {
        question: "formal date",
        options: [
          { id: "a", label: "april 11" },
          { id: "b", label: "april 18" },
        ],
        closes_at: null,
      },
    } as Partial<ChatMessage>;
    const act = vi.fn(async () => undefined);
    thread.current.messages = [message("r1", "u3", "formal date", poll)];
    pane({
      heldRoot: message("root", "u2", "formal date", poll),
      tools: tools({ act }),
    });
    const [first, reply] = screen.getAllByRole("radiogroup", {
      name: "formal date",
    });
    await userEvent.click(
      within(first!).getByRole("radio", { name: /^april 11, / }),
    );
    await userEvent.click(
      within(reply!).getByRole("radio", { name: /^april 18, / }),
    );
    expect(act).toHaveBeenNthCalledWith(
      1,
      "root",
      "vote",
      { option_id: "a" },
      null,
    );
    expect(act).toHaveBeenNthCalledWith(
      2,
      "r1",
      "vote",
      { option_id: "b" },
      "root",
    );
  });

  it("takes no vote in the thread where nothing may be answered", async () => {
    thread.current.messages = [
      message("r1", "u3", "formal date", {
        kind: "poll",
        payload: {
          question: "formal date",
          options: [
            { id: "a", label: "april 11" },
            { id: "b", label: "april 18" },
          ],
          closes_at: null,
        },
      } as Partial<ChatMessage>),
    ];
    pane({ tools: tools({ act: null }) });
    expect(screen.getByRole("radio", { name: /^april 11, / })).toBeDisabled();
  });

  it("says why a reply didn't send, and keeps it as a row to retry", async () => {
    thread.current.send = vi.fn(async () => ({ error: "Slow down." }));
    pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder),
      "after roll call{Enter}",
    );
    await vi.waitFor(() =>
      expect(toasts.lines).toEqual([
        `${SIDE_PANE_WORDS.replyNotSent} Slow down.`,
      ]),
    );
  });

  it("keeps the words, and the person picked, when the reply was refused before it became a row", async () => {
    thread.current.send = vi.fn(async () => ({ error: "You're signed out." }));
    pane({ tools: tools({ viewerId: null, mentions: MAYA }) });
    const box = screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder);
    await userEvent.type(box, "ask @ma");
    await userEvent.click(screen.getByRole("option", { name: /Maya Kim/ }));
    await userEvent.type(box, "{Enter}");
    await vi.waitFor(() =>
      expect(toasts.lines).toContain(
        `${SIDE_PANE_WORDS.replyNotSent} You're signed out.`,
      ),
    );
    expect(box).toHaveValue("ask @Maya Kim ");
    // Sent again, the pick still goes with it.
    await userEvent.type(box, "{Enter}");
    expect(thread.current.send).toHaveBeenLastCalledWith(
      "ask @Maya Kim",
      undefined,
      [{ user_id: "u9", label: "Maya Kim" }],
      undefined,
      [],
      [],
    );
  });

  it("holds a reply offline and says why, since a reply has no outbox", async () => {
    network.isOffline = true;
    pane();
    expect(
      screen
        .getAllByRole("status")
        .some((node) => node.textContent?.includes(SIDE_PANE_WORDS.offline)),
    ).toBe(true);
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder),
      "after roll call{Enter}",
    );
    expect(thread.current.send).not.toHaveBeenCalled();
  });

  it("closes on Escape, and goes back on it in a narrow window", async () => {
    const onClose = vi.fn();
    pane({ onClose });
    screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder).focus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const onBack = vi.fn();
    pane({ over: true, onClose: onBack });
    screen.getByPlaceholderText(SIDE_PANE_WORDS.threadPlaceholder).focus();
    await userEvent.keyboard("{Escape}");
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("stays open on Escape with words typed in the reply", async () => {
    const onClose = vi.fn();
    pane({ onClose });
    const reply = screen.getByPlaceholderText(
      SIDE_PANE_WORDS.threadPlaceholder,
    );
    await userEvent.type(reply, "after roll call");
    await userEvent.keyboard("{Escape}{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(reply).toHaveFocus();
  });

  it("leaves Escape to an edit in progress, which it stops", async () => {
    const onClose = vi.fn();
    pane({ onClose });
    const own = screen
      .getAllByRole("listitem")
      .find((item) => item.dataset.messageId === "r2")!;
    await userEvent.click(messageMenuButton(own));
    await userEvent.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.edit }),
    );
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("a GIF in a thread's reply (#6450 step 3b)", () => {
  it("opens the picker from the plus menu and sends the pick as a reply", async () => {
    gifs.available = true;
    const user = userEvent.setup();
    pane();
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.add }));
    await user.click(
      screen.getByRole("menuitem", { name: COMPOSER_WORDS.gif }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Send GIF: thumbs up" }),
    );
    expect(thread.current.sendGif).toHaveBeenCalledWith(
      expect.objectContaining({ id: "g1", token: "signed" }),
    );
  });

  it("says a GIF reply didn't send", async () => {
    gifs.available = true;
    thread.current.sendGif = vi.fn(async () => ({ error: "No connection." }));
    const user = userEvent.setup();
    pane();
    await user.click(screen.getByRole("button", { name: COMPOSER_WORDS.add }));
    await user.click(
      screen.getByRole("menuitem", { name: COMPOSER_WORDS.gif }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Send GIF: thumbs up" }),
    );
    await waitFor(() =>
      expect(toasts.lines.at(-1)).toContain("No connection."),
    );
  });

  it("has no plus offline, since a reply has no queue", () => {
    gifs.available = true;
    network.isOffline = true;
    pane();
    expect(
      screen.queryByRole("button", { name: COMPOSER_WORDS.add }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: COMPOSER_WORDS.sendGif }),
    ).not.toBeInTheDocument();
  });
});

describe("files and photos in a thread's reply", () => {
  beforeEach(() => {
    resetStagedFilesForTests();
    URL.createObjectURL = vi.fn(() => "blob:thread-picked");
    URL.revokeObjectURL = vi.fn();
    uploads.mint
      .mockReset()
      .mockImplementation(async ({ body }: { body: { files: unknown[] } }) => ({
        tickets: body.files.map(() => ({
          storage_path: "chapters/c1/thread-photo.png",
          upload_url: "https://storage.test/put",
        })),
      }));
    uploads.put.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    resetStagedFilesForTests();
  });

  it("uploads with for_thread: true, enables attachment-only send, and forwards attachments", async () => {
    const user = userEvent.setup();
    const { container } = pane({ rootId: "root-attach-1" });
    const input =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(["hello-pixels"], "shot.png", { type: "image/png" });
    await user.upload(input, file);

    await waitFor(() =>
      expect(uploads.mint).toHaveBeenCalledWith({
        id: "c1",
        signal: expect.any(AbortSignal),
        body: {
          files: [
            expect.objectContaining({
              filename: "shot.png",
              content_type: "image/png",
            }),
          ],
          for_thread: true,
        },
      }),
    );

    const sendButton = screen.getByRole("button", {
      name: COMPOSER_WORDS.send,
    });
    await waitFor(() =>
      expect(sendButton).not.toHaveAttribute("aria-disabled", "true"),
    );
    await user.click(sendButton);

    expect(thread.current.send).toHaveBeenCalledWith(
      "",
      undefined,
      [],
      undefined,
      [],
      [
        expect.objectContaining({
          storagePath: "chapters/c1/thread-photo.png",
          filename: "shot.png",
          contentType: "image/png",
        }),
      ],
    );
  });

  it("accepts dropped files on the thread pane and disables Send while upload is in flight", async () => {
    let finishPut: (() => void) | null = null;
    uploads.put.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishPut = resolve;
        }),
    );
    pane({ rootId: "root-attach-2" });
    const region = screen.getByRole("region", { name: SIDE_PANE_WORDS.thread });
    const file = new File(["drop-bytes"], "notes.pdf", {
      type: "application/pdf",
    });
    fireEvent.drop(region, {
      dataTransfer: { types: ["Files"], files: [file] },
    });

    await waitFor(() =>
      expect(uploads.mint).toHaveBeenCalledWith({
        id: "c1",
        signal: expect.any(AbortSignal),
        body: {
          files: [
            expect.objectContaining({
              filename: "notes.pdf",
            }),
          ],
          for_thread: true,
        },
      }),
    );
    expect(
      screen.getByRole("button", { name: COMPOSER_WORDS.send }),
    ).toHaveAttribute("aria-disabled", "true");

    finishPut!();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: COMPOSER_WORDS.send }),
      ).not.toHaveAttribute("aria-disabled", "true"),
    );
  });

  it("covers a file with no ring while it waits for a connection (#9543)", async () => {
    uploads.put.mockImplementation(() => new Promise<void>(() => undefined));
    const view = pane({ rootId: "root-wait" });
    fireEvent.drop(
      screen.getByRole("region", { name: SIDE_PANE_WORDS.thread }),
      {
        dataTransfer: {
          types: ["Files"],
          files: [new File(["p"], "wait.png", { type: "image/png" })],
        },
      },
    );
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    view.unmount();
    network.isOffline = true;
    pane({ rootId: "root-wait" });
    expect(
      screen.getByRole("button", {
        name: COMPOSER_WORDS.removeFile("wait.png"),
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("keeps staged files isolated between different threads in the same channel", async () => {
    const user = userEvent.setup();
    const view = pane({ rootId: "root-a" });
    const input =
      view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(["a"], "only-in-a.png", { type: "image/png" });
    await user.upload(input, file);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: COMPOSER_WORDS.send }),
      ).not.toHaveAttribute("aria-disabled", "true"),
    );

    view.unmount();
    pane({ rootId: "root-b" });
    expect(
      screen.getByRole("button", { name: COMPOSER_WORDS.send }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("uploads with for_thread: true and sends in a read-only announcement channel's thread", async () => {
    const user = userEvent.setup();
    const { container } = pane({
      rootId: "root-ann",
      tools: tools({ canPost: false, canReply: true }),
    });
    const input =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(["announce-pic"], "flyer.png", { type: "image/png" });
    await user.upload(input, file);

    await waitFor(() =>
      expect(uploads.mint).toHaveBeenCalledWith({
        id: "c1",
        signal: expect.any(AbortSignal),
        body: {
          files: [
            expect.objectContaining({
              filename: "flyer.png",
            }),
          ],
          for_thread: true,
        },
      }),
    );

    const sendButton = screen.getByRole("button", {
      name: COMPOSER_WORDS.send,
    });
    await waitFor(() =>
      expect(sendButton).not.toHaveAttribute("aria-disabled", "true"),
    );
    await user.click(sendButton);

    expect(thread.current.send).toHaveBeenCalledWith(
      "",
      undefined,
      [],
      undefined,
      [],
      [
        expect.objectContaining({
          storagePath: "chapters/c1/thread-photo.png",
          filename: "flyer.png",
        }),
      ],
    );
  });

  it("keeps thread staging and channel staging isolated from each other", async () => {
    const user = userEvent.setup();
    let channelCount = 0;
    function ChannelProbe() {
      const staged = useStagedFiles("c1");
      channelCount = staged.files.length;
      return <div data-testid="channel-staged">{staged.files.length}</div>;
    }
    const view = render(
      <>
        <ChannelProbe />
        <ThreadPane
          channelId="c1"
          name="Brothers"
          direct={false}
          rootId="root-iso"
          heldRoot={null}
          tools={tools()}
        />
      </>,
    );
    const input =
      view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(
      input,
      new File(["thread-only"], "thread.png", { type: "image/png" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: COMPOSER_WORDS.send }),
      ).not.toHaveAttribute("aria-disabled", "true"),
    );
    expect(channelCount).toBe(0);
    expect(screen.getByTestId("channel-staged")).toHaveTextContent("0");
  });

  it("has no Send later between chapters, nor a line for what waits", () => {
    const { unmount } = pane();
    expect(screen.getByTestId("scheduled-line")).toBeInTheDocument();
    unmount();
    pane({ tools: tools({ between: true }) });
    expect(screen.queryByTestId("scheduled-line")).toBeNull();
    expect(
      screen.getByRole("textbox", { name: SIDE_PANE_WORDS.threadPlaceholder }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: SCHEDULE_COPY.sendLater }),
    ).toBeNull();
  });

  it("carries staged files when using Send later in a thread", async () => {
    sendLaterMock.schedule.mockClear();
    const user = userEvent.setup();
    const { container } = pane({ rootId: "root-later" });
    const input =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(
      input,
      new File(["later-pic"], "later.png", { type: "image/png" }),
    );
    const sendButton = screen.getByRole("button", {
      name: COMPOSER_WORDS.send,
    });
    await waitFor(() =>
      expect(sendButton).not.toHaveAttribute("aria-disabled", "true"),
    );

    await user.click(
      screen.getByRole("button", { name: SCHEDULE_COPY.sendLater }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.inAnHour }),
    );

    await waitFor(() =>
      expect(sendLaterMock.schedule).toHaveBeenCalledTimes(1),
    );
    expect(sendLaterMock.schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: [
          expect.objectContaining({
            storagePath: "chapters/c1/thread-photo.png",
            filename: "later.png",
          }),
        ],
      }),
    );
  });

  it("refuses drops on the thread pane while offline or editing a reply", async () => {
    const file = new File(["refused"], "blocked.png", { type: "image/png" });

    // Offline
    network.isOffline = true;
    const offlineView = pane({ rootId: "root-offline-drop" });
    const offlineRegion = screen.getByRole("region", {
      name: SIDE_PANE_WORDS.thread,
    });
    fireEvent.drop(offlineRegion, {
      dataTransfer: { types: ["Files"], files: [file] },
    });
    expect(uploads.mint).not.toHaveBeenCalled();
    offlineView.unmount();

    // Editing
    network.isOffline = false;
    const user = userEvent.setup();
    pane({ rootId: "root-edit-drop" });
    const editRow = screen
      .getByText("yes")
      .closest<HTMLElement>("[data-message-id]")!;
    await user.click(messageMenuButton(editRow));
    await user.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.edit }),
    );
    const editRegion = screen.getByRole("region", {
      name: SIDE_PANE_WORDS.thread,
    });
    fireEvent.drop(editRegion, {
      dataTransfer: { types: ["Files"], files: [file] },
    });
    expect(uploads.mint).not.toHaveBeenCalled();
  });

  it("stages drops on the thread in the thread and drops on the conversation beside it in the channel", async () => {
    function SideBySide() {
      const conversation = useRef<HTMLDivElement | null>(null);
      return (
        <>
          <div ref={conversation} data-testid="conversation-beside">
            <Composer
              placeholder="Message #brothers"
              draft=""
              onDraftChange={vi.fn()}
              target={null}
              onCancelTarget={vi.fn()}
              onSaveEdit={vi.fn()}
              onTyping={vi.fn()}
              onSend={vi.fn()}
              uploadTo="c1"
              dropZone={conversation}
            />
          </div>
          <ThreadPane
            channelId="c1"
            name="Brothers"
            direct={false}
            rootId="root-drop-sep"
            heldRoot={null}
            tools={tools()}
          />
        </>
      );
    }

    render(<SideBySide />);
    const conversationEl = screen.getByTestId("conversation-beside");
    const threadRegion = screen.getByRole("region", {
      name: SIDE_PANE_WORDS.thread,
    });

    const threadFile = new File(["t"], "thread-drop.png", {
      type: "image/png",
    });
    fireEvent.drop(threadRegion, {
      dataTransfer: { types: ["Files"], files: [threadFile] },
    });

    await waitFor(() =>
      expect(uploads.mint).toHaveBeenCalledWith({
        id: "c1",
        signal: expect.any(AbortSignal),
        body: {
          files: [
            expect.objectContaining({
              filename: "thread-drop.png",
            }),
          ],
          for_thread: true,
        },
      }),
    );
    await waitFor(() =>
      expect(
        within(threadRegion).getByRole("button", { name: COMPOSER_WORDS.send }),
      ).not.toHaveAttribute("aria-disabled", "true"),
    );
    expect(
      within(conversationEl).getByRole("button", { name: COMPOSER_WORDS.send }),
    ).toHaveAttribute("aria-disabled", "true");

    const channelFile = new File(["c"], "channel-drop.png", {
      type: "image/png",
    });
    fireEvent.drop(conversationEl, {
      dataTransfer: { types: ["Files"], files: [channelFile] },
    });

    await waitFor(() =>
      expect(uploads.mint).toHaveBeenCalledWith({
        id: "c1",
        signal: expect.any(AbortSignal),
        body: expect.not.objectContaining({ for_thread: true }),
      }),
    );
    await waitFor(() =>
      expect(
        within(conversationEl).getByRole("button", {
          name: COMPOSER_WORDS.send,
        }),
      ).not.toHaveAttribute("aria-disabled", "true"),
    );
    // Thread staging remains intact after dropping on the conversation beside it.
    expect(
      within(threadRegion).getByRole("button", { name: COMPOSER_WORDS.send }),
    ).not.toHaveAttribute("aria-disabled", "true");
  });
});
it("draws who is typing in the thread in Noto, keeping the characters", () => {
  thread.current = { ...thread.current, typingUsers: ["🏈"] };
  const { container } = pane();
  // The mocked name is "Person <id>", so this typist reads "Person 🏈".
  const row = container.querySelector(".ui-typing-row-row")!;
  expect(row).toHaveTextContent("Person 🏈 is typing");
  expect(row.querySelectorAll(".ui-typing-row-dot")).toHaveLength(3);
  const name = screen.getByText("Person", { selector: ".ui-typing-row-name" });
  expect(emojiSources(name)).toEqual([notoPath("🏈")]);
});

describe("the newest reply, as the rows change height", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The pane drawn with a list 1000 tall, and the resize it would hear. */
  function sized() {
    const heard: { on: Element[]; tell: () => void }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        on: Element[] = [];
        constructor(tell: () => void) {
          heard.push({ on: this.on, tell });
        }
        observe(node: Element) {
          this.on.push(node);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const view = pane();
    const { container } = view;
    const list = screen.getByRole("list", { name: SIDE_PANE_WORDS.thread });
    let height = 1000;
    Object.defineProperty(list, "scrollHeight", { get: () => height });
    Object.defineProperty(list, "clientHeight", { get: () => 400 });
    // As a browser holds it: never past the end.
    let top = 0;
    Object.defineProperty(list, "scrollTop", {
      get: () => top,
      set: (to: number) => {
        top = Math.max(0, Math.min(to, height - 400));
      },
    });
    const row = container.querySelector(".ui-typing-row-row")!;
    const grow = (to: number, told = true) => {
      height = to;
      if (!told) return;
      for (const { on, tell } of heard)
        if (on.some((node) => node !== list && node.contains(row))) tell();
    };
    return { view, list, grow };
  }

  it("stays in sight at the end, as when the typing row opens (Paul, 2026-12-22)", () => {
    const { list, grow } = sized();
    list.scrollTop = 600;
    fireEvent.scroll(list);
    grow(1040);
    expect(list.scrollTop).toBe(640);
  });

  it("doesn't take its own scroll, heard after a row grew, for the member leaving (#8076)", () => {
    const { list, grow } = sized();
    // Put at the end by the pane, as when the rows first measure.
    list.scrollTop = 600;
    fireEvent.scroll(list);
    grow(1040);
    // A photo loads below before the browser reports that scroll.
    grow(1300, false);
    fireEvent.scroll(list);
    expect(list.scrollTop).toBe(900);
    grow(1340);
    expect(list.scrollTop).toBe(940);
  });

  it("follows on from a link whose reply was already in view, which scrolls nothing", () => {
    const { view, list, grow } = sized();
    list.scrollTop = 600;
    fireEvent.scroll(list);
    again(view, { seek: "r1" });
    expect(scrollWithin).toHaveBeenCalled();
    grow(1040);
    expect(list.scrollTop).toBe(640);
  });

  it("leaves a member who is reading back where they are", () => {
    const { list, grow } = sized();
    list.scrollTop = 200;
    fireEvent.scroll(list);
    grow(1040);
    expect(list.scrollTop).toBe(200);
  });
});

describe("a thread drawn afresh", () => {
  // jsdom lays nothing out: each message here is 500 tall, in a list 400 tall.
  const list = () => screen.getByRole("list", { name: SIDE_PANE_WORDS.thread });
  const rows = () => [...list().querySelectorAll("[data-message-id]")];
  let top = 0;
  beforeEach(() => {
    top = 0;
    const proto = HTMLElement.prototype;
    vi.spyOn(proto, "clientHeight", "get").mockReturnValue(400);
    vi.spyOn(proto, "clientWidth", "get").mockReturnValue(380);
    vi.spyOn(proto, "scrollHeight", "get").mockImplementation(
      () => rows().length * 500,
    );
    Object.defineProperty(proto, "scrollTop", {
      configurable: true,
      get: () => top,
      set: (to: number) => {
        top = Math.max(0, Math.min(to, rows().length * 500 - 400));
      },
    });
    vi.spyOn(proto, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const at = rows().indexOf(this);
      const from = at === -1 ? 0 : at * 500 - top;
      const height = at === -1 ? 0 : 500;
      return { top: from, height, bottom: from + height } as DOMRect;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, "scrollTop");
  });

  it("is where it was left when it is come back to, and at its newest when it is opened", () => {
    const view = pane();
    const end = rows().length * 500 - 400;
    expect(end).toBeGreaterThan(300);
    expect(top).toBe(end);
    top = 150;
    fireEvent.scroll(list());
    view.unmount();
    top = 0;
    const back = pane({ cameBack: true });
    expect(top).toBe(150);
    back.unmount();
    pane();
    expect(top).toBe(end);
  });
});

describe("emoji in people's names (#6796)", () => {
  it("draws the person a direct thread is with, under its title, in Noto", () => {
    pane({ name: "Sam 🏈", direct: true });
    const line = screen.getByText(/^Sam/, { selector: "p" });
    expect(line).toHaveTextContent("Sam 🏈");
    expect(emojiSources(line)).toEqual([notoPath("🏈")]);
  });
});

describe("a link to a reply (#7194)", () => {
  const litRows = () =>
    [...document.querySelectorAll("[data-message-id]")]
      .filter((row) =>
        row.className.includes("ui-message-frame-row--fill-jump"),
      )
      .map((row) => row.getAttribute("data-message-id"));

  it("scrolls to the reply, lights it, and lets the link go", () => {
    const onSought = vi.fn();
    pane({ seek: "r1", onSought });
    const [row, options] = vi.mocked(scrollWithin).mock.calls[0] ?? [];
    expect((row as HTMLElement).dataset.messageId).toBe("r1");
    expect(options).toMatchObject({ block: "center" });
    expect(litRows()).toEqual(["r1"]);
    expect(onSought).toHaveBeenCalledWith("r1");
  });

  /** What the thread says over its replies about the link's reply. */
  const jumpLine = () =>
    document.querySelector("[role=status][aria-live=polite]") as HTMLElement;

  it("pages back for a reply older than the loaded ones, then goes to it", async () => {
    const onSought = vi.fn();
    // The older page is still being read when the test looks.
    thread.current = {
      ...thread.current,
      hasOlder: true,
      loadOlder: vi.fn(() => new Promise(() => undefined)),
    };
    const view = pane({ seek: "r0", onSought });
    await waitFor(() =>
      expect(thread.current.loadOlder).toHaveBeenCalledTimes(1),
    );
    expect(onSought).not.toHaveBeenCalled();
    expect(jumpLine()).toHaveTextContent(JUMP_SEEKING_COPY);
    // The older page lands with the reply in it.
    thread.current = {
      ...thread.current,
      hasOlder: false,
      messages: [message("r0", "u3", "first reply"), ...REPLIES],
    };
    again(view, { seek: "r0", onSought });
    await waitFor(() => expect(litRows()).toEqual(["r0"]));
    expect(onSought).toHaveBeenCalledWith("r0");
    expect(jumpLine()).toHaveTextContent("");
  });

  it("waits while the replies are being read, and lets a reply that is gone go, saying so", async () => {
    const onSought = vi.fn();
    thread.current = { ...thread.current, isReadingReplies: true };
    const view = pane({ seek: "gone", onSought });
    expect(onSought).not.toHaveBeenCalled();
    thread.current = { ...thread.current, isReadingReplies: false };
    again(view, { seek: "gone", onSought });
    await waitFor(() => expect(onSought).toHaveBeenCalledWith("gone"));
    expect(thread.current.loadOlder).not.toHaveBeenCalled();
    expect(scrollWithin).not.toHaveBeenCalled();
    expect(jumpLine()).toHaveTextContent(UNREACHABLE_COPY.missing);
  });

  it("stops after one older read that failed, and says why", async () => {
    const onSought = vi.fn();
    // `loadOlder` leaves "earlier replies" on after a failure.
    const loadOlder = vi.fn(async () => ({ error: "offline" }));
    thread.current = { ...thread.current, hasOlder: true, loadOlder };
    pane({ seek: "r0", onSought });
    // The line is drawn and the link let go in separate commits, so wait for
    // both, as the next test does (the second came late on a loaded CI runner).
    await waitFor(() => {
      expect(jumpLine()).toHaveTextContent(UNREACHABLE_COPY.error);
      expect(onSought).toHaveBeenCalledWith("r0");
    });
    expect(loadOlder).toHaveBeenCalledTimes(1);
  });

  it("pages back no further than the bound, then says the reply is further back", async () => {
    const onSought = vi.fn();
    // Every page says there are more, and none holds the reply.
    const loadOlder = vi.fn(async () => ({ error: null }));
    thread.current = { ...thread.current, hasOlder: true, loadOlder };
    pane({ seek: "r0", onSought });
    // The line is drawn and the link let go in separate commits, so wait
    // for both. Every page up to the bound is a commit of its own before
    // them, which a busy machine can't do in the default second (#8745).
    await waitFor(
      () => {
        expect(jumpLine()).toHaveTextContent(UNREACHABLE_COPY.far);
        expect(onSought).toHaveBeenCalledWith("r0");
      },
      { timeout: 4000 },
    );
    expect(loadOlder).toHaveBeenCalledTimes(JUMP_MAX_OLDER_PAGES);
  });

  it("says the replies didn't load when there are none to look in", async () => {
    thread.current = {
      ...thread.current,
      messages: [],
      repliesError: new Error("nope"),
      hasOlder: true,
    };
    pane({ seek: "r1", onSought: vi.fn() });
    expect(await screen.findByText(UNREACHABLE_COPY.unloaded)).toBeTruthy();
  });

  it("lets the link go when the thread itself can't be read", async () => {
    const onSought = vi.fn();
    thread.current = {
      ...thread.current,
      root: null,
      metaError: new Error("nope"),
    };
    pane({ seek: "r1", onSought });
    await waitFor(() => expect(onSought).toHaveBeenCalledWith("r1"));
  });
});

/**
 * The box puts its tools under the words at the first letter in a pane this
 * narrow (#8151), which takes that height from the list above it.
 */
it("keeps the newest reply in sight as the box grows, for a member at the end", () => {
  const told = new Map<Element, () => void>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly tell: () => void) {}
      observe(node: Element) {
        told.set(node, this.tell);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  try {
    pane();
    const list = screen.getByRole("list", { name: SIDE_PANE_WORDS.thread });
    Object.defineProperty(list, "scrollHeight", { value: 900 });
    Object.defineProperty(list, "clientHeight", { value: 400 });
    list.scrollTop = 500;
    fireEvent.scroll(list);
    told.get(list)!();
    expect(list.scrollTop).toBe(900);
    // Reading further up, they are left where they are.
    list.scrollTop = 100;
    fireEvent.scroll(list);
    told.get(list)!();
    expect(list.scrollTop).toBe(100);
  } finally {
    vi.unstubAllGlobals();
  }
});
