/** @vitest-environment jsdom */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import {
  ASK_STREAM_VERSION,
  encodeAskStreamEvent,
  type AskAnswer,
  type AskStreamEvent,
} from "@repo/validation";
import type { AskHeldThread } from "./ask-thread-store";
import {
  AskThreadsProvider,
  askThreadRows,
  useAsk,
  useAskThreadRows,
  useAskThreads,
} from "./ask-threads";
import { useChannelAskCore } from "./ask-channel-turns";
import { askTurnsInChannel } from "./use-ask";
import {
  useDeleteAllAskConversations,
  useDeleteAskConversation,
  useRenameAskConversation,
  type AskConversationRow,
} from "./use-ask-history";
import { useAllAskThreads } from "./use-all-ask-threads";
import { FrappClientProvider } from "./use-frapp-client";

const v = ASK_STREAM_VERSION as 1;

const ANSWER = {
  status: "answered",
  reason: null,
  text: "Quorum is two-thirds.",
  citations: [],
  sources: [],
  left_out_messages: 0,
  unverified_citations: 0,
  truncated: false,
  saved: false,
} as AskAnswer;

const chatRow = (
  id: string,
  title: string,
  updated_at: string,
): AskConversationRow => ({
  id,
  title,
  created_at: "2026-12-01T09:00:00Z",
  updated_at,
  last_opened_at: updated_at,
  questions: 1,
  made: [],
});

/** One `POST /v1/ai/ask`, answered event by event when the test says so. */
interface Asked {
  body: Record<string, unknown>;
  signal: AbortSignal;
  send: (...events: AskStreamEvent[]) => void;
  /** The connection drops before an answer. */
  close: () => void;
}

/** The API as this file's hooks use it: a member's kept chats, and Ask. */
function api(listed: AskConversationRow[] = []) {
  const asked: Asked[] = [];
  const state = { listed };
  const reads = new Map<string, (value: unknown) => void>();
  const POST = vi.fn(
    (_path: string, init: { body: Asked["body"]; signal: AbortSignal }) => {
      let sink!: ReadableStreamDefaultController<Uint8Array>;
      const data = new ReadableStream<Uint8Array>({
        start: (controller) => (sink = controller),
      });
      const encoder = new TextEncoder();
      asked.push({
        body: init.body,
        signal: init.signal,
        send: (...events) =>
          events.forEach((event) => {
            // The turn is kept before the event that says so is sent.
            if (event.type === "conversation") {
              state.listed = [
                chatRow(event.id, event.title, new Date().toISOString()),
                ...state.listed.filter(({ id }) => id !== event.id),
              ];
            }
            sink.enqueue(encoder.encode(encodeAskStreamEvent(event)));
          }),
        close: () => sink.close(),
      });
      return Promise.resolve({
        data,
        error: undefined,
        response: { status: 200, ok: true },
      });
    },
  );
  const GET = vi.fn((path: string, init?: { params?: unknown }) => {
    const ok = (data: unknown) =>
      Promise.resolve({ data, error: undefined, response: { ok: true } });
    if (path === "/v1/ai/ask/conversations") {
      return ok({ conversations: state.listed });
    }
    if (path === "/v1/ai/ask/conversations/{id}") {
      const { id } = (init!.params as { path: { id: string } }).path;
      return new Promise((resolve) => reads.set(id, resolve));
    }
    return ok({ permissions: ["ai:use"], roles: [] });
  });
  const DELETE = vi.fn(() => {
    state.listed = [];
    return Promise.resolve({
      data: { deleted: 1 },
      error: undefined,
      response: { ok: true },
    });
  });
  const PATCH = vi.fn((_path: string, init: { body: { title: string } }) =>
    Promise.resolve({
      data: { title: init.body.title },
      error: undefined,
      response: { ok: true },
    }),
  );
  return { client: { POST, GET, DELETE, PATCH }, asked, state, reads };
}

