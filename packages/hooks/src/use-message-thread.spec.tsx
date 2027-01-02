import type { ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheFromPage, writeConversationCache } from "@repo/chat-core/cache";
import {
  chatThreadRepliesKey,
  type RawChatMessage,
} from "@repo/chat-core/types";

/**
 * `useMessageThread` (#3785, tests from #4034): the open thread's listener,
 * its gap reads after a reconnect and while polling, and the follow it shows
 * after a reply. The transport (`chatRealtime`) and the thread's reads and
 * writes (`@repo/chat-core/threads`, tested in `threads.spec.ts`) are
 * stubbed; what is under test is when this hook calls them. Both apps run on
 * it (#8783), so this holds what each app's own copy of this spec held.
 */

type Status = "live" | "reconnecting" | "polling" | "offline";

const mocks = vi.hoisted(() => {
  const statusListeners = new Set<(status: Status) => void>();
  const unsubscribeReply = vi.fn();
  let replyListener:
    ((row: unknown, event: "INSERT" | "UPDATE") => void) | null = null;
  const phone = { closed: false };
  return {
    statusListeners,
    unsubscribeReply,
    phone,
    emit(status: Status) {
      for (const listener of [...statusListeners]) listener(status);
    },
    deliver(row: unknown, event: "INSERT" | "UPDATE") {
      replyListener?.(row, event);
    },
    onThreadReply: vi.fn(
      (
        _: string,
        listener: (row: unknown, event: "INSERT" | "UPDATE") => void,
      ) => {
        replyListener = listener;
        return () => {
          replyListener = null;
          unsubscribeReply();
        };
      },
    ),
    fetchThread: vi.fn(),
    loadThreadReplies: vi.fn(),
    backfillThreadReplies: vi.fn(),
    sendThreadReply: vi.fn(),
    discardThreadReply: vi.fn(),
    markThreadRead: vi.fn(async () => undefined),
    applyThreadRealtimeRow: vi.fn(),
    setThreadFollow: vi.fn(),
    getTypingUsers: vi.fn(),
    emitTyping: vi.fn(),
    hideChannel: vi.fn(),
    showChannel: vi.fn<(channelId: string) => () => void>(),
  };
});

const API = vi.hoisted(() => ({}));
vi.mock("./use-frapp-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-frapp-client")>()),
  useFrappClient: () => API,
}));

// The client reactions are read with; the reads themselves are stubbed.
const SUPABASE = { from: () => undefined } as unknown as ThreadActionsClient;

vi.mock("@repo/chat-core/realtime-manager", () => ({
  NO_TYPING_USERS: Object.freeze([]),
  // Short, so the polling case runs on real timers.
  POLL_INTERVAL_MS: 30,
  chatRealtime: {
    subscribeStatus: (listener: (status: Status) => void) => {
      mocks.statusListeners.add(listener);
      return () => mocks.statusListeners.delete(listener);
    },
    isPaused: () => mocks.phone.closed,
    onThreadReply: mocks.onThreadReply,
    getTypingUsers: mocks.getTypingUsers,
    emitTyping: mocks.emitTyping,
    showChannel: mocks.showChannel,
  },
}));

vi.mock("@repo/chat-core/threads", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@repo/chat-core/threads")>();
  return {
    ...actual,
    fetchThread: mocks.fetchThread,
    loadThreadReplies: mocks.loadThreadReplies,
    backfillThreadReplies: mocks.backfillThreadReplies,
    sendThreadReply: mocks.sendThreadReply,
    discardThreadReply: mocks.discardThreadReply,
    markThreadRead: mocks.markThreadRead,
    applyThreadRealtimeRow: mocks.applyThreadRealtimeRow,
    setThreadFollow: mocks.setThreadFollow,
  };
});

import { memberThreadKeys } from "./member-threads";
import { readThreadAhead, type ThreadActionsClient } from "./thread-reads";
import { useMessageThread } from "./use-message-thread";

const ROOT: RawChatMessage = {
  id: "root",
  channel_id: "c1",
  sender_id: "paul",
  kind: "text",
  content: "Who's driving?",
  created_at: "2026-11-10T12:00:00.000Z",
} as RawChatMessage;

const NOBODY: readonly string[] = Object.freeze([]);
let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

function open(viewerId: string | null = "me") {
  return renderHook(
    () => useMessageThread("c1", "root", viewerId, SUPABASE, true),
    { wrapper },
  );
}

