/** @vitest-environment jsdom */
/**
 * Ordering and lifecycle proofs for `use-chat-channel.ts`.
 *
 * This file exists because four of the six bugs found in C1's review (PR #1002)
 * lived in that module, and every one of them was an **ordering** defect —
 * invisible to `tsc` and to ESLint, because each broken version was perfectly
 * well-typed. So these are not coverage-for-coverage's-sake tests: each `it`
 * below is pinned to a specific regression that has already happened once, and
 * each is written to fail if the sequence is restored to the broken order
 * rather than merely if the feature stops working.
 *
 * **The hook imports no `react-native`.** `vitest.setup.ts` warns that `FlatList`
 * is a string stand-in that never invokes `renderItem`, which is why list rows
 * are tested through their row components — but that constraint is about
 * rendering, and this module is pure orchestration over `@tanstack/react-query`,
 * `@repo/chat-core/*` and `./use-chat-runtime`. So it is driven directly with
 * `renderHook`, following `lib/use-notification-preferences-sync.spec.tsx`.
 *
 * **What is mocked and what is not.** The collaborators that own timing —
 * `chat-client`, `realtime-manager`, the draft store, the runtime — are mocked,
 * because the orderings under test are precisely *when* this hook calls them.
 * `@repo/chat-core/cache` and `/types` are left real: the cache-preservation
 * test below is only meaningful if `mergeServerRows` is the actual merge.
 */

import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { createFrappClient } from "@repo/api-sdk";
import {
  FrappClientProvider,
  resetChatHintsForTest,
  taskKeys,
} from "@repo/hooks";
import {
  sharedConversationFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  NO_DRAFT_PICKS,
  SHARED_CONVERSATIONS_KEY,
  type DraftPicks,
} from "@repo/validation";
import { SIGNED_OUT_POST_COPY } from "@repo/chat-core/dispatch";
import {
  emptyCache,
  mergeServerRows,
  upsertOptimistic,
} from "@repo/chat-core/cache";
import {
  chatMessagesKey,
  normalizeRow,
  type ChannelCache,
  type ChatMessage,
  type RawChatMessage,
} from "@repo/chat-core/types";

const CHANNEL = "channel-1";

/**
 * Far past `DRAFT_SAVE_DEBOUNCE_MS` (400ms in the hook, not exported).
 *
 * Not imported, so a harmless retune of the debounce does not fail these tests
 * — but deliberately a large multiple rather than 500ms. A narrow overshoot is
 * only tolerant *downward*: raise the debounce past it and the cancellation
 * test below stops proving anything, because an uncancelled timer would simply
 * not be due yet and `save` would go uncalled for the wrong reason.
 */
const DRAFT_DEBOUNCE_OVERSHOOT_MS = 10_000;

/** A promise the test releases by hand, so an in-flight window is stable. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const mocks = vi.hoisted(() => {
  /**
   * Registered status listeners. The real `subscribeStatus`
   * (`packages/chat-core/src/realtime-manager.ts`) invokes the callback on
   * registration and returns an unsubscriber; a mock that only returns the
   * unsubscriber freezes `connection` at its initial value and makes both the
   * typing-array identity check and the unsubscribe path unobservable.
   */
  const statusListeners: ((status: unknown) => void)[] = [];
  return {
    statusListeners,
    subscribeStatus: vi.fn((cb: (status: unknown) => void) => {
      statusListeners.push(cb);
      cb("live");
      return () => {
        const at = statusListeners.indexOf(cb);
        if (at >= 0) statusListeners.splice(at, 1);
      };
    }),
    sendMessage: vi.fn(),
    flushOutbox: vi.fn(async () => undefined),
    hydrateOutboxIntoCache: vi.fn(async () => undefined),
    retryOutboxRow: vi.fn<(ctx: unknown, row: unknown) => Promise<void>>(),
    discardOutboxRow: vi.fn<(ctx: unknown, row: unknown) => Promise<void>>(),
    reactAction: vi.fn(async () => undefined),
    unreactAction: vi.fn(async () => undefined),
    actOnCard: vi.fn<(ctx: unknown, args: unknown) => Promise<void>>(),
    editMessage: vi.fn<(ctx: unknown, args: unknown) => Promise<void>>(),
    deleteMessage: vi.fn<(ctx: unknown, args: unknown) => Promise<void>>(),
    setMessageFlag: vi.fn<(ctx: unknown, args: unknown) => Promise<void>>(),
    setMessagePinned: vi.fn<(ctx: unknown, args: unknown) => Promise<void>>(),
    bootChatAdapters: vi.fn((): Promise<void> => Promise.resolve()),
    outboxRows: [] as { clientId: string }[],
    draftLoad: vi.fn<(channelId?: string) => Promise<string>>(async () => ""),
    draftPicks: new Map<string, DraftPicks>(),
    draftSave: vi.fn(async () => undefined),
    draftClear: vi.fn(async () => undefined),
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    emitTyping: vi.fn(),
    noTypingUsers: Object.freeze([]) as readonly string[],
    getTypingUsers: vi.fn((): readonly string[] => []),
    isUnavailable: vi.fn<(channelId: string) => boolean>(() => false),
    // `.from(...).select(...).in(...)` — the reaction-hydration chain in `queryFn`
    // (its `.order().range()` tail is passed through in the module mock below).
    // Deliberately NOT `null`: mocking the client away skips that branch entirely,
    // which would leave the cold-start regression below untested.
    supabaseIn: vi.fn<
      (column: string, ids: string[]) => Promise<{ data: unknown[] }>
    >(async () => ({ data: [] })),
    // Mutable so a test can null `ctx` and prove the write paths refuse. The two
    // stores arrived with #2228: the hook reads them off the runtime rather than
    // importing process-wide singletons, so they are never undefined here either.
    runtime: {
      ctx: null as unknown,
      viewerId: null as string | null,
      outbox: null as unknown,
      drafts: null as unknown,
    },
  };
});

const gate = vi.hoisted(() => ({ open: true }));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "member-a" }),
}));
vi.mock("@repo/hooks/kept-gate", () => ({ useGateOpen: () => gate.open }));
vi.mock("@repo/chat-core/chat-client", () => ({
  sendMessage: mocks.sendMessage,
  flushOutbox: mocks.flushOutbox,
  hydrateOutboxIntoCache: mocks.hydrateOutboxIntoCache,
  retryOutboxRow: mocks.retryOutboxRow,
  discardOutboxRow: mocks.discardOutboxRow,
  react: mocks.reactAction,
  unreact: mocks.unreactAction,
  actOnCard: mocks.actOnCard,
  editMessage: mocks.editMessage,
  deleteMessage: mocks.deleteMessage,
  setMessageFlag: mocks.setMessageFlag,
  setMessagePinned: mocks.setMessagePinned,
}));

// The + sheet's Task posts (#3865, #5772): chat-core's own calls, stubbed
// here so a spec can see what the hook binds and refreshes.
const dispatchMocks = vi.hoisted(() => ({
  postTask: vi.fn(),
  linkTask: vi.fn(),
}));
vi.mock("@repo/chat-core/dispatch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/chat-core/dispatch")>()),
  postTask: dispatchMocks.postTask,
  linkTask: dispatchMocks.linkTask,
}));

vi.mock("@repo/chat-core/realtime-manager", () => ({
  NO_TYPING_USERS: mocks.noTypingUsers,
  chatRealtime: {
    subscribe: mocks.subscribe,
    unsubscribe: mocks.unsubscribe,
    beginNewestRead: vi.fn(() => ({ complete: vi.fn(), fail: vi.fn() })),
    subscribeStatus: mocks.subscribeStatus,
    getTypingUsers: mocks.getTypingUsers,
    isUnavailable: mocks.isUnavailable,
    emitTyping: mocks.emitTyping,
  },
}));

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => ({
    // `.in(...).order(...).range(...)`: the page fetcher reads actions in
    // ranges; `supabaseIn` answers the whole read.
    from: () => ({
      select: () => ({
        in: (column: string, ids: string[]) => ({
          order: () => ({ range: () => mocks.supabaseIn(column, ids) }),
        }),
      }),
    }),
  }),
}));

const dismissDeletedMessagePushes = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/notifications/push", () => ({ dismissDeletedMessagePushes }));

vi.mock("./use-chat-runtime", () => ({
  useChatRuntime: () => mocks.runtime,
  bootChatAdapters: mocks.bootChatAdapters,
}));

import { dropAllStagedPhotos } from "./staged-photos";
import { readTappedChat } from "./tapped-chat";
import { useChatChannel } from "./use-chat-channel";

type MockClient = { GET: ReturnType<typeof vi.fn> };

function createClient(get?: MockClient["GET"]): MockClient {
  return { GET: get ?? vi.fn(async () => ({ data: [], error: null })) };
}

function createWrapper(client: MockClient, queryClient: QueryClient) {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <FrappClientProvider
      client={client as unknown as ReturnType<typeof createFrappClient>}
      chapterId="chapter-1"
    >
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </FrappClientProvider>
  );
  Wrapper.displayName = "ChatChannelWrapper";
  return Wrapper;
}

function newQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderChannel(client: MockClient = createClient()) {
  const queryClient = newQueryClient();
  const utils = renderHook(() => useChatChannel(CHANNEL), {
    wrapper: createWrapper(client, queryClient),
  });
  return { ...utils, queryClient };
}

function rawRow(id: string, createdAt: string): RawChatMessage {
  return {
    id,
    channel_id: CHANNEL,
    sender_id: "user-1",
    content: `body ${id}`,
    created_at: createdAt,
  } as RawChatMessage;
}

