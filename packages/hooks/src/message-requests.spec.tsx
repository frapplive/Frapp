import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BETWEEN_WORDS as WORDS,
  MESSAGES_PAGE_WORDS,
  OFFLINE_WORD,
  SHARED_CONVERSATIONS_KEY,
} from "@repo/validation";
import { chatMessagesKey } from "@repo/chat-core/types";
import {
  messagesRows,
  requestMessage,
  useAcceptRequest,
  useDeclineRequest,
  useMarkRequestOpened,
  useOpenRequest,
  useRequestPlace,
  useRequestRows,
  useRequests,
  useRequestsPage,
  useRequestsRow,
  useSendRequest,
} from "./message-requests";
import {
  directFixture,
  receivedRequestFixture,
  sentRequestFixture,
  sharedListFixture,
} from "./shared-conversation-fixtures";
import {
  useAllChannels,
  useAllLatest,
  useAllLevels,
  useAllUnread,
} from "./shared-conversations";
import type { SharedConversations } from "./shared-conversations-cache";
import { useChatTabCounts } from "./tab-counts";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/** Requests between chapters (between-chapters.md), over an API that answers. */

const THEIRS = receivedRequestFixture("q-1");
const LEE = {
  ...sentRequestFixture("q-2").person,
  user_id: "lee",
  name: "Lee Park",
};
const MINE = sentRequestFixture("q-2", {
  person: LEE,
  content: "Can we\nborrow your grill?",
});

type Answer = { data?: unknown; status?: number };
const answered = ({ status = 200, data }: Answer) => ({
  ...(status >= 400 ? { error: { statusCode: status } } : { data }),
  response: new Response(null, { status }),
});

/** The API: the list as the server holds it, and what each post answers. */
const server = {
  list: sharedListFixture([]) as Partial<SharedConversations>,
  listStatus: 200,
  post: {} as Record<string, Answer | (() => Answer | Promise<Answer>)>,
  /** What a channel's newest messages wait for, `null` for nothing. */
  messages: null as Promise<void> | null,
  reads: [] as string[],
};
/** Holds the newest messages until the test lets them go. */
const holdMessages = () => {
  let go = () => {};
  server.messages = new Promise((resolve) => (go = resolve));
  return () => go();
};
const messagesAsked = () =>
  client.GET.mock.calls.filter(
    ([from]) => from === "/v1/channels/{id}/messages",
  );
const requests = (
  received: SharedConversations["requests"]["received"] = [],
  sent: SharedConversations["requests"]["sent"] = [],
  over: Partial<SharedConversations> = {},
) => sharedListFixture([], { requests: { received, sent }, ...over });
const path = (does: string) => `/v1/shared-conversations/requests/{id}/${does}`;

const POST = vi.fn(async (to: string) => {
  const answer = server.post[to] ?? { status: 204 };
  return answered(typeof answer === "function" ? await answer() : answer);
});
const client = {
  POST,
  GET: vi.fn(async (...[from]: [string, unknown?]) => {
    server.reads.push(from);
    if (from === "/v1/shared-conversations") {
      return answered({ data: server.list, status: server.listStatus });
    }
    if (from.endsWith("/messages")) await server.messages;
    return answered({
      data: from.endsWith("/people") ? { people: [], chapters: [] } : [],
    });
  }),
};
const listReads = () =>
  server.reads.filter((read) => read === "/v1/shared-conversations").length;
const posts = () => POST.mock.calls.map(([to]) => to);

function render<Result, Props>(
  read: (props: Props) => Result,
  initialProps?: Props,
) {
  const queryClient = createTestQueryClient();
  const wrapper = createHookWrapper({
    client,
    queryClient,
    chapterId: "chapter-1",
    userId: "me",
  });
  const list = () =>
    queryClient.getQueryData<SharedConversations>(SHARED_CONVERSATIONS_KEY);
  return {
    queryClient,
    list,
    wrapper,
    ...renderHook(read, { wrapper, initialProps }),
  };
}