const REPLIES = chatThreadRepliesKey("c1", "root");
const reply = (id: string, minute: string): RawChatMessage => ({
  ...ROOT,
  id,
  client_message_id: `c-${id}`,
  thread_root_id: "root",
  created_at: `2026-11-10T12:${minute}:00.000Z`,
});
/** Replies the thread already holds, oldest first. */
function hold(...rows: RawChatMessage[]) {
  writeConversationCache(queryClient, REPLIES, () => cacheFromPage(rows, []));
}
/** The next page of replies read, as chat-core lands it. */
function nextPage(hasMore: boolean, ...rows: RawChatMessage[]) {
  mocks.loadThreadReplies.mockImplementationOnce(async () => {
    hold(...rows);
    return { hasMore };
  });
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  mocks.statusListeners.clear();
  mocks.phone.closed = false;
  mocks.getTypingUsers.mockReturnValue(NOBODY);
  mocks.fetchThread.mockResolvedValue({
    root: ROOT,
    follow_state: null,
    last_read_at: null,
  });
  mocks.loadThreadReplies.mockResolvedValue({ hasMore: false });
  mocks.backfillThreadReplies.mockResolvedValue(undefined);
  mocks.sendThreadReply.mockResolvedValue({ error: null });
});

afterEach(() => {
  // Unmounted first: a hook still open over a cleared cache reads again, into
  // the next test.
  cleanup();
  queryClient.clear();
  vi.clearAllMocks();
});

