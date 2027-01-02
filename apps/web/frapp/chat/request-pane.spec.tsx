import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import {
  blockActionLabel,
  BLOCK_CONFIRM_LABEL,
} from "@repo/chat-core/block-copy";
import {
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
} from "@repo/chat-core/report-copy";
import { DIRECTORY_WORDS, FrappClientProvider } from "@repo/hooks";
import {
  directFixture,
  receivedRequestFixture,
  sentRequestFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import type { SharedConversations } from "@repo/hooks/shared-conversations-cache";
import {
  BETWEEN_WORDS as WORDS,
  CHANNEL_VIEW_WORDS,
  CONVERSATION_MENU_WORDS,
  ERROR_CARD_WORDS,
  MESSAGES_PAGE_WORDS,
  OFFLINE_WORD,
} from "@repo/validation";
import { inShell } from "@/tests/in-shell";
import { RequestPane } from "./request-pane";

/** One request open, over an API that answers at the wire. */
const page = vi.hoisted(() => ({
  go: vi.fn(),
  toast: vi.fn(),
  clearFailure: vi.fn(),
  onAnswered: vi.fn(),
  onBack: vi.fn(),
  list: {} as object,
  listStatus: 200,
  /** What a write answers, or `null` for one still out. */
  write: {} as Record<string, () => Response | null>,
  asked: [] as string[],
}));
vi.mock("../shell/open-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../shell/open-channel")>()),
  useGoToConversation: () => page.go,
}));
vi.mock("@repo/ui/web/page-move", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/page-move")>()),
  useOpen: () => page.go,
}));
vi.mock("@/lib/chat/viewer-id", () => ({ useChatViewerId: () => "me" }));
vi.mock("@/lib/realtime/supabase-realtime", () => ({
  getRealtimeClient: () => null,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(page.toast),
  clearFailure: page.clearFailure,
}));

const THEIRS = receivedRequestFixture("q-1", {
  content: "Sign up at https://example.com and *bring* a friend",
});
const MINE = sentRequestFixture("q-2");
const TO_LIST = { to: MESSAGES_PAGE_WORDS.title, onBack: page.onBack };
const holding = (
  received: SharedConversations["requests"]["received"],
  sent: SharedConversations["requests"]["sent"] = [],
  over: Partial<SharedConversations> = {},
) => {
  page.list = sharedListFixture([], { requests: { received, sent }, ...over });
};
const refused = (statusCode: number) => () =>
  Response.json({ statusCode }, { status: statusCode });