beforeEach(() => {
  vi.clearAllMocks();
  dropAllStagedPhotos();
  mocks.runtime = {
    ctx: { userId: "user-1" },
    viewerId: "user-1",
    // Scoped per member since #2228 — the hook reads both off the runtime
    // rather than importing a process-wide singleton.
    outbox: {
      get: async (clientId: string) =>
        mocks.outboxRows.find((row) => row.clientId === clientId),
    },
    drafts: {
      // The store answers a draft's words and its picks as one record; the
      // specs set the words on `draftLoad` and the picks in `draftPicks`.
      load: async (channelId: string) => ({
        body: await mocks.draftLoad(channelId),
        picks: mocks.draftPicks.get(channelId) ?? NO_DRAFT_PICKS,
      }),
      save: mocks.draftSave,
      clear: mocks.draftClear,
    },
  };
  mocks.bootChatAdapters.mockImplementation(() => Promise.resolve());
  mocks.sendMessage.mockImplementation(async () => ({}));
  mocks.draftLoad.mockImplementation(async () => "");
  mocks.draftPicks.clear();
  mocks.statusListeners.length = 0;
  mocks.subscribeStatus.mockImplementation((cb: (status: unknown) => void) => {
    mocks.statusListeners.push(cb);
    cb("live");
    return () => {
      const at = mocks.statusListeners.indexOf(cb);
      if (at >= 0) mocks.statusListeners.splice(at, 1);
    };
  });
  mocks.getTypingUsers.mockImplementation(() => mocks.noTypingUsers);
  mocks.isUnavailable.mockImplementation(() => false);
  mocks.outboxRows = [];
  mocks.supabaseIn.mockImplementation(async () => ({ data: [] }));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("send() re-entry", () => {
  it("collapses two taps landing in the same tick into exactly one sendMessage", async () => {
    // The regression: without the re-entry guard, a send held open by a slow POST
    // leaves the composer full and the button live. A second tap mints a *fresh*
    // client_message_id, which the server's dedupe index keys on and therefore
    // cannot collapse — the channel gets two identical messages. A state flag
    // cannot fix it, because the second tap lands before the re-render.
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
    });

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      void result.current.send("hello");
      void result.current.send("hello");
      await Promise.resolve();
    });

    expect(mocks.sendMessage).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
      await gate.promise;
    });

    // And the guard releases, so the composer is not wedged for the session.
    await act(async () => {
      await result.current.send("second message");
    });
    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);
  });

  // The composer reads this on the tap to skip its jump for a message `send`
  // would refuse, a second tap inside the same render included, so it has to
  // hold from the call itself rather than from a later render.
  it("reports the message on its way from the moment it is called until it settles", async () => {
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    expect(result.current.sendInFlight()).toBe(false);

    let sent!: Promise<boolean>;
    act(() => {
      sent = result.current.send("hello");
      expect(result.current.sendInFlight()).toBe(true);
    });

    await act(async () => {
      gate.resolve();
      await sent;
    });
    expect(result.current.sendInFlight()).toBe(false);
  });
});

describe("a message written while an earlier send is out (#3464)", () => {
  // The regression: the re-entry guard refused every send while one was out,
  // so on a slow network a member who typed the next message and tapped Send
  // saw nothing happen, with the words left in the composer and Send live.
  it("goes at once, while the earlier POST is still out", async () => {
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
      return {};
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let first!: Promise<boolean>;
    act(() => {
      first = result.current.send("first message");
    });
    act(() => {
      result.current.setDraft("second message");
    });
    expect(result.current.sendInFlight()).toBe(false);

    let second!: Promise<boolean>;
    act(() => {
      second = result.current.send("second message");
    });
    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);
    expect(mocks.sendMessage.mock.calls[1]?.[1]).toMatchObject({
      content: "second message",
    });
    expect(result.current.draft).toBe("");
    // The tap that sent it, landing again in the same render, is still that
    // message and is refused.
    expect(result.current.sendInFlight()).toBe(true);
    await act(async () => {
      expect(await result.current.send("second message")).toBe(false);
    });
    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);

    await act(async () => {
      gate.resolve();
      await Promise.all([first, second]);
    });
    expect(result.current.sendInFlight()).toBe(false);
  });

  it("lets a follow-up with only a photo go while the earlier POST is still out", async () => {
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
      return {};
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let first!: Promise<boolean>;
    act(() => {
      first = result.current.send("first message");
    });
    act(() => {
      result.current.addPhotos([
        {
          previewUri: "file:///a.jpg",
          width: 3,
          height: 4,
          upload: (() => new Promise(() => {})) as never,
        },
      ]);
    });
    expect(result.current.sendInFlight()).toBe(false);

    await act(async () => {
      gate.resolve();
      await first;
    });
  });

  it("lets a send in another channel go while one is still out", async () => {
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
      return {};
    });
    const { result, rerender } = renderHook(
      ({ channelId }: { channelId: string }) => useChatChannel(channelId),
      {
        initialProps: { channelId: CHANNEL },
        wrapper: createWrapper(createClient(), newQueryClient()),
      },
    );
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let first!: Promise<boolean>;
    act(() => {
      first = result.current.send("first message");
    });
    rerender({ channelId: "channel-2" });
    expect(result.current.sendInFlight()).toBe(false);
    act(() => {
      void result.current.send("over here");
    });
    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);

    await act(async () => {
      gate.resolve();
      await first;
    });
  });

  it("names an earlier send that then fails as discarded, not put back after the later one", async () => {
    const gate = deferred();
    mocks.sendMessage
      .mockImplementationOnce(async () => {
        await gate.promise;
        return {};
      })
      .mockImplementationOnce(async () => ({}));
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    const refused = vi.fn();
    const send = (words: string) =>
      result.current.send(words, { onRefused: () => refused(words) });
    let first!: Promise<boolean>;
    act(() => {
      first = send("first message");
    });
    act(() => {
      result.current.setDraft("second message");
    });
    await act(async () => {
      await send("second message");
    });

    await act(async () => {
      gate.reject(new Error("storage full"));
      await first;
    });
    // Out of the composer, so the reply it carried isn't put back over the
    // next message (#9020).
    expect(await first).toBe(true);
    // Its row is off the list all the same, which the answer doesn't say.
    expect(refused.mock.calls).toEqual([["first message"]]);

    expect(result.current.draft).toBe("");
    expect(result.current.sendError).toBe(
      "Your last message couldn't be queued and was discarded.",
    );
  });

  it("lets a failed send that came back to the composer go again while an earlier one is out", async () => {
    const slow = deferred();
    mocks.sendMessage
      .mockImplementationOnce(async () => {
        await slow.promise;
        return {};
      })
      .mockImplementationOnce(async () => {
        throw new Error("storage full");
      })
      .mockImplementation(async () => ({}));
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let first!: Promise<boolean>;
    act(() => {
      first = result.current.send("first message");
    });
    act(() => {
      result.current.setDraft("second message");
    });
    await act(async () => {
      expect(await result.current.send("second message")).toBe(false);
    });
    expect(result.current.draft).toBe("second message");
    expect(result.current.sendInFlight()).toBe(false);

    await act(async () => {
      expect(await result.current.send("second message")).toBe(true);
    });
    expect(mocks.sendMessage).toHaveBeenCalledTimes(3);

    await act(async () => {
      slow.resolve();
      await first;
    });
  });
});

describe("a confirmed send asks for a hint (#6299)", () => {
  beforeEach(() => resetChatHintsForTest());

  it("asks once the server has the message", async () => {
    mocks.sendMessage.mockImplementation(async () => ({
      sent: { id: "server-1", content: "Cabinet tomorrow at 9pm" },
    }));
    const POST = vi.fn(async () => ({ data: { status: "none" } }));
    const { result } = renderChannel({ ...createClient(), POST } as never);
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.send("Cabinet tomorrow at 9pm");
    });

    await waitFor(() =>
      expect(POST).toHaveBeenCalledWith("/v1/ai/chat-hints", {
        body: { message_id: "server-1" },
      }),
    );
  });

  it("asks about nothing said between chapters", async () => {
    mocks.sendMessage.mockImplementation(async () => ({
      sent: { id: "server-1", content: "Cabinet tomorrow at 9pm" },
    }));
    const POST = vi.fn(async () => ({ data: { status: "none" } }));
    const { result, queryClient } = renderChannel({
      ...createClient(),
      POST,
    } as never);
    await waitFor(() => expect(result.current.canSend).toBe(true));
    queryClient.setQueryData(
      SHARED_CONVERSATIONS_KEY,
      sharedListFixture([sharedConversationFixture(CHANNEL)]),
    );

    for (const options of [undefined, { keepDraft: true }]) {
      await act(async () => {
        await result.current.send("Cabinet tomorrow at 9pm", options);
      });
    }

    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);
    expect(POST).not.toHaveBeenCalled();
  });

  it("asks nothing for a send that was only queued", async () => {
    mocks.sendMessage.mockImplementation(async () => ({}));
    const POST = vi.fn(async () => ({ data: { status: "none" } }));
    const { result } = renderChannel({ ...createClient(), POST } as never);
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.send("Cabinet tomorrow at 9pm");
    });

    expect(POST).not.toHaveBeenCalled();
  });
});

describe("send() with keepDraft: words written elsewhere (#6989)", () => {
  it("sends them as their own message and leaves the composer's draft", async () => {
    mocks.sendMessage.mockImplementation(async () => ({}));
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => result.current.setDraft("Half a thought"));

    let queued: boolean | undefined;
    await act(async () => {
      queued = await result.current.send(" Rides at six? ", {
        keepDraft: true,
        clientMessageId: "sent-before",
      });
    });

    expect(queued).toBe(true);
    expect(mocks.sendMessage).toHaveBeenCalledTimes(1);
    expect(mocks.sendMessage.mock.calls[0]![1]).toMatchObject({
      content: "Rides at six?",
      keepDraft: true,
      // Already sent under it as a request: they arrive once.
      clientMessageId: "sent-before",
    });
    expect(result.current.draft).toBe("Half a thought");
    expect(result.current.sendError).toBeNull();
  });

  it("rejects when they can't be queued, with the draft untouched", async () => {
    mocks.sendMessage.mockImplementation(async () => {
      throw new Error("storage full");
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => result.current.setDraft("Half a thought"));

    let failure: unknown;
    await act(async () => {
      failure = await result.current
        .send("Rides at six?", { keepDraft: true })
        .catch((error: unknown) => error);
    });

    expect(failure).toBeInstanceOf(Error);
    expect(result.current.draft).toBe("Half a thought");
  });
});