const wrapperOf = (client: unknown, scope: { now: string } = { now: "me" }) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <FrappClientProvider
      client={client as ReturnType<typeof createFrappClient>}
      chapterId="chapter-1"
    >
      <QueryClientProvider client={queryClient}>
        <AskThreadsProvider scope={scope.now}>{children}</AskThreadsProvider>
      </QueryClientProvider>
    </FrappClientProvider>
  );
  Wrapper.displayName = "AskThreadsWrapper";
  return Wrapper;
};

/** Everything a screen reads, on the thread `keys.shown` names. */
function open(server: ReturnType<typeof api>, scope = { now: "me" }) {
  const shown = { key: "" };
  const gate = async () => true;
  const { result, rerender, unmount } = renderHook(
    () => ({
      threads: useAskThreads(),
      list: useAskThreadRows({ enabled: true }),
      thread: useAsk(shown.key),
      channel: useChannelAskCore({ enabled: true, gate }),
      remove: useDeleteAskConversation(),
      removeAll: useDeleteAllAskConversations(),
      rename: useRenameAskConversation(),
    }),
    { wrapper: wrapperOf(server.client, scope) },
  );
  const show = (key: string) => {
    shown.key = key;
    rerender();
    return key;
  };
  return {
    result,
    show,
    rerender,
    unmount,
    start: (...args: Parameters<typeof result.current.threads.startThread>) => {
      let key = "";
      act(() => void (key = result.current.threads.startThread(...args)));
      return show(key);
    },
    ask: async (question: string) => {
      act(() => void result.current.thread.ask(question, { save: true }));
      await waitFor(() =>
        expect(server.asked.at(-1)?.body.question).toBe(question),
      );
      return server.asked.at(-1)!;
    },
    send: async (channelId: string, question: string) => {
      act(() =>
        result.current.channel.core!.send({
          channelId,
          channelName: `name-of-${channelId}`,
          question,
          after: null,
        }),
      );
      await act(async () => undefined);
      return server.asked.at(-1)!;
    },
    titles: () => result.current.list.rows.map(({ title }) => title),
  };
}

const answered = async (ask: Asked, chat?: { id: string; title: string }) => {
  await act(async () => {
    ask.send(...(chat ? [{ v, type: "conversation" as const, ...chat }] : []), {
      v,
      type: "done",
      answer: ANSWER,
    });
  });
};

describe("many threads at once (#8548)", () => {
  it("keeps an answer arriving in one while another is started, opened and asked in", async () => {
    const server = api([chatRow("c9", "Dues?", "2026-12-01T10:00:00Z")]);
    const app = open(server);
    const one = app.start();
    const first = await app.ask("What is quorum?");
    const two = app.start();
    expect(two).not.toBe(one);
    const second = await app.ask("When is formal?");
    await waitFor(() => expect(app.titles()).toContain("Dues?"));
    act(() => {
      app.result.current.threads.openThread(
        app.result.current.list.rows.at(-1)!,
      );
    });
    expect(first.signal.aborted).toBe(false);
    expect(second.signal.aborted).toBe(false);
    await answered(second);
    await answered(first);
    app.show(one);
    expect(app.result.current.thread.exchanges).toMatchObject([
      { question: "What is quorum?", phase: "done", answer: ANSWER },
    ]);
    app.show(two);
    expect(app.result.current.thread.exchanges).toMatchObject([
      { question: "When is formal?", phase: "done" },
    ]);
  });

  it("stops everything when the member or the chapter changes, or the app closes", async () => {
    const server = api();
    const scope = { now: "user-1:chapter-1" };
    const app = open(server, scope);
    app.start();
    const mine = await app.ask("Mine?");
    app.rerender();
    expect(app.result.current.thread.exchanges).toHaveLength(1);
    scope.now = "user-1:chapter-2";
    app.rerender();
    expect(app.result.current.thread.exchanges).toEqual([]);
    expect(app.result.current.list.rows).toEqual([]);
    expect(mine.signal.aborted).toBe(true);
    app.start();
    const next = await app.ask("Theirs?");
    app.unmount();
    expect(next.signal.aborted).toBe(true);
  });

  it("says so when no provider is above it", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderHook(() => useAskThreads())).toThrow(
      "Ask's threads must be used within an AskThreadsProvider",
    );
    vi.restoreAllMocks();
  });
});