function draw(id = "q-1", back?: typeof TO_LIST) {
  const client = createFrappClient({
    baseUrl: "https://api.test",
    getAuthToken: () => "token",
    getChapterId: () => "chapter",
  });
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return inShell({
    at: `/messages?request=${id}`,
    wrapper: ({ children }) => (
      <QueryClientProvider client={queries}>
        <FrappClientProvider client={client} chapterId="chapter">
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
    draw: () => (
      <RequestPane id={id} back={back} onAnswered={page.onAnswered} />
    ),
  });
}
const pane = () => screen.findByRole("region", { name: "Kai Reyes" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const accept = () => button(WORDS.aboutRequest(WORDS.accept, "Kai Reyes"));
const decline = () => button(WORDS.aboutRequest(WORDS.decline, "Kai Reyes"));
const dialog = (name: string) => screen.findByRole("dialog", { name });
const askDecline = async () => {
  await userEvent.click(decline());
  return dialog(WORDS.declineRequest("Kai Reyes"));
};
const posts = () => page.asked.filter((each) => each.startsWith("POST"));

beforeEach(() => {
  for (const mock of [
    page.go,
    page.toast,
    page.clearFailure,
    page.onAnswered,
    page.onBack,
  ]) {
    mock.mockReset();
  }
  page.listStatus = 200;
  page.write = {};
  page.asked = [];
  holding([THEIRS]);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      const { pathname } = new URL(request.url);
      page.asked.push(`${request.method} ${pathname}`);
      if (pathname === "/v1/shared-conversations") {
        return Response.json(page.list, { status: page.listStatus });
      }
      const written = page.write[pathname.split("/").at(-1)!];
      if (request.method !== "GET" && written) {
        return written() ?? new Promise<Response>(() => undefined);
      }
      if (request.method !== "GET") return new Response(null, { status: 204 });
      return pathname.includes("/other-chapters/")
        ? Response.json({
            ...THEIRS.person,
            chapter: THEIRS.chapter,
            class_year: null,
            bio: null,
            channel_id: null,
            blocked: false,
            reach: "request",
          })
        : Response.json(
            pathname.endsWith("/people") ? { people: [], chapters: [] } : [],
          );
    }),
  );
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

describe("a request someone sent the member", () => {
  it("says who it is from and what they wrote, with no more to press than a name", async () => {
    draw();
    const opened = await pane();
    expect(opened).toHaveTextContent(
      WORDS.personLine("Treasurer", "Delta Nu Rho"),
    );
    const words = within(opened).getByRole("list", {
      name: CHANNEL_VIEW_WORDS.conversation("Kai Reyes"),
    });
    expect(words).toHaveTextContent(
      "Sign up at https://example.com and bring a friend",
    );
    // A link's words, and nothing opens.
    expect(within(opened).queryByRole("link")).toBeNull();
    await userEvent.hover(within(words).getByRole("listitem"));
    expect(within(words).queryByRole("toolbar")).toBeNull();
    for (const press of within(words).queryAllByRole("button")) {
      expect(press).toHaveAccessibleName(/Kai Reyes/);
    }
    // No message box until it is accepted.
    expect(within(opened).queryByRole("textbox")).toBeNull();
    // It is new to nobody but them, and once.
    expect(posts()).toEqual([
      "POST /v1/shared-conversations/requests/q-1/open",
    ]);
  });

  it("opens their card from their name", async () => {
    draw();
    await pane();
    await userEvent.click(
      within(screen.getByRole("heading", { name: "Kai Reyes" })).getByRole(
        "button",
      ),
    );
    await screen.findByText("Delta Nu Rho");
    expect(page.asked).toContain("GET /v1/other-chapters/delta/people/kai");
  });

  it("is about the request when their card reports them, which answers it", async () => {
    draw();
    await pane();
    await userEvent.click(
      within(screen.getByRole("heading", { name: "Kai Reyes" })).getByRole(
        "button",
      ),
    );
    await userEvent.click(
      await screen.findByRole("button", {
        name: DIRECTORY_WORDS.memberActions("Kai Reyes"),
      }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: blockActionLabel("Kai Reyes") }),
    );
    await userEvent.click(button(BLOCK_CONFIRM_LABEL));
    await waitFor(() =>
      expect(page.onAnswered).toHaveBeenCalledExactlyOnceWith("messages"),
    );
  });

  it("keeps its place while Accept is on its way, then opens the conversation over its own address", async () => {
    let answer: (response: Response) => void = () => {};
    const waiting = new Promise<Response>((done) => (answer = done));
    page.write.accept = () => waiting as unknown as Response;
    draw();
    const opened = await pane();
    const words = () =>
      within(opened).getByRole("list", {
        name: CHANNEL_VIEW_WORDS.conversation("Kai Reyes"),
      });
    const before = words().innerHTML;
    await userEvent.click(accept());
    expect(accept()).toHaveAttribute("aria-busy", "true");
    expect(words().innerHTML).toBe(before);
    // One answer at a time.
    await userEvent.click(accept());
    await userEvent.click(decline());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(posts().filter((each) => each.endsWith("/accept"))).toHaveLength(1);

    const row = directFixture("d-kai", { request_id: "q-1" });
    holding([], [], { direct: [row] });
    await act(async () => answer(Response.json(row)));
    await waitFor(() =>
      expect(page.go).toHaveBeenCalledExactlyOnceWith(
        "/messages?channel=d-kai",
        "replace",
      ),
    );
    expect(words().innerHTML).toBe(before);
    expect(page.onAnswered).not.toHaveBeenCalled();
  });

  it("says why an Accept didn't go, and stays", async () => {
    page.write.accept = refused(500);
    draw();
    await pane();
    await userEvent.click(accept());
    await waitFor(() =>
      expect(page.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error" }),
      ),
    );
    expect(accept()).not.toHaveAttribute("aria-busy", "true");
    expect(page.go).not.toHaveBeenCalled();
  });

  it("asks before it declines, from Cancel, and then goes back", async () => {
    draw();
    await pane();
    const asked = await askDecline();
    expect(asked).toHaveTextContent(WORDS.declineLine("Kai Reyes"));
    await waitFor(() => expect(button("Cancel")).toHaveFocus());
    // Enter there declines nothing.
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posts()).toHaveLength(1);
    expect(decline()).toHaveFocus();

    const again = await askDecline();
    await userEvent.click(
      within(again).getByRole("button", { name: WORDS.decline }),
    );
    await waitFor(() =>
      expect(page.onAnswered).toHaveBeenCalledExactlyOnceWith("messages"),
    );
    // Never shown gone on the way out.
    expect(screen.queryByText(WORDS.requestGone)).toBeNull();
    expect(page.toast).not.toHaveBeenCalled();
  });

  it("goes back to the others that wait", async () => {
    holding([THEIRS, receivedRequestFixture("q-3")]);
    draw();
    await pane();
    const asked = await askDecline();
    await userEvent.click(
      within(asked).getByRole("button", { name: WORDS.decline }),
    );
    await waitFor(() =>
      expect(page.onAnswered).toHaveBeenCalledExactlyOnceWith("requests"),
    );
  });

  it("stays on the question while the decline is out, and after one that didn't go", async () => {
    page.write.decline = refused(500);
    draw();
    await pane();
    const asked = await askDecline();
    await userEvent.click(
      within(asked).getByRole("button", { name: WORDS.decline }),
    );
    await waitFor(() => expect(page.toast).toHaveBeenCalled());
    expect(await dialog(WORDS.declineRequest("Kai Reyes"))).toBe(asked);

    page.write.decline = () => null;
    page.clearFailure.mockClear();
    await userEvent.click(
      within(asked).getByRole("button", { name: WORDS.decline }),
    );
    // What it said is taken down as it is pressed again.
    expect(page.clearFailure).toHaveBeenCalledExactlyOnceWith(
      page.toast.mock.calls[0]![0].track,
    );
    // Nothing further is asked while it is on its way.
    expect(
      within(asked).queryByRole("button", { name: WORDS.report }),
    ).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBe(asked);
    expect(page.onAnswered).not.toHaveBeenCalled();
  });

  it("goes on from the question to a report, which answers it", async () => {
    page.write.requests = () => Response.json({ already_reported: false });
    draw();
    await pane();
    await userEvent.click(
      within(await askDecline()).getByRole("button", { name: WORDS.report }),
    );
    const form = await dialog(WORDS.reportRequest);
    expect(form).toHaveTextContent(WORDS.reportRequestLine);
    await userEvent.click(within(form).getByRole("button", { name: /Pick a/ }));
    await userEvent.click(
      screen.getByRole("option", { name: REPORT_REASON_OPTIONS[0]!.label }),
    );
    await userEvent.click(
      within(form).getByRole("button", { name: REPORT_SEND_LABEL }),
    );
    await waitFor(() =>
      expect(page.onAnswered).toHaveBeenCalledExactlyOnceWith("messages"),
    );
    // It is the report alone that goes: the API answers the request with it.
    expect(posts().some((each) => each.endsWith("/decline"))).toBe(false);
  });

  it("goes on from the question to a block, which answers it", async () => {
    draw();
    await pane();
    await userEvent.click(
      within(await askDecline()).getByRole("button", {
        name: WORDS.blockSender("Kai Reyes"),
      }),
    );
    await userEvent.click(button(BLOCK_CONFIRM_LABEL));
    await waitFor(() =>
      expect(page.onAnswered).toHaveBeenCalledExactlyOnceWith("messages"),
    );
  });

  it("reports and blocks from its menu too", async () => {
    draw();
    await pane();
    await userEvent.click(button(CONVERSATION_MENU_WORDS.more));
    expect(
      screen.getAllByRole("menuitem").map((each) => each.textContent),
    ).toEqual([WORDS.report, blockActionLabel("Kai Reyes")]);
    await userEvent.click(screen.getByRole("menuitem", { name: WORDS.report }));
    expect(await dialog(WORDS.reportRequest)).toBeInTheDocument();
  });

  it("can't be answered offline", async () => {
    draw();
    await pane();
    act(() => onlineManager.setOnline(false));
    for (const answer of [accept(), decline()]) {
      expect(answer).toHaveAttribute("aria-disabled", "true");
      expect(answer).toHaveAccessibleDescription(OFFLINE_WORD);
      await userEvent.click(answer);
    }
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(posts()).toHaveLength(1);
  });

  it("can be declined but not accepted while messages between chapters are stopped", async () => {
    holding([THEIRS], [], { stopped: { until: null } as never });
    draw();
    await pane();
    expect(accept()).toHaveAttribute("aria-disabled", "true");
    expect(accept()).toHaveAccessibleDescription(WORDS.stoppedShort);
    expect(await askDecline()).toBeInTheDocument();
  });
});