describe("send() failure", () => {
  it("restores the composer text and surfaces the error", async () => {
    // Mobile supplies no toast, so chat-core's failure toasts are silent no-ops
    // here. Restoring the text and naming the failure is the *only* way the
    // member learns the message went nowhere.
    mocks.sendMessage.mockImplementation(async () => {
      throw new Error("storage full");
    });

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.send("unsent text");
    });

    expect(result.current.draft).toBe("unsent text");
    expect(result.current.sendError).toBe("Couldn't queue that message");
  });

  it("saves the restored text as a draft again, for when the member leaves", async () => {
    mocks.sendMessage.mockImplementation(async () => {
      throw new Error("storage full");
    });
    const { result, unmount } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      await result.current.send("unsent text");
    });
    unmount();

    expect(mocks.draftSave).toHaveBeenCalledWith(
      CHANNEL,
      "unsent text",
      expect.anything(),
    );
  });

  it("restores the text the member typed, not the body with its task tokens (#6485)", async () => {
    mocks.sendMessage.mockImplementation(async () => {
      throw new Error("storage full");
    });

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.send(
        "see https://app.frapp.live/activity?task=4b6f1c2e-8a1d-4f3b-9c2a-1e2d3c4b5a69",
        { restoreText: "see +Book the venue" },
      );
    });

    expect(result.current.draft).toBe("see +Book the venue");
  });

  it("does not clear the persisted draft when the send never landed", async () => {
    // `clear` runs only after `sendMessage` resolves. If it were moved before
    // the await — or into a `finally` — a failed send would wipe the stored
    // draft while the composer still showed the text, so the words would
    // survive only until the next remount.
    mocks.sendMessage.mockImplementation(async () => {
      throw new Error("offline");
    });

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.send("keep me");
    });

    expect(mocks.draftClear).not.toHaveBeenCalled();
  });

  it("clears the composer and the stale error once the send succeeds", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    // Fail once first. Without this the two assertions at the end hold on the
    // hook's *initial* state — `draft` starts "" and `sendError` starts null —
    // so they would pass even with `setDraftState("")` and `setSendError(null)`
    // deleted from `send`, which is exactly the stale-error-banner bug.
    mocks.sendMessage.mockImplementationOnce(async () => {
      throw new Error("first attempt failed");
    });
    await act(async () => {
      await result.current.send("delivered");
    });
    expect(result.current.sendError).toBe("Couldn't queue that message");
    expect(result.current.draft).toBe("delivered");

    await act(async () => {
      await result.current.send("delivered");
    });

    expect(mocks.draftClear).toHaveBeenCalledWith(CHANNEL);
    expect(result.current.draft).toBe("");
    expect(result.current.sendError).toBeNull();
  });

  it("clears on a channel switch, so it never leaks onto the next thread (#1431)", async () => {
    // Mirrors reactionError's equivalent test below (#999's precedent) —
    // sendError had no channel-switch reset at all until this fix.
    mocks.sendMessage.mockImplementation(async () => {
      throw new Error("offline");
    });
    const queryClient = newQueryClient();
    const client = createClient();
    const { result, rerender } = renderHook(
      ({ channelId }: { channelId: string }) => useChatChannel(channelId),
      {
        initialProps: { channelId: CHANNEL },
        wrapper: createWrapper(client, queryClient),
      },
    );
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.send("unsent text");
    });
    expect(result.current.sendError).toBe("Couldn't queue that message");

    rerender({ channelId: "channel-2" });

    expect(result.current.sendError).toBeNull();
  });

  it("ignores a stale send rejection that resolves after a channel switch", async () => {
    // The regression the channel/generation guard above closes: channel A's
    // send is still in flight when the member switches to channel B, then
    // A's send rejects. Its catch must not paint A's error — or restore A's
    // failed draft text — onto B, which is exactly the leak this fix exists
    // to close, just via the in-flight route rather than an already-settled
    // one (companion to reactionError's equivalent test below, #999).
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
    });
    const queryClient = newQueryClient();
    const client = createClient();
    const { result, rerender } = renderHook(
      ({ channelId }: { channelId: string }) => useChatChannel(channelId),
      {
        initialProps: { channelId: CHANNEL },
        wrapper: createWrapper(client, queryClient),
      },
    );
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let sendPromise: Promise<boolean> = Promise.resolve(false);
    act(() => {
      sendPromise = result.current.send("unsent text");
    });

    rerender({ channelId: "channel-2" });
    expect(result.current.sendError).toBeNull();

    await act(async () => {
      gate.reject(new Error("too late"));
      await sendPromise;
    });

    expect(result.current.sendError).toBeNull();
    expect(result.current.draft).not.toBe("unsent text");
  });
});

describe("send() and typing during a pending send (#4141)", () => {
  it("keeps text typed while the earlier send was still out", async () => {
    // The member sends, then starts the next message before the POST lands.
    // When it lands, that new text stays in the composer, and its saved copy
    // is not deleted from under it.
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    act(() => {
      result.current.setDraft("first message");
    });
    let inFlight!: Promise<boolean>;
    act(() => {
      inFlight = result.current.send("first message");
    });
    expect(result.current.draft).toBe("");

    act(() => {
      result.current.setDraft("and the se");
    });

    await act(async () => {
      gate.resolve();
      await inFlight;
    });

    expect(result.current.draft).toBe("and the se");
    expect(mocks.draftClear).not.toHaveBeenCalled();
  });

  it("does not overwrite the new text when the earlier send fails", async () => {
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let inFlight!: Promise<boolean>;
    act(() => {
      inFlight = result.current.send("first message");
    });
    act(() => {
      result.current.setDraft("and the se");
    });

    await act(async () => {
      gate.reject(new Error("storage full"));
      await inFlight;
    });

    expect(result.current.draft).toBe("and the se");
    expect(result.current.sendError).toBe(
      "Your last message couldn't be queued and was discarded.",
    );
  });
});

describe("send() and the draft debounce", () => {
  it("cancels the pending draft write before clearing the composer", async () => {
    // The regression: `setDraft` schedules a 400ms write. Send without
    // cancelling it first and a keystroke from under 400ms ago re-persists the
    // draft *after* the send has already cleared it — so the composer comes back
    // populated with a message that was already delivered.
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    // Only now. `waitFor` polls on timers, so faking them before the hook has
    // settled deadlocks the poll rather than testing anything.
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("about to send");
    });
    expect(mocks.draftSave).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.send("about to send");
    });

    // Past the debounce window: the cancelled timer must not fire.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_OVERSHOOT_MS);
    });

    expect(mocks.draftSave).not.toHaveBeenCalled();
  });

  it("cancels the debounce before awaiting the network, not in a finally", async () => {
    // The previous version of this test advanced the clock only after `send()`
    // had fully resolved, so a `cancelDraftTimer()` sitting anywhere in `send`
    // — including a `finally` — killed the timer in time and passed. That is
    // the broken shape: in production `sendMessage` awaits a network POST, and
    // if it takes longer than the 400ms debounce the write fires *mid-flight*,
    // re-persisting the very text the send is about to clear. So the clock has
    // to advance while the POST is still open.
    const gate = deferred();
    mocks.sendMessage.mockImplementation(async () => {
      await gate.promise;
    });

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("about to send");
    });

    let inFlight!: Promise<boolean>;
    act(() => {
      inFlight = result.current.send("about to send");
    });

    // The POST is still open here.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_OVERSHOOT_MS);
    });

    expect(mocks.draftSave).not.toHaveBeenCalled();

    await act(async () => {
      gate.resolve();
      await inFlight;
    });
  });

  it("coalesces a burst of keystrokes into a single persisted write", async () => {
    // `setDraft` cancels its own pending timer before scheduling the next one —
    // a *different* `cancelDraftTimer()` call site from the one in `send`, and
    // previously untested. Without it every keystroke schedules its own write:
    // three characters become three AsyncStorage writes with no ordering
    // guarantee between them, so the persisted draft can end up as "a" while
    // the member sees "abc". This is the "a draft write never rides every
    // keystroke" invariant the debounce exists for.
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("a");
      result.current.setDraft("ab");
      result.current.setDraft("abc");
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_OVERSHOOT_MS);
    });

    expect(mocks.draftSave).toHaveBeenCalledTimes(1);
    expect(mocks.draftSave).toHaveBeenCalledWith(
      CHANNEL,
      "abc",
      NO_DRAFT_PICKS,
    );
  });

  it("still persists a draft that is only typed, never sent", async () => {
    // The negative control for the test above. If `setDraft` stopped scheduling
    // at all, the cancellation test would pass vacuously and drafts would
    // silently stop persisting.
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("just typing");
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_OVERSHOOT_MS);
    });

    expect(mocks.draftSave).toHaveBeenCalledWith(
      CHANNEL,
      "just typing",
      NO_DRAFT_PICKS,
    );
  });
});

