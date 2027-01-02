/** @vitest-environment jsdom */
import { createElement, type ComponentProps, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  emptyCache,
  mergeServerRows,
  upsertOptimistic,
} from "@repo/chat-core/cache";
import { CHANNEL_MESSAGES_GC_TIME } from "@repo/chat-core/channel-cache-life";
import { createHistoryPager, olderHistoryView } from "@repo/chat-core/history";
import { chatRealtime } from "@repo/chat-core/realtime-manager";
import {
  chatMessagesKey,
  chatThreadKey,
  chatThreadRepliesKey,
  type ChannelCache,
  type RawChatMessage,
} from "@repo/chat-core/types";
import { createFrappClient } from "@repo/api-sdk";
import { FrappClientProvider, type FrappClient } from "@repo/hooks";
import {
  accessHoldFor,
  endAccessHold,
  startAccessCheck,
  startAccessHold,
} from "@repo/hooks/access-hold";
import { readTappedChat } from "./tapped-chat";
import { useMessageThread } from "./use-message-thread";

vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => null }));

type ProviderProps = ComponentProps<typeof FrappClientProvider>;

const CHANNEL = "c1";
const KEY = chatMessagesKey(CHANNEL);
const MINUTE = 60_000;

function row(id: string, minute: number): RawChatMessage {
  return {
    id,
    channel_id: CHANNEL,
    sender_id: "u1",
    content: id,
    created_at: new Date(Date.UTC(2026, 11, 24, 3, minute)).toISOString(),
  };
}

const newest = [row("m1", 1), row("m2", 2)];
const reaction = {
  id: "a1",
  message_id: "m2",
  user_id: "u2",
  action_type: "reaction:👍",
  payload: {},
  created_at: newest[1]!.created_at,
};

const GET = vi.fn();
const api = { GET } as unknown as FrappClient;
let queryClient: QueryClient;
const cached = () => queryClient.getQueryData<ChannelCache>(KEY);
const settle = () => vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));

/** The channel as an earlier visit left it, `age` ago. */
function keep(rows: RawChatMessage[], age: number) {
  queryClient.setQueryData(KEY, mergeServerRows(emptyCache(), rows), {
    updatedAt: Date.now() - age,
  });
}

beforeEach(() => {
  // The app's own `staleTime`, under which a minute-old copy isn't read again.
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
  });
  GET.mockReset();
  GET.mockResolvedValue({ data: { messages: newest, actions: [reaction] } });
});
afterEach(() => {
  vi.restoreAllMocks();
  queryClient.clear();
});