describe("opening a kept thread", () => {
  const read = (id: string, question: string) => ({
    data: {
      id,
      title: question,
      turns: [
        { position: 0, question, answer: ANSWER, card: null, removed: false },
        {
          position: 1,
          question: "What did the exec channel say?",
          answer: { ...ANSWER, text: "" },
          card: null,
          removed: true,
        },
        {
          position: 2,
          question: "Make a task for Jordan",
          answer: null,
          card: { status: "proposed", suggestion_id: "sg-1" },
          removed: false,
          attached: [{ kind: "channel", id: "ch-1", name: "general" }],
        },
      ],
    },
    error: undefined,
  });
  const press = (app: ReturnType<typeof open>, id: string) => {
    let key = "";
    act(() => {
      key = app.result.current.threads.openThread(
        app.result.current.list.rows.find(
          ({ conversationId }) => conversationId === id,
        )!,
      );
    });
    return app.show(key);
  };

  it("reads it from the server and carries on in it", async () => {
    const server = api([
      chatRow("c1", "What is quorum?", "2026-12-01T10:00:00Z"),
    ]);
    const app = open(server);
    await waitFor(() => expect(app.titles()).toHaveLength(1));
    press(app, "c1");
    expect(app.result.current.thread).toMatchObject({
      reading: "loading",
      title: "What is quorum?",
    });
    await act(async () =>
      server.reads.get("c1")!(read("c1", "What is quorum?")),
    );
    expect(app.result.current.thread).toMatchObject({
      reading: "ready",
      conversationId: "c1",
      exchanges: [
        { question: "What is quorum?", answer: ANSWER, kept: true },
        { removed: true, kept: true },
        {
          answer: null,
          keptCard: { suggestionId: "sg-1" },
          attached: [{ kind: "channel", id: "ch-1", name: "general" }],
        },
      ],
    });
    const { body } = await app.ask("And quorum for bylaws?");
    expect(body.conversation_id).toBe("c1");
    // The one taken out and the card go as their questions only.
    expect(body.history).toEqual([
      { question: "What is quorum?", answer: ANSWER.text },
      { question: "What did the exec channel say?", answer: "" },
      { question: "Make a task for Jordan", answer: "" },
    ]);
  });

  it("never shows a late one in the thread opened after it, and moves no row", async () => {
    const server = api([
      chatRow("c2", "Newer", "2026-12-02T10:00:00Z"),
      chatRow("c1", "Older", "2026-12-01T10:00:00Z"),
    ]);
    const app = open(server);
    await waitFor(() => expect(app.titles()).toEqual(["Newer", "Older"]));
    const older = press(app, "c1");
    press(app, "c2");
    await act(async () => server.reads.get("c1")!(read("c1", "Older")));
    expect(app.result.current.thread.reading).toBe("loading");
    app.show(older);
    expect(app.result.current.thread.exchanges).toHaveLength(3);
    expect(app.titles()).toEqual(["Newer", "Older"]);
    // Nothing about the list changed, so it isn't read again.
    expect(
      server.client.GET.mock.calls.filter(
        ([path]) => path === "/v1/ai/ask/conversations",
      ),
    ).toHaveLength(1);
  });

  // The review of #8548: one asked in here was never checked again.
  it("checks one asked in here behind what it shows, and takes out what the server did", async () => {
    const server = api();
    const app = open(server);
    app.start();
    const asked = await app.ask("What did the exec channel say?");
    await answered(asked, { id: "c1", title: "Exec" });
    await waitFor(() => expect(app.titles()).toHaveLength(1));
    press(app, "c1");
    expect(app.result.current.thread).toMatchObject({
      reading: "ready",
      exchanges: [{ answer: ANSWER }],
    });
    const { data } = read("c1", "What did the exec channel say?");
    const [turn] = data.turns;
    await act(async () =>
      server.reads.get("c1")!({
        data: {
          ...data,
          turns: [{ ...turn!, answer: { ...ANSWER, text: "" }, removed: true }],
        },
        error: undefined,
      }),
    );
    expect(app.result.current.thread.exchanges).toMatchObject([
      { question: "What did the exec channel say?", removed: true },
    ]);
  });

  it("tells one that is gone from one that couldn't be read, and drops the first from the list", async () => {
    const server = api([chatRow("c1", "Quorum?", "2026-12-01T10:00:00Z")]);
    const app = open(server);
    await waitFor(() => expect(app.titles()).toHaveLength(1));
    press(app, "c1");
    await act(async () =>
      server.reads.get("c1")!({ data: undefined, error: { statusCode: 500 } }),
    );
    expect(app.result.current.thread.reading).toBe("failed");
    act(() => app.result.current.thread.readAgain());
    expect(app.result.current.thread.reading).toBe("loading");
    server.state.listed = [];
    await act(async () =>
      server.reads.get("c1")!({
        data: undefined,
        error: { statusCode: 404, code: "ai.ask.conversation.not_found" },
      }),
    );
    expect(app.result.current.thread.reading).toBe("gone");
    await waitFor(() => expect(app.titles()).toEqual([]));
  });
});

