import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";
import {
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import type { MenuEntry } from "../ui/menu";
import { Conversation } from "./conversation";
import type { RowKit } from "./message-row";

/**
 * The conversation's own wiring (#6450): which symbols its header draws and
 * in what order, which pane each opens, where a search result or a pin
 * goes, and what a narrow window does with them. What each pane draws is
 * its own spec's; here they are stand-ins that say they are open and hand
 * back what the conversation gave them.
 */
const page = vi.hoisted(() => ({
  params: new URLSearchParams(),
  push: vi.fn(),
  form: "wide" as "wide" | "narrow",
  permissions: [] as string[],
  messages: [] as unknown[],
  kit: null as unknown,
  timeline: null as null | { landing: unknown; jumping: boolean },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: page.push, replace: vi.fn() }),
  useSearchParams: () => page.params,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ refetchQueries: vi.fn() }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useBookmarkedMessageIds: () => new Set<string>(),
  useBookmarkMessage: () => ({ mutate: vi.fn() }),
  useUnbookmarkMessage: () => ({ mutate: vi.fn() }),
  useSetMessageReminder: () => ({ mutate: vi.fn() }),
  useChannelMembers: () => ({ data: [{ user_id: "u1" }, { user_id: "u2" }] }),
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Maya Kim", u3: "Sam Whitlock" },
    isPending: false,
    isError: false,
    nameFor: (id: string) => `Person ${id}`,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useMyPermissions: () => ({ data: { permissions: page.permissions } }),
  useViewerUserId: () => "u1",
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
    messages: page.messages,
    isLoading: false,
    loadError: null,
    hasOlder: false,
    isLoadingOlder: false,
    olderError: false,
    loadOlder: vi.fn(async () => "start"),
    loadNewer: vi.fn(async () => 0),
    connection: "connected",
    draft: "",
    setDraft: vi.fn(),
    typingUsers: [],
    emitTyping: vi.fn(),
    send: vi.fn(async () => undefined),
    edit: vi.fn(async () => undefined),
    delete: vi.fn(async () => undefined),
    react: vi.fn(async () => undefined),
    unreact: vi.fn(async () => undefined),
    retry: vi.fn(),
    discard: vi.fn(),
    setPinned: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/lib/chat/use-thread-block-list", () => ({
  useThreadBlockList: (messages: ChatMessage[]) => ({
    thread: {
      rows: messages.map((message) => ({ message, visibility: "visible" })),
      heldCount: 0,
    },
  }),
}));
vi.mock("@/lib/address/address", () => ({
  pushAddress: vi.fn(),
  closeAddress: vi.fn(),
  consumeAddressParam: vi.fn(),
}));
vi.mock("../shell/use-window-form", () => ({
  useWindowForm: () => page.form,
}));
vi.mock("./read-cursor", () => ({
  useReadCursor: () => ({ markRead: vi.fn(), markUnread: vi.fn() }),
  useOpenMark: () => null,
  useReceipt: () => null,
}));
vi.mock("./report-dialog", () => ({ ReportDialog: () => null }));
vi.mock("./composer", () => ({
  Composer: () => null,
  ComposerClosed: () => null,
}));
vi.mock("./timeline", () => ({
  Timeline: (props: { kit: unknown; landing: unknown; jumping: boolean }) => {
    page.kit = props.kit;
    page.timeline = { landing: props.landing, jumping: props.jumping };
    return <div data-testid="timeline" />;
  },
}));
vi.mock("./members-pane", () => ({
  MembersPane: () => <div data-testid="pane">members</div>,
}));
vi.mock("./thread-pane", () => ({ ThreadPane: () => null }));
vi.mock("./details-pane", () => ({
  DetailsPane: ({ onSeeMembers }: { onSeeMembers: () => void }) => (
    <div data-testid="pane">
      details<button onClick={onSeeMembers}>see all</button>
    </div>
  ),
}));
vi.mock("./pinned-pane", () => ({
  PinnedPane: ({ onGo }: { onGo: (id: string) => void }) => (
    <div data-testid="pane">
      pinned<button onClick={() => onGo("m1")}>go</button>
    </div>
  ),
}));
vi.mock("./search-pane", () => ({
  SearchPane: ({
    onOpen,
  }: {
    onOpen: (hit: { channelId: string; messageId: string }) => void;
  }) => (
    <div data-testid="pane">
      search
      <button onClick={() => onOpen({ channelId: "c1", messageId: "m1" })}>
        hit here
      </button>
      <button onClick={() => onOpen({ channelId: "c2", messageId: "m9" })}>
        hit elsewhere
      </button>
    </div>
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

function message(id: string): ChatMessage {
  return normalizeRow({
    id,
    channel_id: "c1",
    sender_id: "u2",
    content: `words of ${id}`,
    created_at: "2026-11-28T19:02:00Z",
  } as Parameters<typeof normalizeRow>[0]);
}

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
    .filter((name) => names.includes(name) || name.startsWith("Details of"));
}

const pane = () => screen.queryByTestId("pane")?.textContent ?? null;
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  page.params = new URLSearchParams();
  page.push = vi.fn();
  page.form = "wide";
  page.permissions = [];
  page.messages = [message("m1"), message("m2")];
  page.kit = null;
  page.timeline = null;
  document.cookie = "frapp_chat_members_hidden=0; Path=/";
});
afterEach(cleanup);

describe("the conversation's header (R6Chat, R6DMs)", () => {
  it("draws a channel's symbols in the board's order: Search, Pinned, Members, the three dots", () => {
    render(<Conversation channel={CHANNEL} />);
    expect(symbols()).toEqual([
      SIDE_PANE_WORDS.search,
      SIDE_PANE_WORDS.pinned,
      SIDE_PANE_WORDS.members,
      SIDE_PANE_WORDS.detailsOf("# general"),
    ]);
  });

  it("gives a one-to-one conversation Search alone, and a group Search and Members", () => {
    render(<Conversation channel={DIRECT} />);
    expect(symbols()).toEqual([SIDE_PANE_WORDS.search]);
    cleanup();
    render(<Conversation channel={GROUP} />);
    expect(symbols()).toEqual([
      SIDE_PANE_WORDS.search,
      SIDE_PANE_WORDS.members,
    ]);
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
    expect(pane()).toBe("members");
  });

  it("opens the details from the three dots, and Members from their See all", async () => {
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.detailsOf("# general"));
    expect(pane()).toContain("details");
    await press("see all");
    expect(pane()).toBe("members");
  });
});