/** The message a tapped notification is for, on its way at the tap (#8982). */
describe("readTappedChat", () => {
  it("brings the newest messages and their reactions into the thread's cache, in one request", async () => {
    const here = readTappedChat(queryClient, api, {
      channelId: CHANNEL,
      threadRootId: null,
      messageId: "m2",
    });
    expect(here).toBe(false);
    // Out already, with no screen up.
    expect(GET.mock.calls).toEqual([
      ["/v1/channels/{id}/open", { params: { path: { id: CHANNEL } } }],
    ]);
    await settle();
    expect(cached()?.order).toHaveLength(2);
    expect(cached()?.byId.m2?.actions).toHaveLength(1);
    expect(GET).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryCache().find({ queryKey: KEY })?.gcTime).toBe(
      CHANNEL_MESSAGES_GC_TIME,
    );
  });

  it("tells the channel's join what it brought, and the thread where a short history starts", async () => {
    const handle = { complete: vi.fn(), fail: vi.fn() };
    vi.spyOn(chatRealtime, "beginNewestRead").mockReturnValue(handle);
    readTappedChat(queryClient, api, {
      channelId: CHANNEL,
      threadRootId: null,
      messageId: "m2",
    });
    await settle();
    expect(handle.complete).toHaveBeenCalledWith("m2");
    const pager = createHistoryPager(queryClient, vi.fn());
    expect(
      olderHistoryView(pager.getSnapshot(), CHANNEL, cached()).hasOlder,
    ).toBe(false);
  });

  it("reads over a copy that lacks the message, however fresh, and keeps a queued send", async () => {
    keep([row("m1", 1)], 0);
    queryClient.setQueryData<ChannelCache>(KEY, (current) =>
      upsertOptimistic(current!, {
        id: "queued",
        client_message_id: "queued",
        channel_id: CHANNEL,
        sender_id: "me",
        content: "on its way",
        created_at: new Date().toISOString(),
        _status: "pending",
      } as never),
    );
    readTappedChat(queryClient, api, {
      channelId: CHANNEL,
      threadRootId: null,
      messageId: "m2",
    });
    await settle();
    expect(cached()?.byId.m2).toBeDefined();
    expect(cached()?.order).toHaveLength(3);
  });

  it("reads for a push that names no message", async () => {
    keep(newest, 0);
    readTappedChat(queryClient, api, {
      channelId: CHANNEL,
      threadRootId: null,
      messageId: null,
    });
    await settle();
    expect(GET).toHaveBeenCalledTimes(1);
  });

  it("reads nothing when the phone holds the message already, unless the copy is due to be read again", async () => {
    keep(newest, MINUTE);
    const tap = { channelId: CHANNEL, threadRootId: null, messageId: "m2" };
    expect(readTappedChat(queryClient, api, tap)).toBe(true);
    expect(GET).not.toHaveBeenCalled();

    keep(newest, 60 * MINUTE);
    expect(readTappedChat(queryClient, api, tap)).toBe(true);
    await settle();
    expect(GET).toHaveBeenCalledTimes(1);
  });

  it("reads the messages' own route when the open fails, and keeps what was here when that does too", async () => {
    const tap = { channelId: CHANNEL, threadRootId: null, messageId: "m2" };
    const no = { error: { statusCode: 500, message: "no" } };
    keep([row("m1", 1)], 60 * MINUTE);
    GET.mockResolvedValue(no);
    readTappedChat(queryClient, api, tap);
    await settle();
    expect(cached()?.byId.m1).toBeDefined();
    expect(queryClient.getQueryState(KEY)?.status).toBe("error");

    GET.mockImplementation(async (route: string) =>
      route === "/v1/channels/{id}/messages" ? { data: newest } : no,
    );
    readTappedChat(queryClient, api, tap);
    await settle();
    expect(cached()?.byId.m2).toBeDefined();
  });

  // The whole path: the client, the access hold and the read.
  describe("while the access check is out", () => {
    const out: {
      resolve: (response: Response) => void;
      reject: (error: Error) => void;
    }[] = [];
    const sent = vi.fn<(request: Request) => Promise<Response>>(
      () =>
        new Promise<Response>((resolve, reject) =>
          out.push({ resolve, reject }),
        ),
    );
    const tapDuringCheck = async (start = startAccessHold) => {
      vi.stubGlobal("fetch", sent);
      start();
      const client = createFrappClient({
        baseUrl: "https://api.test",
        getAuthToken: () => "token",
        batchFirstScreenReads: true,
        holdFor: accessHoldFor,
      });
      readTappedChat(queryClient, client, {
        channelId: CHANNEL,
        threadRootId: null,
        messageId: "m2",
      });
      await vi.waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
      expect(new URL(sent.mock.calls[0]![0].url).pathname).toBe(
        `/v1/channels/${CHANNEL}/open`,
      );
    };
    const landed = () => new Promise((resolve) => setTimeout(resolve, 5));
    const answer = async () => {
      out
        .at(-1)!
        .resolve(Response.json({ messages: newest, actions: [reaction] }));
      await landed();
    };
    const lose = async () => {
      out.at(-1)!.reject(new TypeError("Failed to fetch"));
      await landed();
    };
    afterEach(() => {
      endAccessHold(true);
      sent.mockClear();
      vi.unstubAllGlobals();
    });

    it.each([
      ["over the kept app", startAccessHold],
      ["with nothing kept to draw", startAccessCheck],
    ])(
      "is sent, and shows nothing until the check passes, %s",
      async (_where, start) => {
        await tapDuringCheck(start);
        await answer();
        expect(cached()).toBeUndefined();
        endAccessHold(true);
        await settle();
        expect(cached()?.byId.m2?.actions).toHaveLength(1);
      },
    );

    it.each([
      ["before it is answered", "before", answer, startAccessHold],
      ["after it is answered", "after", answer, startAccessHold],
      ["before it fails", "before", lose, startAccessHold],
      ["after it fails", "after", lose, startAccessHold],
      ["with nothing kept to draw", "after", answer, startAccessCheck],
    ] as const)(
      "is dropped when the check refuses %s",
      async (_when, when, end, start) => {
        const complete = vi.fn();
        vi.spyOn(chatRealtime, "beginNewestRead").mockReturnValue({
          complete,
          fail: vi.fn(),
        });
        await tapDuringCheck(start);
        if (when === "after") await end();
        endAccessHold(false);
        if (when === "before") await end();
        await settle();
        expect(cached()).toBeUndefined();
        expect(complete).not.toHaveBeenCalled();
        // Nor sent again another way.
        expect(sent).toHaveBeenCalledTimes(1);
      },
    );
  });
});