describe("a request the member sent", () => {
  it("is their words and that it was sent, with nothing to press but a name", async () => {
    holding([], [MINE]);
    draw("q-2");
    const opened = await pane();
    expect(opened).toHaveTextContent("Can we split the bus?");
    expect(opened).toHaveTextContent(WORDS.requestSent("Kai Reyes"));
    expect(
      screen.queryByRole("button", { name: CONVERSATION_MENU_WORDS.more }),
    ).toBeNull();
    expect(within(opened).queryByRole("textbox")).toBeNull();
    for (const answer of [WORDS.accept, WORDS.decline]) {
      expect(
        screen.queryByRole("button", { name: new RegExp(`^${answer}`) }),
      ).toBeNull();
    }
    // Opening one's own tells nobody anything.
    expect(posts()).toEqual([]);
  });

  it("draws the same whatever else the list might carry about it", async () => {
    // Nothing the API could add to one may reach the screen: a sender can't
    // tell one declined, blocked or looked at from one still waiting.
    const drawn: string[] = [];
    for (const extra of [
      {},
      { declined_at: "2026-12-29T00:00:00.000Z" },
      { status: "blocked" },
      { looked_at: "2026-12-29T00:00:00.000Z" },
    ]) {
      holding([], [{ ...MINE, ...extra }]);
      draw("q-2");
      const { innerHTML } = await pane();
      drawn.push(innerHTML.replace(/_r_\w+_|«\w+»|radix-[\w:-]+/g, "id"));
      cleanup();
    }
    expect(new Set(drawn).size).toBe(1);
  });
});