beforeEach(() => {
  server.list = requests([THEIRS], [MINE]);
  server.listStatus = 200;
  server.post = {};
  server.messages = null;
  server.reads = [];
  POST.mockClear();
  client.GET.mockClear();
});
afterEach(() => onlineManager.setOnline(true));

describe("the requests in the list", () => {
  it("are none from an API that has none yet", async () => {
    const older = requests();
    delete (older as Partial<SharedConversations>).requests;
    server.list = older;
    const { result, list } = render(
      () => [useRequests(), useAllChannels()] as const,
    );
    expect(result.current[0]).toEqual({ received: [], sent: [] });
    await waitFor(() => expect(list()).toBeDefined());
    expect(result.current[0]).toEqual({ received: [], sent: [] });
  });

  it("are no conversation: nothing that lists, counts or reads one has them", async () => {
    const { result } = render(() => ({
      all: [useAllChannels(), useAllUnread(), useAllLatest(), useAllLevels()],
      counts: useChatTabCounts(),
      requests: useRequests(),
    }));
    await waitFor(() => expect(result.current.requests.sent).toHaveLength(1));
    await waitFor(() =>
      expect(result.current.all.every((read) => !read.isFetching)).toBe(true),
    );
    for (const { data } of result.current.all) expect(data).toEqual([]);
    expect(JSON.stringify(result.current.counts)).not.toContain("q-");
    expect(Object.values(result.current.counts).filter(Number)).toEqual([]);
  });

  it("stand over Messages while any was received, by their newest two", async () => {
    server.list = requests(
      [
        THEIRS,
        receivedRequestFixture("q-3", { person: { ...LEE } }),
        receivedRequestFixture("q-4"),
      ],
      [],
    );
    const { result, rerender } = render(
      ({ search }: { search: string }) => {
        useAllChannels();
        return useRequestsRow(search);
      },
      { search: "" },
    );
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toMatchObject({
      title: "Requests",
      count: "3",
      spoken: "Requests, 3",
    });
    expect(result.current!.faces.map(({ id }) => id)).toEqual(["q-1", "q-3"]);
    rerender({ search: "park" });
    expect(result.current).not.toBeNull();
    rerender({ search: "devin" });
    expect(result.current).toBeNull();
  });

  it("are drawn as a conversation's row, new until they are looked at", async () => {
    const { result } = render(useRequestRows);
    expect(result.current(THEIRS)).toMatchObject({
      title: "Kai Reyes",
      line: "Can we split the bus?",
      unread: WORDS.requestNew,
      face: { chapter: { name: "Delta Nu Rho" } },
    });
    expect(result.current({ ...THEIRS, opened: true }).unread).toBeNull();
    expect(result.current(MINE)).toMatchObject({
      line: "Can we borrow your grill?",
      unread: null,
    });
  });

  it("are read as the message they will be", () => {
    expect(requestMessage(THEIRS, "me")).toMatchObject({
      id: "q-1",
      sender_id: "kai",
      author_name: "Kai Reyes",
      from_chapter_id: "delta",
      content: THEIRS.content,
      created_at: THEIRS.sent_at,
    });
    expect(requestMessage(MINE, "me")).toMatchObject({
      sender_id: "me",
      content: MINE.content,
    });
  });
});