describe("useMessageThread", () => {
  it("takes live rows into the thread's cache, and lets go on unmount", async () => {
    const { unmount } = open();
    await waitFor(() => expect(mocks.loadThreadReplies).toHaveBeenCalled());
    expect(mocks.onThreadReply).toHaveBeenCalledWith(
      "c1",
      expect.any(Function),
    );

    const reply = { ...ROOT, id: "r1", thread_root_id: "root" };
    mocks.deliver(reply, "INSERT");
    expect(mocks.applyThreadRealtimeRow).toHaveBeenCalledWith(
      queryClient,
      "c1",
      "root",
      reply,
      "INSERT",
    );

    unmount();
    expect(mocks.unsubscribeReply).toHaveBeenCalledTimes(1);
    // No status listener of the hook's outlives it either.
    expect(mocks.statusListeners.size).toBe(0);
  });

  it("reads the gap once the connection comes back", async () => {
    nextPage(false, reply("r1", "05"));
    open();
    await waitFor(() =>
      expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(1),
    );
    expect(mocks.backfillThreadReplies).not.toHaveBeenCalled();

    act(() => mocks.emit("reconnecting"));
    // Not while it is still down.
    expect(mocks.backfillThreadReplies).not.toHaveBeenCalled();
    act(() => mocks.emit("live"));
    await waitFor(() =>
      expect(mocks.backfillThreadReplies).toHaveBeenCalledWith(
        queryClient,
        expect.anything(),
        "c1",
        "root",
        // Reactions are read with the replies, under the member's session.
        SUPABASE,
      ),
    );
    // The first page isn't read again: only the gap after the newest reply.
    expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(1);
  });

  it("re-reads the gap on the polling beat, and stops when live again", async () => {
    nextPage(false, reply("r1", "05"));
    open();
    await waitFor(() =>
      expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(1),
    );

    act(() => mocks.emit("polling"));
    await waitFor(() =>
      expect(
        mocks.backfillThreadReplies.mock.calls.length,
      ).toBeGreaterThanOrEqual(2),
    );

    const beforeLive = mocks.backfillThreadReplies.mock.calls.length;
    act(() => mocks.emit("live"));
    // Going live reads the gap once more, then the beat stops. Wait for that
    // read itself, not a fixed time a loaded runner can outlast, so the count
    // is taken after it.
    await waitFor(() =>
      expect(mocks.backfillThreadReplies.mock.calls.length).toBeGreaterThan(
        beforeLive,
      ),
    );
    const settled = mocks.backfillThreadReplies.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(mocks.backfillThreadReplies.mock.calls.length).toBe(settled);
  });

  it("shows the thread followed after the viewer's reply lands", async () => {
    const { result } = open();
    await waitFor(() => expect(result.current.root).not.toBeNull());
    expect(result.current.followState).toBeNull();

    await act(async () => {
      await result.current.send("I can drive");
    });
    expect(mocks.sendThreadReply).toHaveBeenCalledWith(
      queryClient,
      expect.anything(),
      expect.objectContaining({
        channelId: "c1",
        rootId: "root",
        senderId: "me",
        content: "I can drive",
      }),
    );
    // The patch reaches the hook on React Query's next notify.
    await waitFor(() => expect(result.current.followState).toBe("following"));
  });

  it("forwards attachments to sendThreadReply and delegates Retry and Discard to chat-core", async () => {
    const key = ["chat", "c1", "thread", "root", "replies"];
    writeConversationCache(queryClient, key, () =>
      cacheFromPage(
        [
          {
            ...ROOT,
            id: "r-att",
            client_message_id: "c-att",
            content: "",
            thread_root_id: "root",
          } as RawChatMessage,
        ],
        [],
      ),
    );
    const attachments = [
      {
        storagePath: "chapters/c1/shot.jpg",
        filename: "shot.jpg",
        contentType: "image/jpeg",
        byteSize: 1200,
      },
    ];
    mocks.sendThreadReply.mockResolvedValueOnce({ error: "Offline" });
    const { result } = open();
    await waitFor(() => expect(result.current.messages).toHaveLength(1));

    await act(async () => {
      await result.current.send(
        "",
        "c-att",
        undefined,
        undefined,
        undefined,
        attachments,
      );
    });
    expect(mocks.sendThreadReply).toHaveBeenCalledWith(
      queryClient,
      expect.anything(),
      expect.objectContaining({
        clientMessageId: "c-att",
        attachments,
      }),
    );

    mocks.sendThreadReply.mockClear();
    mocks.sendThreadReply.mockResolvedValueOnce({ error: null });
    await act(async () => {
      await result.current.retry("c-att");
    });
    // Retry delegates to chat-core with the same clientMessageId so chat-core
    // re-attaches the held claims without duplicating state in the hook.
    expect(mocks.sendThreadReply).toHaveBeenCalledWith(
      queryClient,
      expect.anything(),
      expect.objectContaining({
        clientMessageId: "c-att",
      }),
    );

    act(() => {
      result.current.discard("c-att");
    });
    expect(mocks.discardThreadReply).toHaveBeenCalledWith(
      queryClient,
      "c1",
      "root",
      "c-att",
    );
  });

  it("leaves the follow alone when the reply fails, or the viewer chose one", async () => {
    mocks.sendThreadReply.mockResolvedValueOnce({ error: "Network" });
    const { result } = open();
    await waitFor(() => expect(result.current.root).not.toBeNull());
    await act(async () => {
      await result.current.send("lost");
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(result.current.followState).toBeNull();

    mocks.fetchThread.mockResolvedValue({
      root: ROOT,
      follow_state: "muted",
      last_read_at: null,
    });
    const muted = open();
    await waitFor(() => expect(muted.result.current.followState).toBe("muted"));
    await act(async () => {
      await muted.result.current.send("still muted");
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(muted.result.current.followState).toBe("muted");
  });

  it("retries a failed reply under its client id", async () => {
    const { result } = open();
    await waitFor(() => expect(result.current.root).not.toBeNull());
    act(() => {
      queryClient.setQueryData(["chat", "c1", "thread", "root", "replies"], {
        byId: {
          "client-1": {
            ...ROOT,
            id: "client-1",
            client_message_id: "client-1",
            content: "try again",
            _status: "failed",
          },
        },
        order: ["client-1"],
        actionIndex: {},
      });
    });
    await waitFor(() => expect(result.current.messages).toHaveLength(1));
    await act(async () => {
      await result.current.retry("client-1");
    });
    expect(mocks.sendThreadReply).toHaveBeenCalledWith(
      queryClient,
      expect.anything(),
      expect.objectContaining({
        channelId: "c1",
        rootId: "root",
        content: "try again",
        clientMessageId: "client-1",
      }),
    );

    // A row the thread doesn't hold sends nothing.
    mocks.sendThreadReply.mockClear();
    await expect(result.current.retry("c-missing")).resolves.toEqual({
      error: null,
    });
    expect(mocks.sendThreadReply).not.toHaveBeenCalled();
  });

  it("sends a reply's @ picks and delegates Retry after a remount to chat-core's hold (#6532)", async () => {
    const pick = { user_id: "u-alice", label: "Alice Chen" };
    mocks.sendThreadReply.mockResolvedValueOnce({ error: "Network" });
    const { result, unmount } = open();
    await waitFor(() => expect(result.current.root).not.toBeNull());
    await act(async () => {
      await result.current.send("@Alice Chen drive?", "c-pick-1", [pick]);
    });
    const first = mocks.sendThreadReply.mock.calls.at(-1)![2] as {
      clientMessageId: string;
      mentionPicks: unknown;
    };
    expect(first.clientMessageId).toBe("c-pick-1");
    expect(first.mentionPicks).toEqual([pick]);
    // The failed row stays in the cache; chat-core holds its picks by its id.
    act(() => {
      queryClient.setQueryData(["chat", "c1", "thread", "root", "replies"], {
        byId: {
          "c-pick-1": {
            ...ROOT,
            id: "c-pick-1",
            client_message_id: "c-pick-1",
            content: "@Alice Chen drive?",
            _status: "failed",
          },
        },
        order: ["c-pick-1"],
        actionIndex: {},
      });
    });
    // The panel remounting (closed and reopened, or moved) is a new hook,
    // and Retry passes the failed row's clientMessageId to chat-core.
    unmount();
    const reopened = open();
    await waitFor(() =>
      expect(reopened.result.current.messages).toHaveLength(1),
    );
    await act(async () => {
      await reopened.result.current.retry("c-pick-1");
    });
    expect(mocks.sendThreadReply).toHaveBeenLastCalledWith(
      queryClient,
      expect.anything(),
      expect.objectContaining({
        clientMessageId: "c-pick-1",
        content: "@Alice Chen drive?",
      }),
    );
  });
});

describe("useMessageThread's parent", () => {
  it("folds the parent's reactions into it", async () => {
    mocks.fetchThread.mockResolvedValue({
      root: ROOT,
      follow_state: null,
      last_read_at: null,
      root_actions: [
        {
          id: "act-1",
          message_id: "root",
          user_id: "shawn",
          action_type: "reaction:👍",
          payload: {},
          created_at: "2026-11-10T12:01:00.000Z",
        },
      ],
    });
    const { result } = open();
    await waitFor(() => expect(result.current.root).not.toBeNull());
    expect(mocks.fetchThread).toHaveBeenCalledWith(
      expect.anything(),
      "c1",
      "root",
      SUPABASE,
    );
    expect(result.current.root!.reactions).toEqual({
      "reaction:👍": ["shawn"],
    });
  });

  it("reads the replies' reactions with the app's client too (#4297)", async () => {
    open();
    // Without it chat-core reads no actions, and every reply opened bare.
    await waitFor(() =>
      expect(mocks.loadThreadReplies).toHaveBeenCalledWith(
        queryClient,
        API,
        "c1",
        "root",
        undefined,
        SUPABASE,
      ),
    );
  });
});

describe("useMessageThread reopened over a held cache (#4034)", () => {
  it.each([true, false])(
    "settles whether older replies remain (%s) with one read",
    async (hasMore) => {
      // A thread opened before, its replies still cached.
      queryClient.setQueryData(["chat", "c1", "thread", "root", "replies"], {
        byId: {
          r1: {
            ...ROOT,
            id: "r1",
            client_message_id: "c-r1",
            thread_root_id: "root",
            created_at: "2026-11-10T12:05:00.000Z",
            _status: "confirmed",
            reactions: {},
            actions: [],
          },
        },
        order: ["r1"],
        actionIndex: {},
      });
      mocks.loadThreadReplies.mockResolvedValue({ hasMore });

      const { result } = open();

      await waitFor(() =>
        expect(mocks.loadThreadReplies).toHaveBeenCalledWith(
          queryClient,
          expect.anything(),
          "c1",
          "root",
          "2026-11-10T12:05:00.000Z",
          SUPABASE,
        ),
      );
      expect(mocks.backfillThreadReplies).toHaveBeenCalled();
      expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
      expect(result.current.hasOlder).toBe(hasMore);
    },
  );

  it("re-reads the parent and the replies once polling ends", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    open();
    await waitFor(() => expect(mocks.fetchThread).toHaveBeenCalled());
    act(() => mocks.emit("polling"));
    act(() => mocks.emit("live"));
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["chat", "c1", "thread", "root"],
      exact: true,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: chatThreadRepliesKey("c1", "root"),
      exact: true,
    });
  });

  it("says how the channel is connected, for the app's one pill", async () => {
    const { result } = open();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.connection).toBe("live");
    act(() => mocks.emit("reconnecting"));
    expect(result.current.connection).toBe("reconnecting");
  });

  it("re-reads the parent too once the connection comes back", async () => {
    open();
    await waitFor(() => expect(mocks.fetchThread).toHaveBeenCalledTimes(1));
    act(() => mocks.emit("reconnecting"));
    act(() => mocks.emit("live"));
    await waitFor(() => expect(mocks.fetchThread).toHaveBeenCalledTimes(2));
  });
});

