/**
 * `writeConversationCache` (#7421): a cache a live write makes from nothing
 * is never all a conversation draws. Run against a real `QueryClient` and
 * `QueryObserver`, since the bug lived in how TanStack hands a mounted
 * observer the cache a `setQueryData` made after a clear.
 */

import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, test } from "vitest";
import {
  cacheFromPage,
  mergeServerRow,
  reconcileNewestPage,
  writeConversationCache,
} from "./cache";
import {
  chatMessagesKey,
  type ChannelCache,
  type RawChatMessage,
} from "./types";

const CHANNEL = "c1";
const KEY = chatMessagesKey(CHANNEL);

function row(n: number): RawChatMessage {
  return {
    id: `m${n}`,
    channel_id: CHANNEL,
    sender_id: "u1",
    author_name: null,
    author_avatar_path: null,
    author_external_id: null,
    content: `message ${n}`,
    kind: "text",
    created_at: new Date(Date.UTC(2026, 11, 8, 12, n)).toISOString(),
    client_message_id: `cm${n}`,
  };
}

/** The channel's newest page: messages 1 to 50. */
const PAGE = Array.from({ length: 50 }, (_, i) => row(i + 1));
/** A live message after the page. */
const LIVE = row(51);

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups = [];
});

/**
 * A mounted conversation: an observer on the channel's query, whose read
 * folds the newest page over the cache as it stands, as `readNewestPage`
 * does. `fail` makes the reads fail until it is turned off.
 */
function mount(options: { delay?: number; fail?: boolean } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  cleanups.push(() => queryClient.clear());
  const state = { reads: 0, fail: options.fail ?? false };
  const observerOptions = {
    queryKey: KEY,
    staleTime: Infinity,
    queryFn: async (): Promise<ChannelCache> => {
      state.reads += 1;
      if (options.delay) await settle(options.delay);
      if (state.fail) throw new Error("read failed");
      return reconcileNewestPage(
        queryClient.getQueryData<ChannelCache>(KEY),
        cacheFromPage(PAGE, []),
      );
    },
  };
  const observer = new QueryObserver<ChannelCache>(
    queryClient,
    observerOptions,
  );
  cleanups.push(observer.subscribe(() => {}));
  return {
    queryClient,
    state,
    /** What a re-render of the conversation does. */
    render: () => observer.setOptions(observerOptions),
    shown: () => observer.getCurrentResult().data?.order.length ?? 0,
  };
}

const live = (queryClient: QueryClient) =>
  writeConversationCache(queryClient, KEY, (cache) =>
    mergeServerRow(cache, LIVE),
  );

describe("writeConversationCache (#7421)", () => {
  test("a cache cleared under an open conversation is read again, not left with the live message alone", async () => {
    const view = mount();
    await settle(5);
    expect(view.shown()).toBe(50);

    view.queryClient.clear();
    live(view.queryClient);
    view.render();
    await settle(5);

    expect(view.shown()).toBe(51);
    expect(view.state.reads).toBe(2);
  });

  test("a live message during the first read keeps that read, and the read keeps the message", async () => {
    const view = mount({ delay: 20 });
    await settle(5);
    live(view.queryClient);
    await settle(40);

    expect(view.state.reads).toBe(1);
    expect(view.shown()).toBe(51);
  });

  test("a live message after a failed first read reads the channel again", async () => {
    const view = mount({ fail: true });
    await settle(5);
    expect(view.shown()).toBe(0);

    view.state.fail = false;
    live(view.queryClient);
    await settle(5);

    expect(view.state.reads).toBe(2);
    expect(view.shown()).toBe(51);
  });

  test("a write to a cache that holds rows changes it and reads nothing", async () => {
    const view = mount();
    await settle(5);
    live(view.queryClient);
    await settle(5);

    expect(view.state.reads).toBe(1);
    expect(view.shown()).toBe(51);
  });

  test("a cache nothing shows is made and marked, and read when it is shown", () => {
    const queryClient = new QueryClient();
    cleanups.push(() => queryClient.clear());
    live(queryClient);

    expect(queryClient.getQueryData<ChannelCache>(KEY)?.order).toHaveLength(1);
    expect(queryClient.getQueryState(KEY)?.isInvalidated).toBe(true);
  });
});