describe("the list of them", () => {
  it("has a row for each, narrowed by a name, and a line for none", async () => {
    server.list = requests(
      [THEIRS, receivedRequestFixture("q-3", { person: LEE })],
      [MINE],
    );
    const { result, rerender } = render(
      ({ search }: { search: string }) => useRequestsPage(search),
      { search: "" },
    );
    const ids = () => result.current.rows.map(({ id }) => id);
    expect(result.current).toMatchObject({ loading: true, empty: null });
    await waitFor(() => expect(ids()).toEqual(["q-1", "q-3"]));
    expect(result.current).toMatchObject({ loading: false, empty: null });
    rerender({ search: "lee" });
    expect(ids()).toEqual(["q-3"]);
    rerender({ search: "devin" });
    expect(result.current.empty).toBe(MESSAGES_PAGE_WORDS.noMatch);

    server.list = requests([], [MINE]);
    const none = render(() => useRequestsPage()).result;
    await waitFor(() => expect(none.current.empty).toBe(WORDS.noRequests));
  });

  it("offers another try when it didn't load", async () => {
    server.listStatus = 500;
    const { result } = render(() => useRequestsPage());
    await waitFor(() => expect(result.current.failed).not.toBeNull());
    expect(result.current).toMatchObject({ loading: false, empty: null });
    server.listStatus = 200;
    act(() => result.current.failed?.retry());
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
  });
});

describe("Messages' rows", () => {
  const rows = (sent: (typeof MINE)[]) =>
    messagesRows(
      [
        { id: "pinned", at: "2026-12-01T00:00:00+00:00" },
        { id: "noon", at: "2026-12-28T12:00:00+00:00" },
        { id: "nine", at: "2026-12-28T09:00:00.000400+00:00" },
        { id: "empty", at: undefined },
      ],
      sent,
      { latestAt: ({ at }) => at, pinned: ({ id }) => id === "pinned" },
    ).map(({ id }) => id);
  const at = (id: string, sent_at: string) => ({ ...MINE, id, sent_at });

  it("put each request sent among the rest by its time, never over a pinned one", () => {
    expect(rows([])).toEqual(["pinned", "noon", "nine", "empty"]);
    expect(
      rows([
        at("early", "2026-12-27T00:00:00.000Z"),
        at("late", "2026-12-29T00:00:00.000Z"),
        at("ten", "2026-12-28T10:00:00.000Z"),
        // Told from "nine" only past the millisecond.
        at("past nine", "2026-12-28T09:00:00.000900+00:00"),
      ]),
    ).toEqual([
      "pinned",
      "late",
      "noon",
      "ten",
      "past nine",
      "nine",
      "early",
      "empty",
    ]);
  });
});

describe("where a request is", () => {
  it("is found on either side, or as the conversation it became", async () => {
    server.list = requests([THEIRS], [MINE], {
      direct: [directFixture("d-kai", { request_id: "q-0" })],
    });
    const { result, rerender } = render(
      ({ id }: { id: string }) => useRequestPlace(id),
      { id: "q-1" },
    );
    expect(result.current.kind).toBe("waiting");
    await waitFor(() =>
      expect(result.current).toEqual({ kind: "received", request: THEIRS }),
    );
    rerender({ id: "q-2" });
    expect(result.current).toEqual({ kind: "sent", request: MINE });
    rerender({ id: "q-0" });
    expect(result.current).toEqual({ kind: "accepted", channelId: "d-kai" });
    expect(listReads()).toBe(1);
  });

  it("is gone only once the list was read again without it", async () => {
    const { result } = render(() => useRequestPlace("q-9"));
    const seen = [result.current.kind];
    await waitFor(() => {
      seen.push(result.current.kind);
      expect(result.current.kind).toBe("gone");
    });
    expect(new Set(seen)).toEqual(new Set(["waiting", "gone"]));
    expect(listReads()).toBe(2);
  });

  it("isn't called gone when the list can't be read", async () => {
    server.listStatus = 500;
    const { result } = render(() => useRequestPlace("q-1"));
    await waitFor(() => expect(result.current.kind).toBe("failed"));
    server.listStatus = 200;
    act(() => {
      if (result.current.kind === "failed") result.current.retry();
    });
    await waitFor(() => expect(result.current.kind).toBe("received"));
  });
});