describe("realtime attach", () => {
  it("waits for bootChatAdapters before subscribing", async () => {
    // The regression, and the subtlest one here: the runtime applies
    // `configure({viewerId})` inside a `.then` on this same boot promise. A
    // synchronous `subscribe()` runs one microtask *earlier*, so `installChannel`
    // captures `viewerId: null` and the channel never calls `channel.track`.
    // The viewer then has no presence entry — and the push worker reads presence
    // on `chat:channel:<id>` to skip members currently in the channel,
    // so they get pushed notifications for the thread they are actively reading.
    // Because the chat screen is a `Tabs.Screen` it stays mounted and the effect
    // never re-runs, so it persists for the channel's lifetime.
    const boot = deferred();
    mocks.bootChatAdapters.mockImplementation(() => boot.promise);

    renderChannel();

    // Drain the microtask queue while `boot` is still held. Asserting straight
    // after render would only rule out a *synchronous* subscribe, and the bug
    // this guards is one microtask wide: the runtime applies its
    // `configure({viewerId})` in a `.then` on this same promise, so a
    // merely-deferred `subscribe` would still land first and still capture
    // `viewerId: null`.
    await act(async () => {
      await Promise.resolve();
    });

    expect(mocks.subscribe).not.toHaveBeenCalled();

    await act(async () => {
      boot.resolve();
      await boot.promise;
    });

    expect(mocks.subscribe).toHaveBeenCalledWith(CHANNEL);
    // The third statement in the same `.then` body, and previously unasserted.
    // Without it a member who composed offline opens the channel to an empty
    // thread: the outbox row still exists, but nothing re-enters it into the
    // query cache until a flush happens to succeed.
    expect(mocks.hydrateOutboxIntoCache).toHaveBeenCalledWith(
      mocks.runtime.ctx,
      CHANNEL,
    );
  });

  it("takes no live message while the access check is out (#8691)", async () => {
    gate.open = false;
    const { rerender } = renderChannel();
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.subscribe).not.toHaveBeenCalled();

    gate.open = true;
    rerender();
    await waitFor(() => expect(mocks.subscribe).toHaveBeenCalledWith(CHANNEL));
  });

  it("releases only a refcount it actually took when unmount races boot", async () => {
    // `chatRealtime` refcounts per channel, so an unmount that fires before the
    // boot promise settles must not decrement — two screens can share a channel,
    // and an unearned `unsubscribe` tears down the other one's subscription.
    const boot = deferred();
    mocks.bootChatAdapters.mockImplementation(() => boot.promise);

    const { unmount } = renderChannel();
    unmount();

    await act(async () => {
      boot.resolve();
      await boot.promise;
    });

    expect(mocks.unsubscribe).not.toHaveBeenCalled();
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it("unsubscribes on unmount once it has attached", async () => {
    const { unmount } = renderChannel();
    await waitFor(() => expect(mocks.subscribe).toHaveBeenCalledWith(CHANNEL));

    unmount();

    expect(mocks.unsubscribe).toHaveBeenCalledWith(CHANNEL);
  });
});

describe("status subscription", () => {
  it("reports a channel Realtime refused once the manager says so (#5765)", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.unavailable).toBe(false);

    mocks.isUnavailable.mockImplementation((id) => id === CHANNEL);
    act(() => {
      mocks.statusListeners.forEach((cb) => cb("live"));
    });
    expect(result.current.unavailable).toBe(true);
  });

  it("never carries a refused channel's state to the next one, not even for a render (#5765)", async () => {
    const renders: { id: string; unavailable: boolean }[] = [];
    const view = renderHook(
      ({ id }: { id: string }) => {
        const result = useChatChannel(id);
        renders.push({ id, unavailable: result.unavailable });
        return result;
      },
      {
        wrapper: createWrapper(createClient(), newQueryClient()),
        initialProps: { id: CHANNEL },
      },
    );
    mocks.isUnavailable.mockImplementation((id) => id === CHANNEL);
    act(() => {
      mocks.statusListeners.forEach((cb) => cb("live"));
    });
    expect(view.result.current.unavailable).toBe(true);

    view.rerender({ id: "another-channel" });
    const next = renders.filter((r) => r.id === "another-channel");
    expect(next.length).toBeGreaterThan(0);
    expect(next.every((r) => !r.unavailable)).toBe(true);
  });

  it("hands on the manager's own typing array, re-read on each status ping", async () => {
    // The manager keeps that array's identity while the typists are unchanged
    // (`packages/chat-core/src/realtime-manager.spec.ts`, #1004), so a ping
    // that changes nothing bails out of the re-render instead of rebuilding
    // every visible row's StyleSheet. That only holds if this hook passes the
    // array on as it is, so it must neither copy it nor rebuild it.
    const one = ["user-7"];
    mocks.getTypingUsers.mockImplementation(() => one);

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.typingUsers).toBe(one));

    const two = ["user-7", "user-8"];
    mocks.getTypingUsers.mockImplementation(() => two);
    act(() => {
      mocks.statusListeners.forEach((cb) => cb("live"));
    });
    expect(result.current.typingUsers).toBe(two);
  });

  it("shows nobody typing once no channel is open, not the last channel's typists", async () => {
    const typists = ["user-7"];
    mocks.getTypingUsers.mockImplementation(() => typists);
    const { result, rerender } = renderHook(
      ({ channelId }: { channelId: string | null }) =>
        useChatChannel(channelId),
      {
        initialProps: { channelId: CHANNEL as string | null },
        wrapper: createWrapper(createClient(), newQueryClient()),
      },
    );
    await waitFor(() => expect(result.current.typingUsers).toBe(typists));

    rerender({ channelId: null });

    expect(result.current.typingUsers).toEqual([]);
  });

  it("releases every status listener on unmount", async () => {
    // Both the connection pill and the typing line subscribe. Dropping either
    // returned unsubscriber leaks a listener per channel open, each of which
    // calls setState on an unmounted component for the rest of the session.
    const { unmount } = renderChannel();
    await waitFor(() =>
      expect(mocks.statusListeners.length).toBeGreaterThan(0),
    );

    unmount();

    expect(mocks.statusListeners).toHaveLength(0);
  });
});

describe("initial queryFn", () => {
  it("merges onto cache written while the fetch was in flight", async () => {
    // The regression: merging onto `emptyCache()` discarded every concurrent
    // writer. Three of them target this key while the initial fetch is open —
    // an optimistic send, `hydrateOutboxIntoCache`, and the realtime merge — so
    // a message sent during the initial spinner vanished. Its outbox row had
    // already been dequeued on success, so nothing restored it until a remount.
    const gate = deferred<{ data: RawChatMessage[]; error: null }>();
    const client = createClient(vi.fn(() => gate.promise));

    const queryClient = newQueryClient();
    const { result } = renderHook(() => useChatChannel(CHANNEL), {
      wrapper: createWrapper(client, queryClient),
    });

    // A send lands mid-flight and writes an optimistic row into the same key.
    const optimistic: ChatMessage = {
      ...normalizeRow(rawRow("optimistic-id", "2026-08-27T00:00:01.000Z")),
      client_message_id: "client-abc",
      _status: "pending",
    };

    act(() => {
      queryClient.setQueryData<ChannelCache>(
        chatMessagesKey(CHANNEL),
        upsertOptimistic(emptyCache(), optimistic),
      );
    });

    await act(async () => {
      gate.resolve({
        data: [rawRow("server-1", "2026-08-27T00:00:00.000Z")],
        error: null,
      });
      await gate.promise;
    });

    // Wait on the rows themselves, not on `isLoading`. `setQueryData` above
    // dispatches a manual success on this key, so `isPending` is already false
    // by here — that barrier would return instantly on the optimistic-only
    // cache and flake on the assertion below rather than on the regression.
    await waitFor(() =>
      expect(result.current.messages.map((m) => m.id)).toContain("server-1"),
    );

    const ids = result.current.messages.map((m) => m.id);
    // The whole point: the in-flight write survives the backfill.
    expect(ids).toContain("optimistic-id");
  });

  it("hydrates reactions on a cold start, before ctx resolves", async () => {
    // The fourth C1 regression, and the one most easily reintroduced: this
    // query runs on first render with `staleTime: Infinity` and no `supabase`
    // in its key. `ctx` is null until the viewer's `users.id` resolves, so
    // sourcing the client from `ctx?.supabase` skipped hydration on *every*
    // cold start and — because nothing invalidates the key — never retried it.
    // Reactions stayed blank and poll cards read zero until a live action
    // INSERT happened to arrive. Web is not exposed to this because its client
    // comes from a provider; mobile reads the module directly, and that is the
    // distinction this test exists to hold.
    //
    // So: `ctx` is deliberately null for the whole test. Hydration must still
    // happen, which is only true while the client is read from
    // `getSupabaseClient()` rather than from `ctx`.
    mocks.runtime = { ...mocks.runtime, ctx: null, viewerId: null };
    mocks.supabaseIn.mockImplementation(async () => ({
      data: [
        {
          id: "action-1",
          message_id: "server-1",
          user_id: "user-9",
          action_type: "reaction:+1",
          created_at: "2026-08-27T00:00:02.000Z",
        },
      ],
    }));

    const client = createClient(
      vi.fn(async () => ({
        data: [rawRow("server-1", "2026-08-27T00:00:00.000Z")],
        error: null,
      })),
    );

    const { result } = renderChannel(client);
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // The branch ran at all — with `ctx` null the whole time.
    expect(mocks.supabaseIn).toHaveBeenCalledWith("message_id", ["server-1"]);
    // And the reaction actually landed on the message, not just fetched.
    const message = result.current.messages.find((m) => m.id === "server-1");
    expect(message?.reactions["reaction:+1"]).toEqual(["user-9"]);
  });
});

describe("a deleted message in a loaded conversation (#4470)", () => {
  it("takes that message's push out of the tray, and nothing for a conversation without one", async () => {
    const client = createClient(
      vi.fn(async () => ({
        data: [
          rawRow("kept", "2026-08-27T00:00:00.000Z"),
          {
            ...rawRow("gone", "2026-08-27T00:00:01.000Z"),
            is_deleted: true,
          },
        ],
        error: null,
      })),
    );
    const { result } = renderChannel(client);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() =>
      expect(dismissDeletedMessagePushes).toHaveBeenCalledWith(
        new Set(["gone"]),
      ),
    );
    expect(dismissDeletedMessagePushes).toHaveBeenCalledTimes(1);
  });

  it("reads nothing when no message is deleted", async () => {
    const client = createClient(
      vi.fn(async () => ({
        data: [rawRow("kept", "2026-08-27T00:00:00.000Z")],
        error: null,
      })),
    );
    const { result } = renderChannel(client);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(dismissDeletedMessagePushes).not.toHaveBeenCalled();
  });
});

describe("before the viewer's ctx resolves", () => {
  // `ctx` is null until the viewer's `users.id` resolves, and every callback in
  // the hook guards on it. Nothing exercised that: with `ctx` installed
  // synchronously in `beforeEach`, `canSend` is true on the very first render,
  // so `waitFor(canSend)` resolves immediately and is a barrier rather than an
  // assertion. Deleting `!!ctx &&` from `canSend` — the guard documented as
  // "the composer must disable rather than no-op silently" — left the whole
  // suite green until this block existed.
  it("reports canSend false and refuses every write path", async () => {
    mocks.runtime = { ...mocks.runtime, ctx: null, viewerId: null };
    mocks.outboxRows = [{ clientId: "client-aaa" }];

    const { result } = renderChannel();

    expect(result.current.canSend).toBe(false);

    await act(async () => {
      await result.current.send("should not send");
      await result.current.retry("client-aaa");
      await result.current.discard("client-aaa");
    });

    expect(mocks.sendMessage).not.toHaveBeenCalled();
    expect(mocks.retryOutboxRow).not.toHaveBeenCalled();
    expect(mocks.discardOutboxRow).not.toHaveBeenCalled();
    // And the composer was not silently emptied by the refused send.
    expect(result.current.draft).toBe("");
  });

  it("does not subscribe to realtime without a ctx", async () => {
    // The attach effect returns early on `!ctx`, so a channel is never
    // installed for a viewer the manager could not identify.
    mocks.runtime = { ...mocks.runtime, ctx: null, viewerId: null };

    renderChannel();
    await act(async () => {
      await Promise.resolve();
    });

    expect(mocks.subscribe).not.toHaveBeenCalled();
  });
});

describe("retry / discard", () => {
  const rows = [
    { clientId: "client-aaa", id: "server-zzz", channelId: CHANNEL },
    { clientId: "client-bbb", id: "server-yyy", channelId: CHANNEL },
  ];

  it("looks the row up by client_message_id, not by server id", async () => {
    // Matching on the server id instead would miss every row that has not been
    // acknowledged yet — which is the entire population retry exists to serve.
    mocks.outboxRows = rows;

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.retry("client-bbb");
    });

    expect(mocks.retryOutboxRow).toHaveBeenCalledTimes(1);
    expect(mocks.retryOutboxRow.mock.calls[0]?.[1]).toEqual(rows[1]);
  });

  it("discards by client_message_id too", async () => {
    mocks.outboxRows = rows;

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.discard("client-aaa");
    });

    expect(mocks.discardOutboxRow).toHaveBeenCalledTimes(1);
    expect(mocks.discardOutboxRow.mock.calls[0]?.[1]).toEqual(rows[0]);
  });

  it("does nothing when the client id matches no queued row", async () => {
    mocks.outboxRows = rows;

    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.retry("client-not-here");
    });

    expect(mocks.retryOutboxRow).not.toHaveBeenCalled();
  });
});