describe("useMessageThread over a reply that made its cache (#7421)", () => {
  const KEY = ["chat", "c1", "thread", "root", "replies"];
  const LIVE: RawChatMessage = {
    ...ROOT,
    id: "r9",
    client_message_id: "c-r9",
    thread_root_id: "root",
    created_at: "2026-11-10T13:00:00.000Z",
  };
  /** A live reply landing where no replies are held, as chat-core writes it. */
  function liveReplyMakesCache() {
    writeConversationCache(queryClient, KEY, () => cacheFromPage([LIVE], []));
  }
  const olderThanLive = () =>
    mocks.loadThreadReplies.mock.calls.some(
      (call) => call[4] === LIVE.created_at,
    );

  it("reads the replies before it after the first read failed", async () => {
    mocks.loadThreadReplies.mockRejectedValueOnce(new Error("offline"));
    const { result } = open();
    await waitFor(() => expect(result.current.repliesError).toBeTruthy());

    mocks.loadThreadReplies.mockResolvedValue({ hasMore: true });
    act(() => liveReplyMakesCache());

    await waitFor(() => expect(olderThanLive()).toBe(true));
    await waitFor(() => expect(result.current.hasOlder).toBe(true));
  });

  it("reads the replies before it after the cache was cleared under the open thread", async () => {
    const { result, rerender } = open();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(olderThanLive()).toBe(false);

    mocks.loadThreadReplies.mockResolvedValue({ hasMore: true });
    act(() => {
      queryClient.clear();
      liveReplyMakesCache();
    });
    rerender();

    await waitFor(() => expect(olderThanLive()).toBe(true));
    await waitFor(() => expect(result.current.hasOlder).toBe(true));
  });
});