describe("sending one", () => {
  const body = {
    user_id: "lee",
    chapter_id: "delta",
    content: "Can we borrow your grill?",
    client_message_id: "c-1",
  };
  const SEND = "/v1/shared-conversations/requests";

  it("is in the list as it answers, and once however often it answers", async () => {
    server.list = requests();
    server.post[SEND] = { data: { request: MINE, conversation: null } };
    const { result, list } = render(() => {
      useAllChannels();
      return useSendRequest();
    });
    await waitFor(() => expect(list()).toBeDefined());
    server.list = requests([], [MINE]);
    for (let time = 0; time < 2; time += 1) {
      await act(async () => {
        expect((await result.current.mutateAsync(body)).request).toEqual(MINE);
        expect(list()?.requests.sent.map(({ id }) => id)).toEqual(["q-2"]);
      });
    }
  });

  it("is a conversation where they turned out to have asked first", async () => {
    server.post[SEND] = {
      data: {
        request: null,
        conversation: directFixture("d-kai", { request_id: "q-1" }),
      },
    };
    const { result, list } = render(() => {
      useAllChannels();
      return useSendRequest();
    });
    await waitFor(() => expect(list()).toBeDefined());
    server.list = requests([], [MINE], {
      direct: [directFixture("d-kai", { request_id: "q-1" })],
    });
    await act(() => result.current.mutateAsync(body));
    expect(list()?.direct.map(({ id }) => id)).toEqual(["d-kai"]);
    expect(list()?.requests.received).toEqual([]);
  });
});

describe("answering one", () => {
  const became = directFixture("d-kai", { request_id: "q-1" });
  const accepted = () => {
    server.list = requests([], [MINE], { direct: [became] });
    return { data: became };
  };

  it("turns it into its conversation in one write, once that one is warm", async () => {
    server.post[path("accept")] = accepted;
    const letGo = holdMessages();
    const seen: string[] = [];
    const { result, list, queryClient } = render(() => {
      const place = useRequestPlace("q-1");
      seen.push(place.kind);
      return useAcceptRequest(null);
    });
    await waitFor(() => expect(seen.at(-1)).toBe("received"));
    let done: Promise<unknown>;
    act(() => {
      done = result.current.mutateAsync("q-1");
    });
    await waitFor(() => expect(messagesAsked()).toHaveLength(1));
    expect(messagesAsked()[0]![1]).toMatchObject({
      params: { path: { id: "d-kai" } },
    });
    // Nothing has moved while the messages are read.
    expect(list()?.requests.received).toHaveLength(1);
    await act(async () => {
      letGo();
      await done;
    });
    expect(list()?.requests.received).toEqual([]);
    expect(list()?.direct.map(({ id }) => id)).toEqual(["d-kai"]);
    await waitFor(() => expect(seen.at(-1)).toBe("accepted"));
    expect(seen).not.toContain("gone");
    // Where the conversation's thread looks for them.
    expect(queryClient.getQueryData(chatMessagesKey("d-kai"))).toBeDefined();
  });

  it("doesn't wait long for messages that don't come", async () => {
    server.post[path("accept")] = accepted;
    holdMessages();
    const { result, list } = render(() => {
      useAllChannels();
      return useAcceptRequest(null);
    });
    await waitFor(() => expect(list()).toBeDefined());
    await act(() => result.current.mutateAsync("q-1"));
    expect(list()?.direct.map(({ id }) => id)).toEqual(["d-kai"]);
  });

  it("takes one declined out of the list", async () => {
    const { result, list } = render(() => {
      useAllChannels();
      return useDeclineRequest();
    });
    await waitFor(() => expect(list()).toBeDefined());
    server.list = requests([], [MINE]);
    await act(() => result.current.mutateAsync("q-1"));
    expect(list()?.requests).toEqual({ received: [], sent: [MINE] });
  });

  it("says it was looked at once, and not while there is no connection", async () => {
    const opened = () => posts().filter((to) => to === path("open")).length;
    onlineManager.setOnline(false);
    const { rerender } = render(
      ({ request }: { request: typeof THEIRS | null }) =>
        useMarkRequestOpened(request),
      { request: THEIRS as typeof THEIRS | null },
    );
    expect(opened()).toBe(0);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(opened()).toBe(1));
    // As the next list would have it, before it has heard.
    rerender({ request: { ...THEIRS } });
    rerender({ request: { ...THEIRS, opened: true } });
    rerender({ request: null });
    expect(opened()).toBe(1);
  });
});

