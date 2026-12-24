import { QueryClient } from "@tanstack/react-query";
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
  type ChannelCache,
  type RawChatMessage,
} from "@repo/chat-core/types";
import { createFrappClient } from "@repo/api-sdk";
import type { FrappClient } from "@repo/hooks";
import {
  accessHoldFor,
  endAccessHold,
  startAccessHold,
} from "@repo/hooks/access-hold";
import { readTappedChat } from "./tapped-chat";

vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => null }));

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
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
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
    readTappedChat(queryClient, api, { channelId: CHANNEL, messageId: "m2" });
    await settle();
    expect(handle.complete).toHaveBeenCalledWith("m2");
    const pager = createHistoryPager(queryClient, vi.fn());
    expect(
      olderHistoryView(pager.getSnapshot(), CHANNEL, cached()).hasOlder,
    ).toBe(false);
  });

  it("reads over a copy that lacks the message, however fresh, and keeps a queued send", async () => {
    keep([row("m1", 1)], MINUTE);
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
    readTappedChat(queryClient, api, { channelId: CHANNEL, messageId: "m2" });
    await settle();
    expect(cached()?.byId.m2).toBeDefined();
    expect(cached()?.order).toHaveLength(3);
  });

  it("reads for a push that names no message", async () => {
    keep(newest, MINUTE);
    readTappedChat(queryClient, api, { channelId: CHANNEL, messageId: null });
    await settle();
    expect(GET).toHaveBeenCalledTimes(1);
  });

  it("reads nothing when the phone holds the message already, unless the copy is due to be read again", async () => {
    keep(newest, MINUTE);
    const tap = { channelId: CHANNEL, messageId: "m2" };
    expect(readTappedChat(queryClient, api, tap)).toBe(true);
    expect(GET).not.toHaveBeenCalled();

    keep(newest, 60 * MINUTE);
    expect(readTappedChat(queryClient, api, tap)).toBe(true);
    await settle();
    expect(GET).toHaveBeenCalledTimes(1);
  });

  it("reads the messages' own route when the open fails, and keeps what was here when that does too", async () => {
    const tap = { channelId: CHANNEL, messageId: "m2" };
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
    const answers: ((response: Response) => void)[] = [];
    const sent = vi.fn<(request: Request) => Promise<Response>>(
      () => new Promise<Response>((resolve) => answers.push(resolve)),
    );
    const tapDuringCheck = async () => {
      vi.stubGlobal("fetch", sent);
      startAccessHold();
      const client = createFrappClient({
        baseUrl: "https://api.test",
        getAuthToken: () => "token",
        batchFirstScreenReads: true,
        holdFor: accessHoldFor,
      });
      readTappedChat(queryClient, client, {
        channelId: CHANNEL,
        messageId: "m2",
      });
      await vi.waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
      expect(new URL(sent.mock.calls[0]![0].url).pathname).toBe(
        `/v1/channels/${CHANNEL}/open`,
      );
    };
    const answer = async () => {
      answers.at(-1)!(Response.json({ messages: newest, actions: [reaction] }));
      await new Promise((resolve) => setTimeout(resolve, 5));
    };
    afterEach(() => {
      endAccessHold(true);
      sent.mockClear();
      vi.unstubAllGlobals();
    });

    it("is sent, and shows nothing until the check passes", async () => {
      await tapDuringCheck();
      await answer();
      expect(cached()).toBeUndefined();
      endAccessHold(true);
      await settle();
      expect(cached()?.byId.m2?.actions).toHaveLength(1);
    });

    it.each(["before", "after"])(
      "is dropped when the check refuses %s it is answered",
      async (when) => {
        const complete = vi.fn();
        vi.spyOn(chatRealtime, "beginNewestRead").mockReturnValue({
          complete,
          fail: vi.fn(),
        });
        await tapDuringCheck();
        if (when === "after") await answer();
        endAccessHold(false);
        if (when === "before") await answer();
        await settle();
        expect(cached()).toBeUndefined();
        expect(complete).not.toHaveBeenCalled();
        // Nor sent again another way.
        expect(sent).toHaveBeenCalledTimes(1);
      },
    );
  });
});