describe("a request that can't be shown", () => {
  it("holds its place while it is read", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );
    draw();
    expect(
      screen.getByRole("region", { name: WORDS.requestLoading }),
    ).toBeInTheDocument();
    expect(screen.queryByText(WORDS.requestGone)).toBeNull();
  });

  it("can be left while it is read, in a narrow window, by its arrow and by Escape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );
    draw("q-1", TO_LIST);
    await userEvent.click(button(new RegExp(MESSAGES_PAGE_WORDS.title)));
    expect(page.onBack).toHaveBeenCalledOnce();
    await userEvent.keyboard("{Escape}");
    expect(page.onBack).toHaveBeenCalledTimes(2);
  });

  it("says one that isn't there anymore is gone, with the way back in a narrow window", async () => {
    holding([]);
    draw("q-1", TO_LIST);
    expect(await screen.findByText(WORDS.requestGone)).toBeInTheDocument();
    await userEvent.click(button(new RegExp(MESSAGES_PAGE_WORDS.title)));
    expect(page.onBack).toHaveBeenCalledOnce();
  });

  it("offers another try when it didn't load", async () => {
    page.listStatus = 500;
    draw();
    expect(await screen.findByText(WORDS.requestFailed)).toBeInTheDocument();
    page.listStatus = 200;
    await userEvent.click(button(ERROR_CARD_WORDS.retry));
    expect(await pane()).toBeInTheDocument();
  });

  it("goes straight to the conversation when it is one already", async () => {
    holding([], [], {
      direct: [directFixture("d-kai", { request_id: "q-1" })],
    });
    draw();
    await waitFor(() =>
      expect(page.go).toHaveBeenCalledExactlyOnceWith(
        "/messages?channel=d-kai",
        "replace",
      ),
    );
    expect(screen.queryByText(WORDS.requestGone)).toBeNull();
  });
});