describe("a request open on its own", () => {
  const openConversation = vi.fn();
  const leave = vi.fn();
  const tell = vi.fn();
  const clear = vi.fn();
  const open = (id: string) =>
    render(
      ({ id: named }: { id: string }) =>
        useOpenRequest(named, {
          supabase: null,
          openConversation,
          leave,
          tell,
          clear,
        }),
      { id },
    );
  const shown = async (id: string, state: string) => {
    const view = open(id);
    await waitFor(() => expect(view.result.current.state).toBe(state));
    return view;
  };
  beforeEach(() => {
    openConversation.mockReset();
    leave.mockReset();
    tell.mockReset();
    clear.mockReset();
  });

  it("says who asks and what, with an answer under it", async () => {
    const { result } = await shown("q-1", "received");
    expect(result.current).toMatchObject({
      name: "Kai Reyes",
      line: "Treasurer, Delta Nu Rho",
      person: { userId: "kai", chapterId: "delta" },
      message: { id: "q-1", content: THEIRS.content },
      locked: null,
      accept: {
        label: "Accept",
        spoken: WORDS.aboutRequest("Accept", "Kai Reyes"),
        unmet: null,
      },
      decline: { label: "Decline", unmet: null },
    });
    expect(result.current.actions.map(({ ask }) => ask)).toEqual([
      "report",
      "block",
    ]);
    await waitFor(() => expect(posts()).toContain(path("open")));
  });

  it("shows whoever sent one what they wrote and that it was sent, and no more", async () => {
    const { result } = await shown("q-2", "sent");
    expect(result.current).toMatchObject({
      name: "Lee Park",
      locked: WORDS.requestSent("Lee Park"),
      actions: [],
      message: { content: MINE.content },
    });
    expect(posts()).toEqual([]);
  });

  it("is the same to whoever sent it, whatever the list says beside it", async () => {
    // Nothing a client could be handed by mistake may be drawn from.
    const said = async (more: object) => {
      server.list = requests([], [{ ...MINE, ...more }]);
      const { result, unmount } = await shown("q-2", "sent");
      const drawn = JSON.stringify({ ...result.current, request: null });
      unmount();
      return drawn;
    };
    const waiting = await said({});
    expect(await said({ state: "declined" })).toBe(waiting);
    expect(await said({ state: "waiting", blocked: true })).toBe(waiting);
  });

  it("turns into its conversation in place, with nothing said gone between", async () => {
    server.post[path("accept")] = () => {
      const row = directFixture("d-kai", { request_id: "q-1" });
      server.list = requests([], [], { direct: [row] });
      return { data: row };
    };
    const letGo = holdMessages();
    const { result } = open("q-1");
    await waitFor(() => expect(result.current.state).toBe("received"));
    act(() => result.current.accept.press());
    await waitFor(() => expect(result.current.accept.pending).toBe(true));
    expect(result.current.decline.disabled).toBe(true);
    // A second press is the same one.
    act(() => result.current.accept.press());
    expect(openConversation).not.toHaveBeenCalled();
    await waitFor(() => expect(posts()).toContain(path("accept")));
    await waitFor(() => expect(messagesAsked()).toHaveLength(1));
    await act(async () => letGo());
    await waitFor(() => expect(openConversation).toHaveBeenCalledWith("d-kai"));
    expect(openConversation).toHaveBeenCalledOnce();
    expect(posts().filter((to) => to === path("accept"))).toHaveLength(1);
    expect(result.current).toMatchObject({
      state: "received",
      name: "Kai Reyes",
    });
  });

  it("goes on to the conversation one accepted before became", async () => {
    server.list = requests([], [], {
      direct: [directFixture("d-kai", { request_id: "q-1" })],
    });
    const { result } = open("q-1");
    await waitFor(() => expect(openConversation).toHaveBeenCalledWith("d-kai"));
    expect(result.current.state).toBe("loading");
  });

  it.each([
    [
      "the others that wait",
      [THEIRS, receivedRequestFixture("q-3")],
      "requests",
    ],
    ["Messages, once none do", [THEIRS], "messages"],
  ])("asks before declining, then leaves for %s", async (_, received, to) => {
    server.list = requests(received, []);
    const { result } = await shown("q-1", "received");
    act(() => result.current.decline.press());
    expect(result.current.declining).toMatchObject({
      open: true,
      title: WORDS.declineRequest("Kai Reyes"),
      line: WORDS.declineLine("Kai Reyes"),
    });
    expect(posts()).not.toContain(path("decline"));
    server.list = requests(received.slice(1), []);
    await act(async () => result.current.declining.confirm());
    await waitFor(() => expect(leave).toHaveBeenCalledExactlyOnceWith(to));
    // Never drawn as gone while the screen is leaving.
    await waitFor(() => expect(listReads()).toBeGreaterThan(1));
    expect(result.current.state).toBe("received");
    expect(tell).not.toHaveBeenCalled();
  });

  it("goes from declining to reporting or blocking, which answers it too", async () => {
    const { result } = await shown("q-1", "received");
    act(() => result.current.decline.press());
    const [block, report] = result.current.declining.rows;
    act(() => report!.onPress());
    expect(result.current.declining.open).toBe(false);
    expect(result.current.reporting).toEqual({ requestId: "q-1" });
    // Backed out of, it is the request again.
    act(() => result.current.closeAsk());
    expect(result.current.reporting).toBeNull();
    act(() => block!.onPress());
    expect(result.current.blocking).toEqual({
      target: { userId: "kai", name: "Kai Reyes" },
      met: { requestId: "q-1" },
    });
    act(() => result.current.answered());
    expect(result.current.blocking).toBeNull();
    expect(leave).toHaveBeenCalledWith("messages");
  });

  it("can't be accepted while stopped, or answered without a connection", async () => {
    server.list = requests([THEIRS], [], {
      stopped: { until: null },
    });
    const { result } = await shown("q-1", "received");
    expect(result.current.accept.unmet).toBe(WORDS.stoppedShort);
    expect(result.current.decline.unmet).toBeNull();
    act(() => onlineManager.setOnline(false));
    expect(result.current.accept.unmet).toBe(OFFLINE_WORD);
    expect(result.current.decline.unmet).toBe(OFFLINE_WORD);
  });

  it("says why an answer didn't go through, and does it again when that can help", async () => {
    server.post[path("accept")] = { status: 500 };
    const { result } = await shown("q-1", "received");
    act(() => result.current.accept.press());
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    const [line, outcome, again] = tell.mock.calls[0]!;
    expect(line).toContain(WORDS.acceptFailed);
    expect(outcome).toBe("failed");
    expect(again).toBeTypeOf("function");
    expect(result.current).toMatchObject({
      state: "received",
      accept: { pending: false },
    });
  });

  it("takes down what failed as an answer is pressed again, and as it goes through", async () => {
    server.post[path("accept")] = { status: 500 };
    server.post[path("decline")] = { status: 500 };
    const { result } = await shown("q-1", "received");
    const order: string[] = [];
    tell.mockImplementation(() => void order.push("told"));
    clear.mockImplementation(() => void order.push("clear"));
    leave.mockImplementation(() => void order.push("left"));
    act(() => result.current.accept.press());
    await waitFor(() => expect(order).toEqual(["told"]));
    act(() => result.current.decline.press());
    await act(async () => result.current.declining.confirm());
    await waitFor(() => expect(order.slice(1)).toEqual(["clear", "told"]));
    // Answered by a report or a block, with nothing pressed again.
    act(() => result.current.answered());
    expect(order.slice(3)).toEqual(["clear", "left"]);
    expect(tell).toHaveBeenCalledTimes(2);
  });

  it("leaves what failed on another request where it is", async () => {
    server.post[path("accept")] = { status: 500 };
    const { result, rerender } = await shown("q-1", "received");
    act(() => result.current.accept.press());
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    rerender({ id: "q-2" });
    await waitFor(() => expect(result.current.request?.id).toBe("q-2"));
    act(() => result.current.answered());
    expect(leave).toHaveBeenCalledOnce();
    expect(clear).not.toHaveBeenCalled();
  });

  it("takes it down when it was accepted elsewhere", async () => {
    server.post[path("accept")] = { status: 500 };
    const { result, queryClient } = await shown("q-1", "received");
    act(() => result.current.accept.press());
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    clear.mockClear();
    server.list = requests([], [], {
      direct: [directFixture("d-kai", { request_id: "q-1" })],
    });
    await act(() =>
      queryClient.invalidateQueries({ queryKey: SHARED_CONVERSATIONS_KEY }),
    );
    await waitFor(() => expect(openConversation).toHaveBeenCalledWith("d-kai"));
    expect(clear).toHaveBeenCalledOnce();
  });

  it.each([
    ["accept", WORDS.acceptFailed],
    ["decline", WORDS.declineFailed],
  ] as const)(
    "says once that an %s failed after its screen has gone, and does it again without moving anyone",
    async (does, words) => {
      let fail = () => {};
      server.post[path(does)] = () =>
        new Promise((resolve) => (fail = () => resolve({ status: 500 })));
      const { result, unmount } = await shown("q-1", "received");
      act(() =>
        does === "accept"
          ? result.current.accept.press()
          : result.current.declining.confirm(),
      );
      await waitFor(() => expect(posts()).toContain(path(does)));
      unmount();
      fail();
      await waitFor(() => expect(tell).toHaveBeenCalledOnce());
      const [line, , again] = tell.mock.calls[0]!;
      expect(line).toContain(words);

      server.post[path(does)] = () => {
        server.list = requests([], [MINE]);
        return { data: directFixture("d-kai", { request_id: "q-1" }) };
      };
      again();
      await waitFor(() =>
        expect(posts().filter((to) => to === path(does))).toHaveLength(2),
      );
      await new Promise((settled) => setTimeout(settled, 20));
      expect(tell).toHaveBeenCalledOnce();
      expect(leave).not.toHaveBeenCalled();
      expect(openConversation).not.toHaveBeenCalled();
    },
  );

  it("says one answered elsewhere isn't waiting, and shows it gone", async () => {
    server.post[path("decline")] = { status: 404 };
    const { result } = await shown("q-1", "received");
    act(() => result.current.decline.press());
    server.list = requests();
    await act(async () => result.current.declining.confirm());
    await waitFor(() =>
      expect(tell).toHaveBeenCalledWith(WORDS.requestGone, "failed", undefined),
    );
    await waitFor(() => expect(result.current.state).toBe("gone"));
    expect(result.current.declining.open).toBe(false);
    expect(leave).not.toHaveBeenCalled();
  });

  it("offers nothing about a sender whose account is gone but to report and answer", async () => {
    server.list = requests([
      { ...THEIRS, person: { ...THEIRS.person, user_id: null } },
    ]);
    const { result } = await shown("q-1", "received");
    expect(result.current.person).toBeNull();
    expect(result.current.actions.map(({ ask }) => ask)).toEqual(["report"]);
    expect(result.current.declining.rows.map(({ track }) => track)).toEqual([
      "Decline: report",
    ]);
  });
});
