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
import type { FrappClient } from "@repo/hooks";
import { readTappedChat } from "./tapped-chat";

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

  it("leaves the kept messages where they are when it fails", async () => {
    keep([row("m1", 1)], 60 * MINUTE);
    GET.mockResolvedValue({ error: { statusCode: 500, message: "no" } });
    readTappedChat(queryClient, api, { channelId: CHANNEL, messageId: "m2" });
    await settle();
    expect(cached()?.byId.m1).toBeDefined();
    expect(queryClient.getQueryState(KEY)?.status).toBe("error");
  });
});