describe("the list of threads", () => {
  it("lists a question the server hasn't kept, and once kept lists it once", async () => {
    const server = api([chatRow("c9", "Dues?", "2026-12-01T10:00:00Z")]);
    const app = open(server);
    await waitFor(() => expect(app.titles()).toEqual(["Dues?"]));
    const key = app.start();
    const asked = await app.ask("What is quorum?");
    expect(app.titles()).toEqual(["What is quorum?", "Dues?"]);
    app.start();
    await answered(asked, { id: "c1", title: "What is quorum?" });
    await waitFor(() =>
      expect(app.result.current.list.rows).toMatchObject([
        { key, conversationId: "c1", title: "What is quorum?" },
        { conversationId: "c9" },
      ]),
    );
    expect(app.result.current.list.rows).toHaveLength(2);
  });

  it("is the same list while an answer streams", async () => {
    const server = api([chatRow("c9", "Dues?", "2026-12-01T10:00:00Z")]);
    const app = open(server);
    await waitFor(() => expect(app.titles()).toEqual(["Dues?"]));
    app.start();
    const asked = await app.ask("What is quorum?");
    const { rows } = app.result.current.list;
    await act(async () => asked.send({ v, type: "text", delta: "Quorum" }));
    expect(app.result.current.thread.exchanges[0]!.preview).toBe("Quorum");
    expect(app.result.current.list.rows).toBe(rows);
  });

  it("is ordered by when each was last asked in, not opened", () => {
    const opened = {
      ...chatRow("a", "Opened just now", "2026-12-01T10:00:00Z"),
      last_opened_at: "2026-12-09T10:00:00Z",
    };
    const rows = askThreadRows(
      [opened, chatRow("b", "Asked in later", "2026-12-02T10:00:00Z")],
      0,
      [],
      (id) => `key-${id}`,
    );
    expect(rows).toEqual([
      {
        key: "key-b",
        conversationId: "b",
        title: "Asked in later",
        updatedAt: "2026-12-02T10:00:00Z",
        questions: 1,
        made: [],
      },
      expect.objectContaining({ key: "key-a", title: "Opened just now" }),
    ]);
  });

  it("puts one being answered first, and one that failed where its time puts it", () => {
    const own = (extra: Partial<AskHeldThread>): AskHeldThread => ({
      key: "own",
      conversationId: null,
      title: "Own",
      updatedAt: "2026-12-01T12:00:00Z",
      questions: 1,
      made: [],
      working: false,
      savedAt: null,
      ...extra,
    });
    const kept = [chatRow("b", "Kept", "2026-12-02T10:00:00Z")];
    const titles = (held: AskHeldThread[], readAt = 100) =>
      askThreadRows(kept, readAt, held, (id) => id).map((row) => row.title);
    expect(titles([own({ working: true })])).toEqual(["Own", "Kept"]);
    expect(titles([own({})])).toEqual(["Kept", "Own"]);
    // Kept since the list was read, it stays; before that, it was deleted.
    expect(titles([own({ conversationId: "x", savedAt: 200 })])).toContain(
      "Own",
    );
    expect(titles([own({ conversationId: "x", savedAt: 50 })])).toEqual([
      "Kept",
    ]);
  });

  // The review of #8548: one already kept stayed where the last read put it.
  it("moves a kept thread as it is asked in again, before the list is read again", () => {
    const kept = [
      chatRow("a", "Newest kept", "2026-12-02T10:00:00Z"),
      chatRow("b", "Older kept", "2026-12-01T10:00:00Z"),
    ];
    const readAt = Date.parse("2026-12-02T11:00:00Z");
    const again = (extra: Partial<AskHeldThread>): AskHeldThread => ({
      key: "b",
      conversationId: "b",
      title: "Older kept",
      updatedAt: "2026-12-02T12:00:00Z",
      questions: 2,
      made: [],
      working: false,
      savedAt: Date.parse("2026-12-01T10:00:00Z"),
      ...extra,
    });
    const rows = (held: AskHeldThread[], list = kept) =>
      askThreadRows(list, readAt, held, (id) => id).map(
        ({ title, questions }) => [title, questions],
      );
    const first = [
      ["Older kept", 2],
      ["Newest kept", 1],
    ];
    expect(rows([again({ working: true })])).toEqual(first);
    // Answered: the server has it, and the list hasn't been read since.
    expect(
      rows([again({ savedAt: Date.parse("2026-12-02T12:00:05Z") })]),
    ).toEqual(first);
    // A device clock that runs behind leaves the one being answered first.
    expect(
      rows([again({ working: true, updatedAt: "2026-11-30T10:00:00Z" })]),
    ).toEqual(first);
    // The list was read after it was kept: the list is right.
    expect(
      rows([
        again({
          updatedAt: "2026-12-01T09:59:55Z",
          savedAt: Date.parse("2026-12-01T10:00:00Z"),
        }),
      ]),
    ).toEqual([
      ["Newest kept", 1],
      ["Older kept", 1],
    ]);
  });

  it("is empty without access, and asks the server nothing", async () => {
    const server = api([chatRow("c9", "Dues?", "2026-12-01T10:00:00Z")]);
    const { result } = renderHook(() => useAskThreadRows({ enabled: false }), {
      wrapper: wrapperOf(server.client),
    });
    await act(async () => undefined);
    expect(result.current.rows).toEqual([]);
    expect(server.client.GET).not.toHaveBeenCalled();
  });
});