/** A reply inside a thread is the thread's own reads (#9003). */
describe("readTappedChat for a thread's reply", () => {
  const tap = { channelId: CHANNEL, threadRootId: "m1", messageId: "r1" };
  const ROUTES = [
    "/v1/channels/{id}/threads/{rootId}/messages",
    "/v1/channels/{id}/threads/{rootId}",
  ];
  const replies = () =>
    queryClient.getQueryData<ChannelCache>(chatThreadRepliesKey(CHANNEL, "m1"));
  const sent = () => GET.mock.calls.map(([route]) => route);
  beforeEach(() => {
    GET.mockImplementation(async (route: string) => ({
      data: route.endsWith("/messages")
        ? [{ ...row("r1", 3), thread_root_id: "m1" }]
        : { root: newest[0], follow_state: null, last_read_at: null },
    }));
  });
  afterEach(() => endAccessHold(true));

  it("brings the thread and its replies, and nothing of the channel's", async () => {
    expect(readTappedChat(queryClient, api, tap)).toBe(false);
    // Out already, with no screen up.
    expect(sent()).toEqual(ROUTES);
    await settle();
    expect(replies()?.byId.r1).toBeDefined();
    expect(
      queryClient.getQueryData(chatThreadKey(CHANNEL, "m1")),
    ).toMatchObject({ root: { id: "m1" } });
    expect(cached()).toBeUndefined();
    // The phone holds the reply now, and the thread is read again anyway.
    expect(readTappedChat(queryClient, api, tap)).toBe(true);
    await settle();
  });

  it("is what the thread draws when it opens on them, with no second copy asked for", async () => {
    readTappedChat(queryClient, api, tap);
    const { result } = renderHook(
      () => useMessageThread(CHANNEL, "m1", "u1", true),
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(
            FrappClientProvider,
            { client: api, chapterId: "chapter-1" } as ProviderProps,
            createElement(
              QueryClientProvider,
              { client: queryClient },
              children,
            ),
          ),
      },
    );
    await waitFor(() => expect(result.current.messages).toHaveLength(1));
    await waitFor(() => expect(result.current.root?.id).toBe("m1"));
    expect(result.current.hasOlder).toBe(false);
    expect(sent()).toEqual(ROUTES);
  });

  // The whole path: the client, the access hold and the reads (Paul,
  // 2026-12-24).
  describe("while the access check is out", () => {
    const paths = () =>
      fetched.mock.calls.map(([request]) => new URL(request.url).pathname);
    const fetched = vi.fn(async (request: Request) =>
      Response.json(
        request.url.includes("/messages")
          ? [{ ...row("r1", 3), thread_root_id: "m1" }]
          : { root: newest[0], follow_state: null, last_read_at: null },
      ),
    );
    const THREAD = `/v1/channels/${CHANNEL}/threads/m1`;
    const answered = () => new Promise((resolve) => setTimeout(resolve, 5));
    const tapDuringCheck = async (start = startAccessHold) => {
      vi.stubGlobal("fetch", fetched);
      start();
      const client = createFrappClient({
        baseUrl: "https://api.test",
        batchFirstScreenReads: true,
        holdFor: accessHoldFor,
      });
      readTappedChat(queryClient, client, tap);
      await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(2));
      expect(paths()).toEqual([`${THREAD}/messages`, THREAD]);
      await answered();
      return client;
    };
    afterEach(() => {
      fetched.mockClear();
      vi.unstubAllGlobals();
    });

    it.each([
      ["over the kept app", startAccessHold],
      ["with nothing kept to draw", startAccessCheck],
    ])(
      "is sent, and shows nothing until the check passes, %s",
      async (_where, start) => {
        await tapDuringCheck(start);
        expect(replies()).toBeUndefined();
        expect(
          queryClient.getQueryData(chatThreadKey(CHANNEL, "m1")),
        ).toBeUndefined();
        endAccessHold(true);
        await settle();
        expect(replies()?.byId.r1).toBeDefined();
        expect(fetched).toHaveBeenCalledTimes(2);
      },
    );

    it("is dropped when the check refuses, and not sent again", async () => {
      await tapDuringCheck();
      endAccessHold(false);
      await settle();
      expect(replies()).toBeUndefined();
      expect(fetched).toHaveBeenCalledTimes(2);
    });

    it("sends no other thread's reads", async () => {
      const client = await tapDuringCheck();
      const other = client.GET("/v1/channels/{id}/threads/{rootId}", {
        params: { path: { id: CHANNEL, rootId: "m2" } },
      });
      await answered();
      expect(fetched).toHaveBeenCalledTimes(2);
      endAccessHold(true);
      await other;
      expect(fetched).toHaveBeenCalledTimes(3);
      await settle();
    });
  });
});