describe("useMessageThread clears the thread card's new count (#4297)", () => {
  it("is not marked read until somebody has seen it", async () => {
    const { rerender, result } = renderHook(
      ({ seen }) => useMessageThread("c1", "root", "me", SUPABASE, seen),
      { wrapper, initialProps: { seen: false } },
    );
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    expect(mocks.markThreadRead).not.toHaveBeenCalled();
    rerender({ seen: true });
    await waitFor(() => expect(mocks.markThreadRead).toHaveBeenCalledTimes(1));
  });

  it("holds its channel's pushes back only while it is on screen", () => {
    mocks.showChannel.mockReturnValue(mocks.hideChannel);
    const { rerender } = renderHook(
      ({ seen }) => useMessageThread("c1", "root", "me", SUPABASE, seen),
      { wrapper, initialProps: { seen: false } },
    );
    expect(mocks.showChannel).not.toHaveBeenCalled();
    rerender({ seen: true });
    expect(mocks.showChannel).toHaveBeenCalledExactlyOnceWith("c1");
    expect(mocks.hideChannel).not.toHaveBeenCalled();
    // Kept under something opened over it.
    rerender({ seen: false });
    expect(mocks.hideChannel).toHaveBeenCalledTimes(1);
  });

  it("re-reads the followed threads once the thread is marked read", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    open();
    await waitFor(() => expect(mocks.markThreadRead).toHaveBeenCalled());
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["chat-followed-threads", "c1"],
      }),
    );
  });

  it("re-reads All threads too, so its unread mark clears (#4960)", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    open();
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: memberThreadKeys.all,
      }),
    );
  });

  describe("GIFs (#4657)", () => {
    const GIF = {
      provider: "klipy",
      id: "g1",
      title: "wave",
      url: "https://static.klipy.com/g1.webp",
      width: 200,
      height: 150,
      token: "signed",
    };

    it("sends a GIF as its own reply, with no text", async () => {
      const { result } = open();
      await waitFor(() => expect(result.current.root).not.toBeNull());
      await act(async () => {
        await result.current.sendGif(GIF);
      });
      expect(mocks.sendThreadReply).toHaveBeenCalledWith(
        queryClient,
        expect.anything(),
        expect.objectContaining({ content: "", gif: GIF }),
      );
    });

    it("retries a failed GIF reply with its GIF and token", async () => {
      const { result } = open();
      await waitFor(() => expect(result.current.root).not.toBeNull());
      act(() => {
        queryClient.setQueryData(["chat", "c1", "thread", "root", "replies"], {
          byId: {
            "client-g": {
              ...ROOT,
              id: "client-g",
              client_message_id: "client-g",
              content: "",
              gif: GIF,
              _status: "failed",
            },
          },
          order: ["client-g"],
          actionIndex: {},
        });
      });
      await waitFor(() => expect(result.current.messages).toHaveLength(1));
      await act(async () => {
        await result.current.retry("client-g");
      });
      expect(mocks.sendThreadReply).toHaveBeenCalledWith(
        queryClient,
        expect.anything(),
        expect.objectContaining({
          content: "",
          clientMessageId: "client-g",
          gif: GIF,
        }),
      );
    });
  });
});