describe("react()/unreact() failure surfacing (#999)", () => {
  // `reactAction`/`unreactAction` are mocked, so chat-core's own `onError` call
  // is not exercised here (that lives in chat-client.spec.ts) — this proves the
  // hook wires a working `onError` into the ctx it hands chat-core, and that
  // invoking it lands in `reactionError`, which is the half only this hook owns.
  function captureOnErrorAt(
    mock: { mock: { calls: unknown[][] } },
    index: number,
  ) {
    const call = index < 0 ? mock.mock.calls.at(index) : mock.mock.calls[index];
    const ctxArg = call?.[0] as
      | { onError?: (input: { title: string; description?: string }) => void }
      | undefined;
    return ctxArg?.onError;
  }

  function captureOnError(mock: { mock: { calls: unknown[][] } }) {
    return () => captureOnErrorAt(mock, -1);
  }

  it("starts null and reports a rejected react through onError", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    expect(result.current.reactionError).toBeNull();

    await act(async () => {
      await result.current.react("msg-1", "👍");
    });

    const onError = captureOnError(mocks.reactAction)();
    expect(onError).toBeTypeOf("function");
    act(() =>
      onError!({
        title: "Couldn't react",
        description: "Channel is read-only",
      }),
    );

    expect(result.current.reactionError).toBe("Channel is read-only");
  });

  it("falls back to the title when onError carries no description", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.unreact("msg-1", "👍");
    });

    const onError = captureOnError(mocks.unreactAction)();
    act(() => onError!({ title: "Couldn't remove reaction" }));

    expect(result.current.reactionError).toBe("Couldn't remove reaction");
  });

  it("clears via clearReactionError", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.react("msg-1", "👍");
    });
    const onError = captureOnError(mocks.reactAction)();
    act(() => onError!({ title: "Couldn't react", description: "nope" }));
    expect(result.current.reactionError).toBe("nope");

    act(() => result.current.clearReactionError());

    expect(result.current.reactionError).toBeNull();
  });

  it("clears the previous error the moment a new reaction is dispatched", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.react("msg-1", "👍");
    });
    const firstOnError = captureOnError(mocks.reactAction)();
    act(() => firstOnError!({ title: "Couldn't react", description: "first" }));
    expect(result.current.reactionError).toBe("first");

    await act(async () => {
      await result.current.react("msg-2", "🎉");
    });

    expect(result.current.reactionError).toBeNull();
  });

  it("clears on a channel switch, so it never leaks onto the next thread", async () => {
    const queryClient = newQueryClient();
    const client = createClient();
    const { result, rerender } = renderHook(
      ({ channelId }: { channelId: string }) => useChatChannel(channelId),
      {
        initialProps: { channelId: CHANNEL },
        wrapper: createWrapper(client, queryClient),
      },
    );
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.react("msg-1", "👍");
    });
    const onError = captureOnError(mocks.reactAction)();
    act(() => onError!({ title: "Couldn't react", description: "nope" }));
    expect(result.current.reactionError).toBe("nope");

    rerender({ channelId: "channel-2" });

    expect(result.current.reactionError).toBeNull();
  });

  it("ignores a stale react/unreact rejection that resolves after a channel switch", async () => {
    // The regression this generation guard exists for: channel A's request is
    // still in flight when the member switches to channel B, then A's request
    // rejects. Its `onError` must not paint a banner about A onto B's screen.
    const queryClient = newQueryClient();
    const client = createClient();
    const { result, rerender } = renderHook(
      ({ channelId }: { channelId: string }) => useChatChannel(channelId),
      {
        initialProps: { channelId: CHANNEL },
        wrapper: createWrapper(client, queryClient),
      },
    );
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.react("msg-1", "👍");
    });
    const staleOnError = captureOnErrorAt(mocks.reactAction, -1);

    rerender({ channelId: "channel-2" });
    expect(result.current.reactionError).toBeNull();

    // Channel A's request finally settles, after the switch.
    act(() =>
      staleOnError!({ title: "Couldn't react", description: "too late" }),
    );

    expect(result.current.reactionError).toBeNull();
  });

  it("ignores a stale rejection superseded by a later reaction on the same channel", async () => {
    // Companion regression: message 1's slow request rejects after message 2's
    // faster one already succeeded (or is itself pending) — the stale failure
    // must not overwrite state a newer action already owns.
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.react("msg-1", "👍");
    });
    const staleOnError = captureOnErrorAt(mocks.reactAction, -1);

    await act(async () => {
      await result.current.react("msg-2", "🎉");
    });
    expect(result.current.reactionError).toBeNull();

    // msg-1's request finally settles, after msg-2 already superseded it.
    act(() =>
      staleOnError!({ title: "Couldn't react", description: "too late" }),
    );

    expect(result.current.reactionError).toBeNull();
  });
});

describe("act() failure surfacing (#528/#999)", () => {
  // Mirrors the react()/unreact() suite above — `actWithErrorSink` is the
  // same generation-guarded pattern, kept as its own `actionError` state
  // (see the field doc in use-chat-channel.ts) so a failed vote can't
  // dismiss a failed reaction or vice versa.
  function captureOnError(mock: { mock: { calls: unknown[][] } }) {
    const call = mock.mock.calls.at(-1);
    const ctxArg = call?.[0] as
      | { onError?: (input: { title: string; description?: string }) => void }
      | undefined;
    return ctxArg?.onError;
  }

  it("dispatches through actOnCard with the given args, and starts actionError null", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    expect(result.current.actionError).toBeNull();

    await act(async () => {
      await result.current.act("msg-1", "vote", { option_id: "opt-1" });
    });

    expect(mocks.actOnCard).toHaveBeenCalledTimes(1);
    expect(mocks.actOnCard.mock.calls[0]?.[1]).toEqual({
      channelId: CHANNEL,
      messageId: "msg-1",
      actionType: "vote",
      payload: { option_id: "opt-1" },
    });
    expect(result.current.actionError).toBeNull();
  });

  it("reports a rejected action through onError into actionError, independent of reactionError", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.act("msg-1", "vote", { option_id: "opt-1" });
    });

    const onError = captureOnError(mocks.actOnCard);
    act(() =>
      onError!({
        title: "Couldn't record action",
        description: "Poll is closed",
      }),
    );

    expect(result.current.actionError).toBe("Poll is closed");
    expect(result.current.reactionError).toBeNull();
  });

  it("clears via clearActionError", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.act("msg-1", "vote", { option_id: "opt-1" });
    });
    const onError = captureOnError(mocks.actOnCard);
    act(() =>
      onError!({ title: "Couldn't record action", description: "nope" }),
    );
    expect(result.current.actionError).toBe("nope");

    act(() => result.current.clearActionError());

    expect(result.current.actionError).toBeNull();
  });

  it("clears on a channel switch, so it never leaks onto the next thread", async () => {
    const queryClient = newQueryClient();
    const client = createClient();
    const { result, rerender } = renderHook(
      ({ channelId }: { channelId: string }) => useChatChannel(channelId),
      {
        initialProps: { channelId: CHANNEL },
        wrapper: createWrapper(client, queryClient),
      },
    );
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.act("msg-1", "vote", { option_id: "opt-1" });
    });
    const onError = captureOnError(mocks.actOnCard);
    act(() =>
      onError!({ title: "Couldn't record action", description: "nope" }),
    );
    expect(result.current.actionError).toBe("nope");

    rerender({ channelId: "channel-2" });

    expect(result.current.actionError).toBeNull();
  });

  it("ignores a stale action rejection that resolves after a channel switch", async () => {
    const queryClient = newQueryClient();
    const client = createClient();
    const { result, rerender } = renderHook(
      ({ channelId }: { channelId: string }) => useChatChannel(channelId),
      {
        initialProps: { channelId: CHANNEL },
        wrapper: createWrapper(client, queryClient),
      },
    );
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.act("msg-1", "vote", { option_id: "opt-1" });
    });
    const staleOnError = captureOnError(mocks.actOnCard);

    rerender({ channelId: "channel-2" });
    expect(result.current.actionError).toBeNull();

    act(() =>
      staleOnError!({
        title: "Couldn't record action",
        description: "too late",
      }),
    );

    expect(result.current.actionError).toBeNull();
  });
});

describe("reply, edit and delete (#2775)", () => {
  it("sends a reply with its parent id", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      await result.current.send("answer", { replyToId: "m1" });
    });
    expect(mocks.sendMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ content: "answer", replyToId: "m1" }),
    );
  });

  it("reports whether the message was queued", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    let queued: boolean | undefined;
    await act(async () => {
      queued = await result.current.send("answer");
    });
    expect(queued).toBe(true);

    mocks.sendMessage.mockRejectedValueOnce(new Error("storage full"));
    await act(async () => {
      queued = await result.current.send("again");
    });
    expect(queued).toBe(false);

    await act(async () => {
      queued = await result.current.send("   ");
    });
    expect(queued).toBe(false);
  });

  it("sends an ordinary message with no reply target", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      await result.current.send("plain");
    });
    expect(mocks.sendMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ replyToId: null }),
    );
  });

  it("edits and deletes through chat-core for this channel", async () => {
    mocks.editMessage.mockResolvedValue(undefined);
    mocks.deleteMessage.mockResolvedValue(undefined);
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      await result.current.edit("m1", "fixed");
      await result.current.remove("m2");
    });
    expect(mocks.editMessage).toHaveBeenCalledWith(expect.anything(), {
      channelId: CHANNEL,
      messageId: "m1",
      content: "fixed",
    });
    expect(mocks.deleteMessage).toHaveBeenCalledWith(expect.anything(), {
      channelId: CHANNEL,
      messageId: "m2",
    });
  });

  it("rejects with the reason chat-core classified, since mobile has no toast", async () => {
    mocks.deleteMessage.mockImplementation(async (ctx: unknown) => {
      (
        ctx as {
          onError: (input: { title: string; description?: string }) => void;
        }
      ).onError({
        title: "Couldn't delete message",
        description: "You can only delete your own messages",
      });
      throw new Error("raw 403");
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await expect(result.current.remove("m2")).rejects.toThrow(
      "You can only delete your own messages",
    );
  });

  // #3921: the sheet's Flag row picks a flag, or takes it off with null.
  it("flags and unflags through chat-core for this channel", async () => {
    mocks.setMessageFlag.mockResolvedValue(undefined);
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      await result.current.flag("m1", "funny");
      await result.current.flag("m1", null);
    });
    expect(mocks.setMessageFlag).toHaveBeenNthCalledWith(1, expect.anything(), {
      channelId: CHANNEL,
      messageId: "m1",
      flag: "funny",
    });
    expect(mocks.setMessageFlag).toHaveBeenNthCalledWith(2, expect.anything(), {
      channelId: CHANNEL,
      messageId: "m1",
      flag: null,
    });
  });

  it("refuses to edit or delete without a runtime, rather than silently doing nothing", async () => {
    mocks.runtime.ctx = null;
    const { result } = renderChannel();
    await expect(result.current.edit("m1", "x")).rejects.toThrow();
    await expect(result.current.remove("m1")).rejects.toThrow();
    expect(mocks.editMessage).not.toHaveBeenCalled();
    expect(mocks.deleteMessage).not.toHaveBeenCalled();
  });
});