describe("changing kept threads", () => {
  const withOne = async () => {
    const server = api();
    const app = open(server);
    app.start();
    const asked = await app.ask("What is quorum?");
    server.state.listed = [chatRow("c0", "Older", "2026-11-01T10:00:00Z")];
    await answered(asked, { id: "c1", title: "What is quorum?" });
    await waitFor(() => expect(app.titles()).toHaveLength(2));
    return { server, app };
  };

  it("deleting one drops it here too, and stops its question", async () => {
    const { server, app } = await withOne();
    const more = await app.ask("And to expel a member?");
    await act(() => app.result.current.remove.mutateAsync("c1"));
    expect(more.signal.aborted).toBe(true);
    expect(app.result.current.thread.exchanges).toEqual([]);
    expect(server.client.DELETE).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(app.titles()).toEqual([]));
  });

  it("deleting one that is already gone is done, and drops it here", async () => {
    const { server, app } = await withOne();
    server.client.DELETE.mockImplementationOnce(() => {
      server.state.listed = [];
      return Promise.resolve({
        data: undefined,
        error: { code: "ai.ask.conversation.not_found" },
        response: { ok: false },
      } as never);
    });
    await act(() => app.result.current.remove.mutateAsync("c1"));
    expect(app.result.current.thread.exchanges).toEqual([]);
    await waitFor(() => expect(app.titles()).toEqual([]));
  });

  it("deleting all of them drops every one, one not kept yet with them", async () => {
    const { app } = await withOne();
    app.start();
    const more = await app.ask("Not kept yet?");
    await act(() => app.result.current.removeAll.mutateAsync());
    expect(more.signal.aborted).toBe(true);
    await waitFor(() => expect(app.titles()).toEqual([]));
  });

  it("renaming one changes its header and moves no row", async () => {
    const { server, app } = await withOne();
    server.state.listed = [
      server.state.listed[0]!,
      { ...server.state.listed[1]!, title: "Renamed" },
    ];
    await act(() =>
      app.result.current.rename.mutateAsync({ id: "c0", title: "Renamed" }),
    );
    await waitFor(() =>
      expect(app.titles()).toEqual(["What is quorum?", "Renamed"]),
    );
    await act(() =>
      app.result.current.rename.mutateAsync({ id: "c1", title: "Quorum" }),
    );
    expect(app.result.current.thread.title).toBe("Quorum");
  });
});