/** What neither app's copy of this spec checked before they were one (#8783). */
describe("useMessageThread's older replies", () => {
  it("reads the page before the oldest held reply, once at a time", async () => {
    hold(reply("r1", "05"), reply("r2", "06"));
    mocks.loadThreadReplies.mockResolvedValue({ hasMore: true });
    const { result } = open();
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    mocks.loadThreadReplies.mockClear();

    let land: (page: { hasMore: boolean }) => void = () => undefined;
    mocks.loadThreadReplies.mockReturnValueOnce(
      new Promise((resolve) => (land = resolve)),
    );
    let first: Promise<unknown> = Promise.resolve();
    act(() => {
      first = result.current.loadOlder();
    });
    expect(result.current.isLoadingOlder).toBe(true);
    // A second press while it is out asks for nothing.
    await act(async () => {
      await result.current.loadOlder();
    });
    expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(1);
    expect(mocks.loadThreadReplies).toHaveBeenCalledWith(
      queryClient,
      API,
      "c1",
      "root",
      "2026-11-10T12:05:00.000Z",
      SUPABASE,
    );

    await act(async () => {
      land({ hasMore: false });
      await expect(first).resolves.toEqual({ error: null });
    });
    expect(result.current.hasOlder).toBe(false);
    expect(result.current.isLoadingOlder).toBe(false);
  });

  it("says why an older page didn't load, and can be asked again", async () => {
    hold(reply("r1", "05"));
    const { result } = open();
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    mocks.loadThreadReplies.mockRejectedValueOnce(new Error("Offline"));
    await act(async () => {
      await expect(result.current.loadOlder()).resolves.toEqual({
        error: "Offline",
      });
    });
    mocks.loadThreadReplies.mockRejectedValueOnce("no reason");
    await act(async () => {
      await expect(result.current.loadOlder()).resolves.toEqual({
        error: "Couldn't load replies",
      });
    });
    expect(result.current.isLoadingOlder).toBe(false);
  });

  it("remembers whether older replies remain when the thread is opened again", async () => {
    nextPage(true, reply("r1", "05"));
    const first = open();
    await waitFor(() => expect(first.result.current.hasOlder).toBe(true));
    first.unmount();
    mocks.loadThreadReplies.mockClear();

    const { result } = open();
    expect(result.current.hasOlder).toBe(true);
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    expect(mocks.backfillThreadReplies).toHaveBeenCalledTimes(1);
    expect(mocks.loadThreadReplies).not.toHaveBeenCalled();
  });

  it("offers them once a thread opened empty has more than a page", async () => {
    const { result } = open();
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    expect(result.current.hasOlder).toBe(false);
    nextPage(true, reply("r1", "05"));
    act(() => result.current.retryLoad());
    await waitFor(() => expect(result.current.hasOlder).toBe(true));
  });

  it("still offers older replies when a reopened thread couldn't check for them", async () => {
    hold(reply("r1", "05"));
    mocks.loadThreadReplies.mockRejectedValue(new Error("Offline"));
    const { result } = open();
    await waitFor(() => expect(result.current.hasOlder).toBe(true));
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    expect(result.current.repliesError).toBeNull();
  });

  it("offers them when only a live reply is held and the read of the rest failed", async () => {
    hold(reply("r1", "05"));
    mocks.backfillThreadReplies.mockRejectedValueOnce(new Error("Offline"));
    const { result } = open();
    await waitFor(() => expect(result.current.repliesError).not.toBeNull());
    expect(result.current.hasOlder).toBe(true);
  });

  it("checks for them again at the next read once a check has failed", async () => {
    hold(reply("r1", "05"));
    mocks.loadThreadReplies.mockRejectedValueOnce(new Error("Offline"));
    const first = open();
    await waitFor(() => expect(first.result.current.hasOlder).toBe(true));
    first.unmount();

    const { result } = open();
    await waitFor(() => expect(result.current.hasOlder).toBe(false));
    expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(2);
  });
});