describe("going to a message", () => {
  it("goes to a search result here in this conversation, and lights it", async () => {
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    await press("hit here");
    expect(page.timeline).toMatchObject({
      landing: { id: "m1" },
      jumping: true,
    });
    expect(page.push).not.toHaveBeenCalled();
    // Wide, the search stays beside it.
    expect(pane()).toContain("search");
  });

  it("opens a result from another conversation at its own address, with the message", async () => {
    render(<Conversation channel={CHANNEL} />);
    await press(SIDE_PANE_WORDS.search);
    await press("hit elsewhere");
    expect(page.push).toHaveBeenCalledWith("/chat?channel=c2&message=m9");
    expect(page.timeline?.landing).toBeNull();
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

describe("pins are a channel's", () => {
  /** Every row of a message's menu, More's among them. */
  const labels = (entries: readonly MenuEntry[]): string[] =>
    entries.flatMap((entry) =>
      entry === "separator"
        ? []
        : [entry.label, ...labels(entry.submenu ?? [])],
    );
  const menu = () => labels((page.kit as RowKit).menuOf(message("m1")));

  it("offers Pin to someone who manages channels, in a channel only", () => {
    page.permissions = ["channels:manage"];
    render(<Conversation channel={CHANNEL} />);
    expect(menu()).toContain(MESSAGE_MENU_WORDS.pin);
    expect(menu()).toContain(MESSAGE_MENU_WORDS.remindMe);
    cleanup();
    render(<Conversation channel={GROUP} />);
    expect(menu()).not.toContain(MESSAGE_MENU_WORDS.pin);
    // Anyone may still be reminded of a message there.
    expect(menu()).toContain(MESSAGE_MENU_WORDS.remindMe);
  });
});