describe("older history (#2772)", () => {
  const BASE = Date.parse("2026-09-01T00:00:00.000Z");
  /** Row `n` was sent `n` seconds after `BASE`, so a higher number is newer. */
  const histRow = (n: number, channel = CHANNEL) =>
    ({
      ...rawRow(`${channel}-m${n}`, new Date(BASE + n * 1000).toISOString()),
      channel_id: channel,
    }) as RawChatMessage;
  const history = (from: number, to: number, channel = CHANNEL) =>
    Array.from({ length: to - from + 1 }, (_, i) => histRow(from + i, channel));

  /** The API's read over `server`: newest first, `before` strict, `limit` rows. */
  function serve(server: RawChatMessage[]) {
    return vi.fn(
      async (
        _path: string,
        init: { params: { query: { limit: number; before?: string } } },
      ) => {
        const { limit, before } = init.params.query;
        const cutoff = before ? Date.parse(before) : Infinity;
        const data = server
          .filter((r) => Date.parse(r.created_at) < cutoff)
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
          .slice(0, limit);
        return { data, error: null };
      },
    );
  }

  it("says there is nothing older once the first page came back short", async () => {
    const { result } = renderChannel(createClient(serve(history(1, 12))));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.hasOlder).toBe(false));
  });

  it("pages back to the start, in order, with a loading state on the way", async () => {
    const GET = serve(history(1, 120));
    const { result } = renderChannel(createClient(GET));
    await waitFor(() => expect(result.current.messages).toHaveLength(50));
    expect(result.current.hasOlder).toBe(true);

    const gate = deferred();
    const read = GET.getMockImplementation()!;
    GET.mockImplementationOnce(async (...args) => {
      await gate.promise;
      return read(...args);
    });
    let pending: Promise<string> | undefined;
    act(() => {
      pending = result.current.loadOlder();
    });
    await waitFor(() => expect(result.current.isLoadingOlder).toBe(true));

    gate.resolve();
    let outcome: string | undefined;
    await act(async () => {
      outcome = await pending;
    });

    expect(outcome).toBe("loaded");
    expect(result.current.isLoadingOlder).toBe(false);
    expect(result.current.messages.map((m) => m.id)).toEqual(
      history(1, 120).map((r) => r.id),
    );
    // That read came back short: the thread now holds the channel's first row.
    expect(result.current.hasOlder).toBe(false);
  });

  it("reports a failed read until the next attempt, which clears it", async () => {
    const GET = serve(history(1, 120));
    const { result } = renderChannel(createClient(GET));
    await waitFor(() => expect(result.current.messages).toHaveLength(50));

    GET.mockImplementationOnce(async () => ({
      data: undefined as never,
      error: new Error("offline") as never,
    }));
    await act(async () => {
      expect(await result.current.loadOlder()).toBe("error");
    });
    expect(result.current.olderError).toBe(true);
    expect(result.current.hasOlder).toBe(true);

    await act(async () => {
      expect(await result.current.loadOlder()).toBe("loaded");
    });
    expect(result.current.olderError).toBe(false);
  });

  /** The API's read over `server`, with `since` too: the rows after it. */
  function serveSince(server: RawChatMessage[]) {
    return vi.fn(
      async (
        _path: string,
        init: {
          params: { query: { limit: number; before?: string; since?: string } };
        },
      ) => {
        const { limit, before, since } = init.params.query;
        const cutoff = before ? Date.parse(before) : Infinity;
        const pivot = since ? server.find((r) => r.id === since) : undefined;
        const after = pivot ? Date.parse(pivot.created_at) : -Infinity;
        const data = server
          .filter((r) => {
            const at = Date.parse(r.created_at);
            return at < cutoff && at > after;
          })
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
          .slice(0, limit);
        return { data, error: null };
      },
    );
  }

  it("reads forward for a jump and keeps the older pages already loaded (#6993)", async () => {
    const server = history(1, 120);
    const GET = serveSince(server);
    const { result } = renderChannel(createClient(GET));
    await waitFor(() => expect(result.current.messages).toHaveLength(50));
    await act(async () => {
      await result.current.loadOlder();
    });
    expect(result.current.messages).toHaveLength(120);
    // Five arrive that this thread never heard of.
    server.push(...history(121, 125));
    let added: number | null = null;
    await act(async () => {
      added = await result.current.loadNewer();
    });
    expect(added).toBe(5);
    // The cache tells the hook a timer later, which can be after the read
    // settles.
    await waitFor(() =>
      expect(result.current.messages.map((m) => m.id)).toEqual(
        history(1, 125).map((r) => r.id),
      ),
    );
    expect(GET).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        params: expect.objectContaining({
          query: expect.objectContaining({ since: `${CHANNEL}-m120` }),
        }),
      }),
    );
  });

  it("says a failed forward read failed, and leaves the channel's own load alone (#6993)", async () => {
    const GET = serveSince(history(1, 120));
    const { result } = renderChannel(createClient(GET));
    await waitFor(() => expect(result.current.messages).toHaveLength(50));
    GET.mockImplementationOnce(async () => ({
      data: undefined as never,
      error: new Error("offline") as never,
    }));
    let added: number | null = 0;
    await act(async () => {
      added = await result.current.loadNewer();
    });
    expect(added).toBeNull();
    expect(result.current.loadError).toBeNull();
    expect(result.current.messages).toHaveLength(50);
  });

  it("keeps each channel's status its own when a read settles after a switch", async () => {
    const OTHER = "channel-2";
    const GET = vi.fn(
      async (
        path: string,
        init: {
          params: {
            path: { id: string };
            query: { limit: number; before?: string };
          };
        },
      ) => {
        const id = init.params.path.id;
        return serve(history(1, 120, id))(path, init);
      },
    );
    const queryClient = newQueryClient();
    const view = renderHook(({ id }: { id: string }) => useChatChannel(id), {
      wrapper: createWrapper(createClient(GET), queryClient),
      initialProps: { id: CHANNEL },
    });
    await waitFor(() => expect(view.result.current.messages).toHaveLength(50));

    const failing = deferred();
    GET.mockImplementationOnce(async () => {
      await failing.promise;
      throw new Error("offline");
    });
    let first: Promise<string> | undefined;
    act(() => {
      first = view.result.current.loadOlder();
    });

    view.rerender({ id: OTHER });
    await waitFor(() => expect(view.result.current.messages).toHaveLength(50));
    expect(view.result.current.isLoadingOlder).toBe(false);

    failing.resolve();
    await act(async () => {
      await first;
    });
    // The first channel's failure is its own; the thread on screen is clean.
    expect(view.result.current.olderError).toBe(false);
    view.rerender({ id: CHANNEL });
    expect(view.result.current.olderError).toBe(true);
  });
});

describe("reload after a failed first read", () => {
  it("reads the newest page again, and clears the error once it lands", async () => {
    const GET = vi
      .fn()
      .mockResolvedValueOnce({ data: undefined, error: new Error("offline") })
      .mockResolvedValue({
        data: [rawRow("server-1", "2026-08-27T00:00:00.000Z")],
        error: null,
      });
    const { result } = renderChannel(createClient(GET));
    await waitFor(() => expect(result.current.loadError).not.toBeNull());

    act(() => result.current.reload());

    await waitFor(() => expect(result.current.loadError).toBeNull());
    expect(result.current.messages.map((m) => m.id)).toEqual(["server-1"]);
    expect(GET).toHaveBeenCalledTimes(2);
  });
});