/** What a tapped notification starts before the thread is up (#9003). */
describe("useMessageThread after readThreadAhead", () => {
  const ahead = () =>
    readThreadAhead(queryClient, API as never, "c1", "root", SUPABASE);

  it("joins both reads, sends no other, and offers the older replies they found", async () => {
    let land: () => void = () => undefined;
    mocks.loadThreadReplies.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          land = () => {
            hold(reply("r1", "05"));
            resolve({ hasMore: true });
          };
        }),
    );
    ahead();
    const { result } = open();
    expect(result.current.isReadingReplies).toBe(true);
    await act(async () => land());
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    expect(result.current.messages.map((m) => m.id)).toEqual(["r1"]);
    expect(result.current.hasOlder).toBe(true);
    expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(1);
    expect(mocks.backfillThreadReplies).not.toHaveBeenCalled();
    expect(mocks.fetchThread).toHaveBeenCalledTimes(1);
  });

  it("draws what they brought when they are in first, and reads only what came since", async () => {
    nextPage(true, reply("r1", "05"));
    ahead();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    const { result } = open();
    expect(result.current.messages.map((m) => m.id)).toEqual(["r1"]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.hasOlder).toBe(true);
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    expect(mocks.backfillThreadReplies).toHaveBeenCalledTimes(1);
    expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(1);
    expect(result.current.hasOlder).toBe(true);
  });

  it("shows its own error when they failed, and reads both on Retry", async () => {
    mocks.loadThreadReplies.mockRejectedValue(new Error("offline"));
    mocks.fetchThread.mockRejectedValue(new Error("offline"));
    ahead();
    const { result } = open();
    await waitFor(() => expect(result.current.repliesError).toBeTruthy());
    await waitFor(() => expect(result.current.metaError).toBeTruthy());

    mocks.fetchThread.mockResolvedValue({ root: ROOT, follow_state: null });
    mocks.loadThreadReplies.mockResolvedValue({ hasMore: false });
    nextPage(false, reply("r1", "05"));
    act(() => result.current.retryLoad());
    await waitFor(() => expect(result.current.messages).toHaveLength(1));
    expect(result.current.root?.id).toBe("root");
  });
});