describe("a channel's thread (#8548)", () => {
  const general = { id: "c1", title: "When is formal?" };

  it("builds a follow-up on the last answer, in one thread, with the channel as its chip", async () => {
    const server = api();
    const app = open(server);
    const first = await app.send("general", "When is formal?");
    expect(first.body).toMatchObject({
      door: "chat_private",
      from: { channel_id: "general" },
      save_history: true,
    });
    expect(first.body).not.toHaveProperty("history");
    await answered(first, general);
    const second = await app.send("general", "And who is going?");
    expect(second.body).toMatchObject({
      door: "chat_private",
      from: { channel_id: "general" },
      conversation_id: "c1",
      history: [{ question: "When is formal?", answer: ANSWER.text }],
    });
    await answered(second, general);
    expect(app.result.current.list.rows).toHaveLength(1);
    app.show(app.result.current.list.rows[0]!.key);
    expect(app.result.current.thread.exchanges).toHaveLength(2);
    expect(app.result.current.thread.exchanges[1]!.attached).toEqual([
      { kind: "channel", id: "general", name: "name-of-general" },
    ]);
    expect(app.result.current.thread.from).toEqual({
      kind: "channel",
      id: "general",
    });
  });

  it("shares nothing between two channels, and holds back only the one answering", async () => {
    const server = api();
    const app = open(server);
    await app.send("general", "When is formal?");
    const { core } = app.result.current.channel;
    expect([...core!.busyChannels]).toEqual(["general"]);
    // A second one there waits: nothing is sent.
    await app.send("general", "And who is going?");
    expect(server.asked).toHaveLength(1);
    const social = await app.send("social", "Is there a mixer?");
    expect(server.asked).toHaveLength(2);
    expect(social.body).not.toHaveProperty("history");
    expect(social.body).toMatchObject({ save_history: true });
    await answered(server.asked[0]!, general);
    expect([...app.result.current.channel.core!.busyChannels]).toEqual([
      "social",
    ]);
  });

  it("starts afresh once its last answer was dismissed there", async () => {
    const server = api();
    const app = open(server);
    await answered(await app.send("general", "When is formal?"), general);
    const [shown] = app.result.current.channel.store.get();
    act(() =>
      app.result.current.channel.core!.conversation.dismissFromChannel(
        shown!.id,
      ),
    );
    expect(
      askTurnsInChannel(app.result.current.channel.store.get(), "general"),
    ).toEqual([]);
    const next = await app.send("general", "Who still owes dues?");
    expect(next.body).toMatchObject({ save_history: true });
    expect(next.body).not.toHaveProperty("history");
    expect(app.result.current.list.rows).toHaveLength(2);
  });

  it("keeps the thread of a first question that failed, and has it kept from the next", async () => {
    const server = api();
    const app = open(server);
    const first = await app.send("general", "When is formal?");
    await act(async () => first.close());
    const second = await app.send("general", "And who is going?");
    expect(second.body).toMatchObject({ save_history: true });
    expect(second.body).not.toHaveProperty("history");
    expect(app.result.current.list.rows).toHaveLength(1);
  });

  it("is the same thread carried on in Ask, then in the channel again", async () => {
    const server = api();
    const app = open(server);
    await answered(await app.send("general", "When is formal?"), general);
    app.show(app.result.current.list.rows[0]!.key);
    await answered(await app.ask("What should I wear?"), general);
    const back = await app.send("general", "And who is going?");
    expect(back.body).toMatchObject({
      conversation_id: "c1",
      history: [
        { question: "When is formal?" },
        { question: "What should I wear?" },
      ],
    });
  });

  it("asks a turn again in its place, and has one that failed kept", async () => {
    const server = api();
    const app = open(server);
    const first = await app.send("general", "When is formal?");
    await act(async () => first.close());
    const [failed] = app.result.current.channel.store.get();
    expect(failed!.phase).toBe("failed");
    act(() => app.result.current.channel.core!.retry(failed!.id, true));
    await act(async () => undefined);
    expect(server.asked).toHaveLength(2);
    expect(server.asked[1]!.body).toMatchObject({
      question: "When is formal?",
      door: "chat_private",
      effort: "more",
      save_history: true,
    });
    expect(app.result.current.channel.store.get()).toHaveLength(1);
  });
});