describe("staged photos", () => {
  const claim = (name: string) => ({
    storagePath: `chapters/c/chat/m/${name}`,
    filename: name,
    contentType: "image/jpeg",
    byteSize: 1000,
  });
  const newPhoto = (name: string, upload: () => Promise<unknown>) => ({
    previewUri: `file:///${name}`,
    width: 3,
    height: 4,
    upload: upload as never,
  });

  it("stages each photo at once as uploading, then ready with its claim", async () => {
    const gate = deferred<unknown>();
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    act(() => {
      result.current.addPhotos([newPhoto("a.jpg", () => gate.promise)]);
    });
    expect(result.current.photos).toMatchObject([
      { previewUri: "file:///a.jpg", status: "uploading" },
    ]);

    await act(async () => {
      gate.resolve({ status: "attached", attachment: claim("a.jpg") });
    });
    expect(result.current.photos).toMatchObject([
      { status: "ready", attachment: claim("a.jpg") },
    ]);
  });

  it("runs at most three uploads at once", async () => {
    const gates = Array.from({ length: 5 }, () => deferred<unknown>());
    const started: number[] = [];
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    act(() => {
      result.current.addPhotos(
        gates.map((gate, index) =>
          newPhoto(`${index}.jpg`, () => {
            started.push(index);
            return gate.promise;
          }),
        ),
      );
    });
    expect(started).toEqual([0, 1, 2]);
    await act(async () => {
      gates[0]!.resolve({ status: "attached", attachment: claim("0.jpg") });
    });
    expect(started).toEqual([0, 1, 2, 3]);
  });

  it("sends nothing while a photo still uploads: Send waits for it (#8179)", async () => {
    const gate = deferred<unknown>();
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => {
      result.current.addPhotos([newPhoto("a.jpg", () => gate.promise)]);
    });

    let queued = true;
    await act(async () => {
      queued = await result.current.send("formal pics");
    });
    expect(queued).toBe(false);
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    // Still in the composer, with the words, until it lands.
    expect(result.current.photos).toMatchObject([{ status: "uploading" }]);

    await act(async () => {
      gate.resolve({ status: "attached", attachment: claim("a.jpg") });
    });
    await act(async () => {
      queued = await result.current.send("formal pics");
    });
    expect(queued).toBe(true);
    const [, args] = mocks.sendMessage.mock.calls[0] as unknown as [
      unknown,
      { attachments: unknown },
    ];
    expect(args.attachments).toEqual([claim("a.jpg")]);
  });

  it("follows each photo's bytes for its ring, in steps, and fills it once in", async () => {
    let report!: (sent: number) => void;
    const gate = deferred<unknown>();
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => {
      result.current.addPhotos([
        newPhoto("a.jpg", ((onProgress: (sent: number) => void) => {
          report = onProgress;
          return gate.promise;
        }) as never),
      ]);
    });
    expect(result.current.photos[0]!.progress).toBe(0);
    act(() => report(0.5));
    expect(result.current.photos[0]!.progress).toBe(0.5);
    // Too small a step to draw again.
    act(() => report(0.51));
    expect(result.current.photos[0]!.progress).toBe(0.5);
    await act(async () => {
      gate.resolve({ status: "attached", attachment: claim("a.jpg") });
    });
    expect(result.current.photos[0]).toMatchObject({
      status: "ready",
      progress: 1,
    });
  });

  it("sends ready photos as plain claims", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      result.current.addPhotos([
        newPhoto("a.jpg", async () => ({
          status: "attached",
          attachment: claim("a.jpg"),
        })),
      ]);
    });
    await act(async () => {
      await result.current.send("");
    });
    const [, args] = mocks.sendMessage.mock.calls[0] as unknown as [
      unknown,
      { attachments: unknown },
    ];
    expect(args.attachments).toEqual([claim("a.jpg")]);
  });

  it("holds the send while a photo is marked failed; the composer says why (#8179)", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      result.current.addPhotos([
        newPhoto("a.jpg", async () => ({
          status: "refused",
          reason: "nope",
          retryable: false,
        })),
      ]);
    });
    expect(result.current.photos[0]).toMatchObject({
      status: "failed",
      reason: "nope",
    });
    let queued = true;
    await act(async () => {
      queued = await result.current.send("hi");
    });
    expect(queued).toBe(false);
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    // The shared composer model says it over the box, with Send grey.
    expect(result.current.sendError).toBeNull();
  });

  it("retries a failed photo with the same upload", async () => {
    let attempts = 0;
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      result.current.addPhotos([
        newPhoto("a.jpg", async () =>
          ++attempts === 1
            ? { status: "refused", reason: "nope", retryable: false }
            : { status: "attached", attachment: claim("a.jpg") },
        ),
      ]);
    });
    const key = result.current.photos[0]!.key;
    await act(async () => {
      result.current.retryPhoto(key);
    });
    expect(attempts).toBe(2);
    expect(result.current.photos[0]).toMatchObject({ status: "ready" });
  });

  it("never starts the upload of a photo removed while it waited its turn", async () => {
    const gates = Array.from({ length: 4 }, () => deferred<unknown>());
    const started: number[] = [];
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => {
      result.current.addPhotos(
        gates.map((gate, index) =>
          newPhoto(`${index}.jpg`, () => {
            started.push(index);
            return gate.promise;
          }),
        ),
      );
    });
    act(() => {
      result.current.removePhoto(result.current.photos[3]!.key);
    });
    await act(async () => {
      gates[0]!.resolve({ status: "attached", attachment: claim("0.jpg") });
    });
    expect(started).toEqual([0, 1, 2]);
  });

  it("puts the photos back with the words when the send couldn't be queued", async () => {
    mocks.sendMessage.mockRejectedValueOnce(new Error("storage full"));
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      result.current.addPhotos([
        newPhoto("a.jpg", async () => ({
          status: "attached",
          attachment: claim("a.jpg"),
        })),
      ]);
    });
    await act(async () => {
      await result.current.send("formal pics");
    });
    expect(result.current.draft).toBe("formal pics");
    expect(result.current.photos).toMatchObject([
      { status: "ready", attachment: claim("a.jpg") },
    ]);
  });

  it("keeps photos and their progress when the member leaves for another conversation and comes back (#8182)", async () => {
    let report!: (sent: number) => void;
    const gate = deferred<unknown>();
    const seen: { signal?: AbortSignal } = {};
    const first = renderChannel();
    await waitFor(() => expect(first.result.current.canSend).toBe(true));
    await act(async () => {
      first.result.current.addPhotos([
        newPhoto("a.jpg", async () => ({
          status: "attached",
          attachment: claim("a.jpg"),
        })),
        newPhoto("b.jpg", ((
          onProgress: (sent: number) => void,
          signal: AbortSignal,
        ) => {
          report = onProgress;
          seen.signal = signal;
          return gate.promise;
        }) as never),
      ]);
    });
    act(() => report(0.4));
    // Back: the channel screen unmounts, and another conversation opens.
    first.unmount();
    const other = renderHook(() => useChatChannel("channel-2"), {
      wrapper: createWrapper(createClient(), newQueryClient()),
    });
    expect(other.result.current.photos).toEqual([]);
    expect(seen.signal!.aborted).toBe(false);
    act(() => report(0.7));
    other.unmount();

    const back = renderChannel();
    expect(back.result.current.photos).toMatchObject([
      { previewUri: "file:///a.jpg", status: "ready" },
      { previewUri: "file:///b.jpg", status: "uploading", progress: 0.7 },
    ]);
    await act(async () => {
      gate.resolve({ status: "attached", attachment: claim("b.jpg") });
    });
    await waitFor(() => expect(back.result.current.canSend).toBe(true));
    await act(async () => {
      await back.result.current.send("");
    });
    expect(mocks.sendMessage.mock.calls[0]![1]).toMatchObject({
      attachments: [claim("a.jpg"), claim("b.jpg")],
    });
    expect(back.result.current.photos).toEqual([]);
  });
});

describe("sendPoll() (#3701)", () => {
  const poll = {
    content: "Who's driving?",
    payload: {
      question: "Who's driving?",
      options: [
        { id: "a", label: "Me" },
        { id: "b", label: "Not me" },
      ],
      closes_at: "2026-11-10T12:00:00.000Z",
    },
  };

  it("queues a poll card in this channel, and leaves the saved draft alone", async () => {
    mocks.sendMessage.mockImplementation(async () => ({}));
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.sendPoll(poll);
    });

    expect(outcome).toEqual({ ok: true });
    expect(mocks.sendMessage).toHaveBeenCalledTimes(1);
    expect(mocks.sendMessage.mock.calls[0]![1]).toEqual({
      channelId: CHANNEL,
      content: "Who's driving?",
      kind: "poll",
      payload: poll.payload,
      // The composer may hold a message the member is still writing.
      keepDraft: true,
    });
  });

  it("answers why when the outbox refused the card, rather than rejecting", async () => {
    mocks.sendMessage.mockImplementation(async () => {
      throw new Error("storage full");
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.sendPoll(poll);
    });

    expect(outcome).toEqual({
      ok: false,
      error: expect.any(String),
    });
  });

  it("refuses, without sending, before the viewer's runtime resolves", async () => {
    mocks.runtime.ctx = null;
    const { result } = renderChannel();

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.sendPoll(poll);
    });

    expect(outcome).toEqual({
      ok: false,
      error: SIGNED_OUT_POST_COPY,
    });
    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });

  it("passes on a posted-but-not-saved warning, for the sheet's host to show", async () => {
    mocks.sendMessage.mockImplementation(async () => ({
      warning: "Posted, but not saved on this phone.",
    }));
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.sendPoll(poll);
    });

    expect(outcome).toEqual({
      ok: true,
      warning: "Posted, but not saved on this phone.",
    });
  });
});

describe("postTask() / linkTask() from the + sheet (#3865, #5772)", () => {
  const task = {
    title: "Sweep the porch",
    assignee_id: "user-1",
    due_date: "2026-11-12",
  };
  it("links a task into this channel", async () => {
    dispatchMocks.linkTask.mockResolvedValue({ ok: true });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      await result.current.linkTask({ id: "t1", title: "Fix the door" });
    });
    expect(dispatchMocks.linkTask).toHaveBeenCalledWith(
      mocks.runtime.ctx,
      CHANNEL,
      { id: "t1", title: "Fix the door" },
    );
  });

  it("posts into this channel, and refreshes the board", async () => {
    dispatchMocks.postTask.mockResolvedValue({
      ok: true,
      unconfirmed: true,
      warning: "Couldn't confirm.",
    });
    const { result, queryClient } = renderChannel();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      await result.current.postTask(task);
    });

    expect(dispatchMocks.postTask).toHaveBeenCalledWith(
      mocks.runtime.ctx,
      CHANNEL,
      task,
    );
    // A lost answer refreshes too: the entry may exist.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: taskKeys.all });
  });

  it("refreshes nothing after a refusal", async () => {
    dispatchMocks.postTask.mockResolvedValue({ ok: false, error: "nope" });
    const { result, queryClient } = renderChannel();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    await waitFor(() => expect(result.current.canSend).toBe(true));
    await act(async () => {
      await result.current.postTask(task);
    });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: taskKeys.all });
  });

  it("says signed out, without posting, with no runtime", async () => {
    mocks.runtime.ctx = null;
    const { result } = renderChannel();
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.postTask(task);
    });
    expect(outcome).toEqual({ ok: false, error: SIGNED_OUT_POST_COPY });
    expect(dispatchMocks.postTask).not.toHaveBeenCalled();
  });
});

describe("setPinned() (#3723)", () => {
  it("pins through chat-core, then refetches the channel's pin list", async () => {
    mocks.setMessagePinned.mockImplementation(async () => undefined);
    const { result, queryClient } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      await result.current.setPinned("msg-1", true);
    });

    expect(mocks.setMessagePinned).toHaveBeenCalledWith(expect.anything(), {
      channelId: CHANNEL,
      messageId: "msg-1",
      pinned: true,
    });
    // `usePinnedMessages`' key.
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["channels", CHANNEL, "pins"],
    });
  });

  it("rejects with unpin wording when an unpin fails", async () => {
    mocks.setMessagePinned.mockImplementation(async () => {
      throw new Error("network");
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await expect(result.current.setPinned("msg-1", false)).rejects.toThrow(
      /unpin/i,
    );
  });
});