describe("useMessageThread's loading and retry", () => {
  it("is loading until both the parent and the replies are in", async () => {
    let land: (meta: unknown) => void = () => undefined;
    mocks.fetchThread.mockReturnValueOnce(
      new Promise((resolve) => (land = resolve)),
    );
    const { result } = open();
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    expect(result.current.isLoading).toBe(true);
    await act(async () =>
      land({ root: ROOT, follow_state: null, last_read_at: null }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it("reads both again on Retry, and only the parent after a write to it", async () => {
    nextPage(false, reply("r1", "05"));
    const { result } = open();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mocks.fetchThread.mockClear();
    mocks.backfillThreadReplies.mockClear();

    act(() => result.current.refreshRoot());
    await waitFor(() => expect(mocks.fetchThread).toHaveBeenCalledTimes(1));
    expect(mocks.backfillThreadReplies).not.toHaveBeenCalled();
    expect(mocks.loadThreadReplies).toHaveBeenCalledTimes(1);

    act(() => result.current.retryLoad());
    await waitFor(() => expect(mocks.fetchThread).toHaveBeenCalledTimes(2));
    // A later read of the replies only fills the gap since the newest held.
    await waitFor(() =>
      expect(mocks.backfillThreadReplies).toHaveBeenCalledTimes(1),
    );
  });
});

describe("useMessageThread's read cursor", () => {
  it("waits for the parent, then moves again for each new reply", async () => {
    let land: (meta: unknown) => void = () => undefined;
    mocks.fetchThread.mockReturnValueOnce(
      new Promise((resolve) => (land = resolve)),
    );
    hold(reply("r1", "05"));
    const { result } = open();
    await waitFor(() => expect(result.current.isReadingReplies).toBe(false));
    // A thread the member may not read must not be marked read.
    expect(mocks.markThreadRead).not.toHaveBeenCalled();
    await act(async () =>
      land({ root: ROOT, follow_state: null, last_read_at: null }),
    );
    await waitFor(() => expect(mocks.markThreadRead).toHaveBeenCalledTimes(1));

    act(() => hold(reply("r1", "05"), reply("r2", "06")));
    await waitFor(() => expect(mocks.markThreadRead).toHaveBeenCalledTimes(2));
    expect(mocks.markThreadRead).toHaveBeenLastCalledWith(API, "c1", "root");
  });
});

describe("useMessageThread while the phone's app is closed", () => {
  const phone = (closed: boolean) =>
    act(() => {
      mocks.phone.closed = closed;
      mocks.emit("live");
    });

  it("reads a gap that ended meanwhile once the member is back", async () => {
    nextPage(false, reply("r1", "05"));
    open();
    await waitFor(() => expect(mocks.markThreadRead).toHaveBeenCalledTimes(1));
    phone(true);
    act(() => mocks.emit("reconnecting"));
    act(() => mocks.emit("live"));
    await act(async () => undefined);
    expect(mocks.backfillThreadReplies).not.toHaveBeenCalled();
    expect(mocks.fetchThread).toHaveBeenCalledTimes(1);

    phone(false);
    await waitFor(() =>
      expect(mocks.backfillThreadReplies).toHaveBeenCalledTimes(1),
    );
    expect(mocks.fetchThread).toHaveBeenCalledTimes(2);
  });

  it("says a reply was read once the member is back to read it, and says nothing again for none", async () => {
    nextPage(false, reply("r1", "05"));
    open();
    await waitFor(() => expect(mocks.markThreadRead).toHaveBeenCalledTimes(1));
    phone(true);
    phone(false);
    expect(mocks.markThreadRead).toHaveBeenCalledTimes(1);

    phone(true);
    act(() => hold(reply("r1", "05"), reply("r2", "06")));
    await act(async () => undefined);
    expect(mocks.markThreadRead).toHaveBeenCalledTimes(1);
    phone(false);
    expect(mocks.markThreadRead).toHaveBeenCalledTimes(2);
  });
});

describe("useMessageThread's typing and follow", () => {
  it("shows who types in this thread, and says when the viewer does", async () => {
    const inThread = ["u-alice"];
    mocks.getTypingUsers.mockImplementation((_: string, rootId?: string) =>
      rootId === "root" ? inThread : ["u-in-the-channel"],
    );
    const { result } = open();
    expect(result.current.typingUsers).toEqual(["u-alice"]);
    act(() => result.current.emitTyping());
    expect(mocks.emitTyping).toHaveBeenCalledWith(
      "c1",
      "me",
      undefined,
      "root",
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it("types and sends nothing while nobody is signed in", async () => {
    const { result } = open(null);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.emitTyping());
    expect(mocks.emitTyping).not.toHaveBeenCalled();
    await act(async () => {
      await expect(result.current.send("hi")).resolves.toEqual({
        error: "You're signed out.",
      });
    });
    expect(mocks.sendThreadReply).not.toHaveBeenCalled();
  });

  it("shows the follow the server answered with", async () => {
    mocks.setThreadFollow.mockResolvedValue("muted");
    const { result } = open();
    await waitFor(() => expect(result.current.root).not.toBeNull());
    await act(() => result.current.setFollow("muted"));
    expect(mocks.setThreadFollow).toHaveBeenCalledWith(
      API,
      "c1",
      "root",
      "muted",
    );
    await waitFor(() => expect(result.current.followState).toBe("muted"));
  });

  it("sends the roles a reply mentions", async () => {
    const roles = [{ kind: "role" as const, id: "role-1", label: "Officers" }];
    const { result } = open();
    await waitFor(() => expect(result.current.root).not.toBeNull());
    await act(async () => {
      await result.current.send(
        "@Officers hi",
        "c-role",
        undefined,
        undefined,
        roles,
      );
    });
    expect(mocks.sendThreadReply).toHaveBeenCalledWith(
      queryClient,
      API,
      expect.objectContaining({ rolePicks: roles }),
    );
  });
});
