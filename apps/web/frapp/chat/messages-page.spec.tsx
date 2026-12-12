import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import {
  FrappClientProvider,
  HIDDEN_CONVERSATIONS_LABEL,
  MESSAGES_EMPTY_COPY,
  NEW_MESSAGE_TITLE,
} from "@repo/hooks";
import { MESSAGES_PAGE_WORDS, NEW_MESSAGE_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { MessagesPage } from "./chat-pages";
import { keepNewMessageDraft } from "@repo/chat-core/first-message";

/**
 * Messages' own page (R6DMs, R15Messages; #6450): the pencil and the new
 * message it opens in the conversation's place, the empty list's way to
 * start one, and the conversations a member hid. The conversation and the
 * new message are stand-ins here; each has its own spec.
 */
const page = vi.hoisted(() => ({
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
  pushAddress: vi.fn(),
  closeAddress: vi.fn(),
  form: "wide" as "wide" | "narrow",
  channels: [] as unknown[],
  last: null as string | null,
  latest: [] as unknown[],
  reopen: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: page.push, replace: page.replace }),
  useSearchParams: () => page.params,
}));
// `useReopenConversation` reads it inside `@repo/hooks`, so it is mocked
// where it imports it from.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useGetOrCreateDm: () => ({ mutateAsync: page.reopen, isPending: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChannels: () => ({
    data: page.channels,
    isSuccess: true,
    isPending: false,
    isError: false,
    refetch: vi.fn(async () => undefined),
  }),
  useChannelLatestMessages: () => ({ data: page.latest }),
  useChannelUnreadCounts: () => ({ data: [], isError: false }),
  useSidebarPreferences: () => ({ pinnedIds: new Set<string>() }),
  useActiveChapterId: () => "chapter",
  useMemberDisplayNames: () => ({
    byId: { me: "Elias Brandt", sam: "Sam Whitlock", ravi: "Ravi Shah" },
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@/lib/chat/viewer-id", () => ({ useChatViewerId: () => "me" }));
vi.mock("@/lib/realtime/supabase-realtime", () => ({
  getRealtimeClient: () => null,
}));
vi.mock("@/lib/chat/last-channel", () => ({
  readLastChannel: () => page.last,
  writeLastChannel: vi.fn(),
}));
vi.mock("@/lib/address/address", () => ({
  pushAddress: (changes: unknown) => page.pushAddress(changes),
  closeAddress: (names: unknown) => page.closeAddress(names),
  // Every move here is read off the router (`goWithinPage` has its own spec).
  goWithinPage: () => false,
}));
vi.mock("../shell/open-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../shell/open-channel")>()),
  useOpenChannel: () => ({ show: vi.fn() }),
}));
vi.mock("../shell/use-window-form", () => ({
  useWindowForm: () => page.form,
}));
vi.mock("./conversation", () => ({
  Conversation: ({ channel }: { channel: ChatChannel }) => (
    <div data-testid="middle">conversation {channel.id}</div>
  ),
}));
vi.mock("./new-message-pane", () => ({
  NewMessagePane: ({
    onOpen,
    back,
  }: {
    onOpen: (id: string) => void;
    back?: { onBack: () => void };
  }) => (
    <div data-testid="middle">
      new message
      <button onClick={() => onOpen("dm-sam")}>found</button>
      {back ? <button onClick={back.onBack}>back</button> : null}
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

const middle = () => screen.queryByTestId("middle")?.textContent ?? null;
const pencil = () => screen.getByRole("button", { name: NEW_MESSAGE_TITLE });

beforeEach(() => {
  page.params = new URLSearchParams();
  page.push = vi.fn();
  page.replace = vi.fn();
  page.pushAddress = vi.fn();
  page.closeAddress = vi.fn();
  page.form = "wide";
  page.channels = [DM_SAM];
  page.last = null;
  page.latest = [];
  page.reopen = vi.fn(async () => ({ id: "dm-ravi" }));
  keepNewMessageDraft("me", "chapter", { to: [], text: "" });
});
afterEach(cleanup);

describe("the pencil in Messages' header (R6DMs)", () => {
  it("starts a new message as a step in the address", async () => {
    render(<MessagesPage />);
    expect(pencil()).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(pencil());
    expect(page.pushAddress).toHaveBeenCalledWith({ new: "1" });
  });

  it("puts the new message in the conversation's place, and closes it by going back", async () => {
    page.params = new URLSearchParams("channel=dm-sam&new=1");
    render(<MessagesPage />);
    expect(middle()).toContain("new message");
    // The row under it isn't marked as the one open.
    expect(screen.queryByRole("button", { current: "page" })).toBeNull();
    expect(pencil()).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(pencil());
    expect(page.closeAddress).toHaveBeenCalledWith(["new"]);
  });

  it("opens on the new message a link names, without landing on the last conversation", () => {
    page.last = "dm-sam";
    page.params = new URLSearchParams("new=1");
    render(<MessagesPage />);
    expect(middle()).toContain("new message");
    expect(page.replace).not.toHaveBeenCalled();
  });

  it("writes the conversation a new message found over its own address", async () => {
    page.params = new URLSearchParams("new=1");
    render(<MessagesPage />);
    await userEvent.click(screen.getByRole("button", { name: "found" }));
    expect(page.replace).toHaveBeenCalledWith("/messages?channel=dm-sam");
  });

  it("says a message left unsent is kept", () => {
    keepNewMessageDraft("me", "chapter", { to: ["sam"], text: "" });
    render(<MessagesPage />);
    expect(
      screen.getByRole("button", { name: NEW_MESSAGE_WORDS.draftKept }),
    ).toBeInTheDocument();
  });

  it("in a narrow window gives the new message the middle, with a way back to the list", async () => {
    page.form = "narrow";
    page.params = new URLSearchParams("new=1");
    render(<MessagesPage />);
    expect(middle()).toContain("new message");
    expect(
      screen.queryByRole("heading", { name: MESSAGES_PAGE_WORDS.title }),
    ).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "back" }));
    expect(page.closeAddress).toHaveBeenCalledWith(["new"]);
  });
});

describe("Messages with nothing in it (R15Empty)", () => {
  it("says so in one line, with the way to start a conversation", async () => {
    page.channels = [];
    render(<MessagesPage />);
    expect(screen.getByText(MESSAGES_PAGE_WORDS.none)).toBeInTheDocument();
    // The line's own link, beside the pencil in the header (R15Empty).
    await userEvent.click(screen.getByText(MESSAGES_EMPTY_COPY.action));
    expect(page.pushAddress).toHaveBeenCalledWith({ new: "1" });
  });
});

describe("conversations the member hid", () => {
  it("wait folded at the end of the list, and opening one brings it back", async () => {
    page.channels = [DM_SAM, DM_RAVI];
    render(<MessagesPage />);
    expect(screen.queryByText("Ravi Shah")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: HIDDEN_CONVERSATIONS_LABEL }),
    );
    await userEvent.click(screen.getByRole("button", { name: /Ravi Shah/ }));
    expect(page.reopen).toHaveBeenCalledWith({ member_id: "ravi" });
    await vi.waitFor(() =>
      expect(page.push).toHaveBeenCalledWith("/messages?channel=dm-ravi"),
    );
  });

  it("keep their usual place, marked, while one is the conversation open", () => {
    // A link or a notification opens a hidden conversation by its id.
    page.channels = [DM_SAM, DM_RAVI];
    page.params = new URLSearchParams("channel=dm-ravi");
    render(<MessagesPage />);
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
    render(<MessagesPage />);
    expect(
      screen.getByRole("button", { name: HIDDEN_CONVERSATIONS_LABEL }),
    ).toBeInTheDocument();
  });

  it("draw no heading when there are none", () => {
    render(<MessagesPage />);
    expect(
      screen.queryByRole("button", { name: HIDDEN_CONVERSATIONS_LABEL }),
    ).toBeNull();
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
    render(<MessagesPage />);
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
    return render(
      <QueryClientProvider client={queryClient}>
        <FrappClientProvider client={client} chapterId="chapter">
          <MessagesPage />
        </FrappClientProvider>
      </QueryClientProvider>,
    );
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