describe("the draft held by the debounce (#6641)", () => {
  it("is written when the screen goes, not dropped", async () => {
    // Typing and swiping back to the list inside the 400ms debounce used to
    // cancel the write, so those keystrokes were gone when the swipe forward
    // brought the channel back.
    const { result, unmount } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("half a thou");
    });
    expect(mocks.draftSave).not.toHaveBeenCalled();
    unmount();

    expect(mocks.draftSave).toHaveBeenCalledTimes(1);
    expect(mocks.draftSave).toHaveBeenCalledWith(
      CHANNEL,
      "half a thou",
      NO_DRAFT_PICKS,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_OVERSHOOT_MS);
    });
    expect(mocks.draftSave).toHaveBeenCalledTimes(1);
  });

  it("writes nothing more on leaving once the debounce has written it", async () => {
    const { result, unmount } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("saved already");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_OVERSHOOT_MS);
    });
    expect(mocks.draftSave).toHaveBeenCalledTimes(1);
    unmount();
    expect(mocks.draftSave).toHaveBeenCalledTimes(1);
  });

  it("writes nothing on leaving after a send cleared it", async () => {
    const { result, unmount } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("sent");
    });
    await act(async () => {
      await result.current.send("sent");
    });
    unmount();
    expect(mocks.draftSave).not.toHaveBeenCalled();
  });
});

describe("the picks in a draft (#6844)", () => {
  const PICKS: DraftPicks = {
    people: [{ user_id: "u-riley", label: "Riley Park" }],
    links: [{ kind: "task" as const, id: "task-1", label: "+Book the venue" }],
  };

  it("come back with the draft's words when the channel opens", async () => {
    mocks.draftLoad.mockImplementation(async () => "see +Book the venue");
    mocks.draftPicks.set(CHANNEL, PICKS);

    const { result } = renderChannel();

    await waitFor(() =>
      expect(result.current.draft).toBe("see +Book the venue"),
    );
    expect(result.current.draftPicks).toEqual(PICKS);
  });

  it("are written in the same save as the words", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("see +Book the venue ");
      result.current.setDraftPicks(() => PICKS);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRAFT_DEBOUNCE_OVERSHOOT_MS);
    });

    expect(mocks.draftSave).toHaveBeenCalledTimes(1);
    expect(mocks.draftSave).toHaveBeenCalledWith(
      CHANNEL,
      "see +Book the venue ",
      PICKS,
    );
  });

  it("are written when the screen goes inside the debounce", async () => {
    const { result, unmount } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    vi.useFakeTimers();

    act(() => {
      result.current.setDraft("+Book the venue");
      result.current.setDraftPicks(() => PICKS);
    });
    unmount();

    expect(mocks.draftSave).toHaveBeenCalledWith(
      CHANNEL,
      "+Book the venue",
      PICKS,
    );
  });

  it("go with the words when the send is queued", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => {
      result.current.setDraft("+Book the venue");
      result.current.setDraftPicks(() => PICKS);
    });

    await act(async () => {
      await result.current.send("a token", { restoreText: "+Book the venue" });
    });

    expect(result.current.draft).toBe("");
    expect(result.current.draftPicks).toBe(NO_DRAFT_PICKS);
    expect(mocks.draftClear).toHaveBeenCalledWith(CHANNEL);
  });

  it("come back with the words when the send couldn't be queued", async () => {
    mocks.sendMessage.mockImplementation(async () => {
      throw new Error("storage full");
    });
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => {
      result.current.setDraft("+Book the venue");
      result.current.setDraftPicks(() => PICKS);
    });

    await act(async () => {
      await result.current.send("a token", { restoreText: "+Book the venue" });
    });

    expect(result.current.draft).toBe("+Book the venue");
    expect(result.current.draftPicks).toEqual(PICKS);
  });

  it("are spent when the draft is emptied another way than a send", async () => {
    // A schedule, or a question for Frapp, empties the draft with
    // `setDraft("")`. A pick left behind would link the same words typed by
    // hand in the next message, and be stored beside them.
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => {
      result.current.setDraft("+Book the venue");
      result.current.setDraftPicks(() => PICKS);
    });

    act(() => result.current.setDraft(""));
    expect(result.current.draftPicks).toBe(NO_DRAFT_PICKS);

    act(() => result.current.setDraft("+Book the venue"));
    expect(result.current.draftPicks).toBe(NO_DRAFT_PICKS);
  });

  it("go back in with the words a refused schedule puts back on screen", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => result.current.setDraft(""));

    act(() => result.current.setDraft("+Book the venue", PICKS));

    expect(result.current.draft).toBe("+Book the venue");
    expect(result.current.draftPicks).toEqual(PICKS);
  });

  it("stay as they are while the member types on", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));
    act(() => {
      result.current.setDraft("+Book the venue");
      result.current.setDraftPicks(() => PICKS);
    });

    act(() => result.current.setDraft("+Book the venue by Friday"));

    expect(result.current.draftPicks).toEqual(PICKS);
  });

  it("puts a refused schedule's picks back with its words", async () => {
    const { result } = renderChannel();
    await waitFor(() => expect(result.current.canSend).toBe(true));

    await act(async () => {
      result.current.restoreDraftFor(
        "channel-elsewhere",
        "+Book the venue",
        PICKS,
      );
    });

    await waitFor(() =>
      expect(mocks.draftSave).toHaveBeenCalledWith(
        "channel-elsewhere",
        "+Book the venue",
        PICKS,
      ),
    );
  });
});

describe("a channel a tapped notification opened (#8982)", () => {
  const open = (rows: RawChatMessage[]) => ({
    data: { messages: rows, actions: [] },
  });
  /** Taps, then draws the channel while the tap's read is still out. */
  function tapThenOpen(
    kept: RawChatMessage[] | null,
    page: RawChatMessage[] = [],
  ) {
    const queryClient = newQueryClient();
    if (kept) {
      queryClient.setQueryData(
        chatMessagesKey(CHANNEL),
        mergeServerRows(emptyCache(), kept),
        { updatedAt: Date.now() - 2 * 60 * 60_000 },
      );
    }
    const answer = deferred<unknown>();
    const GET = vi.fn((route: string) =>
      route === "/v1/channels/{id}/open"
        ? answer.promise
        : Promise.resolve({ data: page, error: null }),
    );
    const client = createClient(GET);
    readTappedChat(queryClient, client as never, {
      channelId: CHANNEL,
      threadRootId: null,
      messageId: "tapped",
    });
    const { result } = renderHook(() => useChatChannel(CHANNEL), {
      wrapper: createWrapper(client, queryClient),
    });
    const reads = () =>
      GET.mock.calls
        .map(([route]) => route)
        .filter((route) => /messages$|open$/.test(route));
    return { result, answer, reads };
  }

  it.each([
    ["with nothing kept", null],
    [
      "over a copy kept from hours ago",
      [rawRow("kept", "2026-12-23T18:00:00Z")],
    ],
  ])(
    "joins the tap's read, %s, and sends none of its own",
    async (_when, kept) => {
      const { result, answer, reads } = tapThenOpen(kept);
      expect(result.current.isReadingNewest).toBe(true);
      await act(async () => {
        answer.resolve(open([rawRow("tapped", "2026-12-24T03:00:00Z")]));
        await answer.promise;
      });
      await waitFor(() =>
        expect(result.current.messages.at(-1)?.id).toBe("tapped"),
      );
      expect(result.current.isReadingNewest).toBe(false);
      expect(result.current.isCatchingUp).toBe(false);
      expect(reads()).toEqual(["/v1/channels/{id}/open"]);
    },
  );

  // What a jump to the tapped message waits for, but not through retries.
  it("stops saying its newest page is being read once that read has failed, its retry still to come", async () => {
    const queryClient = newQueryClient();
    queryClient.setDefaultOptions({
      queries: { retry: 1, retryDelay: 60_000 },
    });
    const first = deferred<unknown>();
    const { result } = renderHook(() => useChatChannel(CHANNEL), {
      wrapper: createWrapper(
        createClient(vi.fn(() => first.promise)),
        queryClient,
      ),
    });
    await waitFor(() => expect(result.current.isReadingNewest).toBe(true));
    await act(async () => first.reject(new TypeError("Failed to fetch")));
    await waitFor(() => expect(result.current.isReadingNewest).toBe(false));
    expect(result.current.isReloading).toBe(true);
    queryClient.clear();
  });

  // The open reads more than the page, so it can fail where the page would not.
  it("shows the messages when the open it joined fails, by the page's own route", async () => {
    const { result, answer, reads } = tapThenOpen(null, [
      rawRow("tapped", "2026-12-24T03:00:00Z"),
    ]);
    await act(async () => {
      answer.resolve({ error: { statusCode: 500, message: "no" } });
      await answer.promise;
    });
    await waitFor(() =>
      expect(result.current.messages.map((each) => each.id)).toEqual([
        "tapped",
      ]),
    );
    expect(result.current.loadError).toBeNull();
    expect(reads()).toEqual([
      "/v1/channels/{id}/open",
      "/v1/channels/{id}/messages",
    ]);
  });
});

describe("a channel kept from an earlier visit (FRAPP-MOBILE-2C)", () => {
  function keptFor(ageMs: number) {
    const queryClient = newQueryClient();
    queryClient.setQueryData(
      chatMessagesKey(CHANNEL),
      upsertOptimistic(emptyCache(), {
        id: "kept-1",
        channel_id: CHANNEL,
        sender_id: "user-1",
        content: "kept",
        created_at: "2026-12-19T18:00:00.000Z",
      } as never),
      { updatedAt: Date.now() - ageMs },
    );
    const GET = vi.fn(async () => ({ data: [], error: null }));
    const { result } = renderHook(() => useChatChannel(CHANNEL), {
      wrapper: createWrapper(createClient(GET), queryClient),
    });
    const messageReads = () =>
      GET.mock.calls.filter((call) =>
        String((call as unknown[])[0]).includes("messages"),
      ).length;
    return { result, messageReads };
  }

  it("is read again behind its rows once it is older than half an hour", async () => {
    const { messageReads } = keptFor(2 * 60 * 60_000);
    await waitFor(() => expect(messageReads()).toBe(1));
  });

  it("is not read again when it was kept a moment ago", async () => {
    const { result, messageReads } = keptFor(60_000);
    await waitFor(() => expect(result.current.canSend).toBe(true));
    expect(messageReads()).toBe(0);
  });
});