describe("a list that can't be read", () => {
  /** All threads, each read of its list answered by the test. */
  const all = async () => {
    const server = api();
    const answers: ((kept: AskConversationRow[] | null) => void)[] = [];
    server.client.GET.mockImplementation(
      () =>
        new Promise((resolve) =>
          answers.push((kept) =>
            resolve({
              data: kept ? { conversations: kept } : undefined,
              error: kept ? undefined : { statusCode: 503 },
              response: { ok: kept !== null },
            } as never),
          ),
        ) as never,
    );
    const { result } = renderHook(
      () => ({
        ...useAllAskThreads({ enabled: true, errorToast: () => 1 }),
        reread: useAskThreadRows({ enabled: true }).refetch,
      }),
      { wrapper: wrapperOf(server.client) },
    );
    const answer = async (kept: AskConversationRow[] | null) => {
      await waitFor(() => expect(answers).toHaveLength(1));
      await act(async () => answers.pop()!(kept));
    };
    return { result, answer };
  };

  it("keeps saying so while it is tried again, until it answers", async () => {
    const { result, answer } = await all();
    expect(result.current).toMatchObject({ shows: "loading", failed: null });
    await answer(null);
    await waitFor(() => expect(result.current.failed).not.toBeNull());
    act(() => result.current.failed!.onRetry());
    await waitFor(() => expect(result.current.failed?.retrying).toBe(true));
    expect(result.current).toMatchObject({
      shows: null,
      failed: { error: { statusCode: 503 } },
    });
    await answer([]);
    await waitFor(() =>
      expect(result.current).toMatchObject({ shows: "empty", failed: null }),
    );
  });

  it("never says there are none on a list it couldn't read again", async () => {
    const { result, answer } = await all();
    await answer([]);
    await waitFor(() => expect(result.current.shows).toBe("empty"));
    act(() => result.current.reread());
    await answer(null);
    await waitFor(() => expect(result.current.failed).not.toBeNull());
    expect(result.current.shows).toBeNull();
    act(() => result.current.failed!.onRetry());
    await answer([]);
    await waitFor(() =>
      expect(result.current).toMatchObject({ shows: "empty", failed: null }),
    );
  });
});

it("holds a new version back for words nobody sent and for an answer still coming", async () => {
  const server = api();
  const app = open(server);
  const key = app.start();
  expect(hasUnsavedWork()).toBe(false);
  act(() => app.result.current.thread.keepDraft("Half a question"));
  expect(hasUnsavedWork()).toBe(true);
  act(() => app.result.current.thread.keepDraft(""));
  expect(hasUnsavedWork()).toBe(false);
  app.show(key);
  const asked = await app.ask("What is quorum?");
  expect(hasUnsavedWork()).toBe(true);
  await answered(asked);
  expect(hasUnsavedWork()).toBe(false);
  act(() => app.result.current.thread.keepDraft("Another"));
  app.unmount();
  expect(hasUnsavedWork()).toBe(false);
});
