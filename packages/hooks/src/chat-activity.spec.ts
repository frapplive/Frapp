import { isChannelGone, markChannelBack } from "./gone-record";
import {
  chatActivityStampsSettled,
  holdChannelUnread,
  releaseChannelUnread,
} from "./read-cursor";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
  type Mock,
  type MockInstance,
} from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import {
  CHAT_ACTIVITY_COALESCE_MS,
  CHAT_JOIN_CHECK_MS,
  CHAT_READ_STAMP_INTERVAL_MS,
  claimViewedChannel,
  readingChannelIds,
  settleViewedChannel,
  createChatActivityHandler,
  viewedChannelId,
  type ChatActivity,
} from "./chat-activity";
import {
  CHANNEL_LATEST_MESSAGES_KEY,
  CHANNEL_LIST_KEY,
  CHANNEL_UNREAD_COUNTS_KEY,
  type ChannelUnreadCount,
} from "./use-chat";

const VIEWER = "viewer-1";
const OTHER = "member-2";

const message = (channelId: string, senderId: string | null): ChatActivity => ({
  type: "message",
  channelId,
  senderId,
});

const count = (channel_id: string): ChannelUnreadCount => ({
  channel_id,
  unread_count: 0,
  mention_count: 0,
});

/** The conversations between chapters, as far as the handler reads them. */
const sharedList = (...ids: string[]) => ({
  stopped: null,
  councils: [{ id: "council-1", channels: ids.map((id) => ({ id })) }],
});

describe("createChatActivityHandler (#3698)", () => {
  let queryClient: QueryClient;
  let invalidate: MockInstance<QueryClient["invalidateQueries"]>;
  let markRead: Mock<(channelId: string) => Promise<unknown>>;
  /** The channel the member is looking at, if any. */
  let viewing: string | null;

  beforeEach(() => {
    vi.useFakeTimers();
    queryClient = new QueryClient();
    queryClient.setQueryData(CHANNEL_UNREAD_COUNTS_KEY, [
      count("c1"),
      count("c2"),
    ]);
    queryClient.setQueryData(SHARED_CONVERSATIONS_KEY, sharedList("s1"));
    invalidate = vi.spyOn(queryClient, "invalidateQueries");
    markRead = vi.fn<(channelId: string) => Promise<unknown>>(
      async () => undefined,
    );
    viewing = null;
  });

  afterEach(() => {
    vi.useRealTimers();
    queryClient.clear();
  });

  const handler = () =>
    createChatActivityHandler({
      queryClient,
      viewerId: () => VIEWER,
      viewing: () => (viewing ? [viewing] : []),
      markRead,
    });

  const invalidatedKeys = () =>
    invalidate.mock.calls.map(([filters]) => filters?.queryKey);

  test("a drop reads and stamps nothing", async () => {
    viewing = "c-1";
    handler().handle({ type: "dropped" });
    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  test("a message elsewhere re-reads exactly the unread counts and the latest messages", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    expect(invalidate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_LATEST_MESSAGES_KEY,
      exact: true,
    });
    // Never the whole prefix: that would re-read the channel list per message.
    // Nor the conversations between chapters, which it isn't one of.
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(markRead).not.toHaveBeenCalled();
  });

  test("a message between chapters re-reads only that list", async () => {
    const { handle } = handler();
    handle(message("s1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(invalidatedKeys()).toEqual([SHARED_CONVERSATIONS_KEY]);
  });

  test("a changed request between chapters re-reads only that list, and stamps nothing", async () => {
    viewing = "s1";
    const { handle } = handler();
    handle({ type: "requests" });
    handle({ type: "requests" });
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(invalidatedKeys()).toEqual([SHARED_CONVERSATIONS_KEY]);
    expect(markRead).not.toHaveBeenCalled();
    // With a message in it at the same time it is still one read.
    invalidate.mockClear();
    handle({ type: "requests" });
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(invalidatedKeys()).toHaveLength(3);
    expect(invalidatedKeys()).toContainEqual(SHARED_CONVERSATIONS_KEY);
  });

  test("a message in the conversation between chapters being viewed is read, then re-read", async () => {
    viewing = "s1";
    const { handle } = handler();
    handle(message("s1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledWith("s1");
    expect(invalidatedKeys()).toEqual([SHARED_CONVERSATIONS_KEY]);
  });

  test("a channel neither list holds yet re-reads both", async () => {
    const { handle } = handler();
    handle(message("new", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(invalidatedKeys()).toEqual([
      CHANNEL_UNREAD_COUNTS_KEY,
      CHANNEL_LATEST_MESSAGES_KEY,
      SHARED_CONVERSATIONS_KEY,
    ]);
  });

  describe("a channel of the member's other chapter", () => {
    let counts: string[];
    let sharedFails: boolean;
    const reads = { unread: 0, shared: 0 };

    beforeEach(async () => {
      counts = ["c1"];
      sharedFails = false;
      reads.unread = 0;
      reads.shared = 0;
      queryClient.clear();
      new QueryObserver(queryClient, {
        queryKey: CHANNEL_UNREAD_COUNTS_KEY,
        queryFn: async () => {
          reads.unread += 1;
          return counts.map(count);
        },
      }).subscribe(() => {});
      new QueryObserver(queryClient, {
        queryKey: SHARED_CONVERSATIONS_KEY,
        retry: false,
        queryFn: async () => {
          reads.shared += 1;
          if (sharedFails) throw new Error("down");
          return sharedList("s1");
        },
      }).subscribe(() => {});
      await vi.advanceTimersByTimeAsync(0);
    });

    const hear = async (
      { handle }: ReturnType<typeof handler>,
      channelId: string,
    ) => {
      handle(message(channelId, OTHER));
      await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    };

    test("is asked about once, then costs nothing", async () => {
      const activity = handler();
      await hear(activity, "elsewhere");
      expect(reads).toEqual({ unread: 2, shared: 2 });
      await hear(activity, "elsewhere");
      expect(reads).toEqual({ unread: 2, shared: 2 });
      // A channel that is here still is.
      await hear(activity, "s1");
      expect(reads).toEqual({ unread: 2, shared: 3 });
    });

    test("is asked about again once what is listed here changes", async () => {
      const activity = handler();
      await hear(activity, "elsewhere");
      counts = ["c1", "c2"];
      await hear(activity, "c1");
      expect(reads).toEqual({ unread: 3, shared: 2 });
      await hear(activity, "elsewhere");
      expect(reads).toEqual({ unread: 4, shared: 3 });
    });

    test("is asked about again when a read that would list it failed", async () => {
      const activity = handler();
      sharedFails = true;
      await hear(activity, "s2");
      sharedFails = false;
      await hear(activity, "s2");
      expect(reads).toEqual({ unread: 3, shared: 3 });
    });
  });

  test("a channel Realtime refused re-reads the channel list at once, and stamps nothing (#5765)", async () => {
    viewing = "gone";
    const { handle } = handler();
    handle({ type: "unavailable", channelId: "gone" });

    // Not held for the coalescing window: the open thread is waiting on it.
    expect(invalidatedKeys()).toContainEqual(CHANNEL_LIST_KEY);
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).not.toHaveBeenCalled();
    // Its own reads are passed over, and no screen stamps it now (#5936).
    expect(isChannelGone("gone")).toBe(true);
    markChannelBack("gone");
  });

  test("a stamp queued for a channel Mark unread then holds is never sent (#3723)", async () => {
    viewing = "c1";
    const { handle } = handler();
    handle(message("c1", OTHER));
    // The member marks it unread inside the coalescing window.
    holdChannelUnread("c1");
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).not.toHaveBeenCalled();
    releaseChannelUnread("c1");
  });

  test("Mark unread can wait for a round already sending (#3723)", async () => {
    viewing = "c1";
    let land!: () => void;
    markRead.mockImplementation(
      () =>
        new Promise<undefined>((resolve) => (land = () => resolve(undefined))),
    );
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    let settled = false;
    void chatActivityStampsSettled().then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    land();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
  });

  test("a burst is one round of reads", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    handle(message("c2", OTHER));
    handle({ type: "resync" });
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  test("someone else's message in the thread being viewed re-stamps it read before the re-read", async () => {
    viewing = "c1";
    const order: string[] = [];
    markRead.mockImplementation(async (id: string) => {
      order.push(`read:${id}`);
    });
    invalidate.mockImplementation(async () => {
      order.push("invalidate");
    });
    const { handle } = handler();
    handle(message("c1", OTHER));
    handle(message("c1", OTHER));

    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);

    expect(markRead).toHaveBeenCalledTimes(1);
    expect(markRead).toHaveBeenCalledWith("c1");
    expect(order).toEqual(["read:c1", "invalidate", "invalidate"]);
  });

  test("a thread that isn't being viewed is not marked read, even if it is subscribed underneath", async () => {
    // A mobile thread stays mounted under a screen pushed over it; only the
    // focused one claims to be viewed.
    viewing = "c2";
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  test("the viewer's own message, and a sender-less one, never stamp", async () => {
    viewing = "c1";
    const { handle } = handler();
    handle(message("c1", VIEWER));
    handle(message("c1", null));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  test("a failed stamp still re-reads the counts", async () => {
    viewing = "c1";
    markRead.mockRejectedValue(new Error("offline"));
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  test("a later round never re-reads before an earlier round's slow stamp has landed", async () => {
    viewing = "c1";
    let landStamp!: () => void;
    markRead.mockImplementationOnce(
      () =>
        new Promise<unknown>((resolve) => {
          landStamp = () => resolve(null);
        }),
    );
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledTimes(1);

    // A message elsewhere while the stamp is still in flight.
    handle(message("c2", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS * 4);
    expect(invalidate).not.toHaveBeenCalled();

    landStamp();
    await vi.advanceTimersByTimeAsync(0);
    // One re-read, begun after both, counts both.
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  test("a slow re-read holds back nothing after it", async () => {
    viewing = "c1";
    // The first round's summary reads never settle (a retrying or hung fetch).
    invalidate.mockImplementation(() => new Promise<void>(() => {}));
    const { handle } = handler();
    handle(message("c2", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(invalidate).toHaveBeenCalledTimes(2);

    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledWith("c1");
    expect(invalidate).toHaveBeenCalledTimes(4);
  });

  test("a resync re-stamps the channel being looked at, then re-reads", async () => {
    // Back from the background on the thread the member was reading: what
    // arrived meanwhile is on screen now.
    viewing = "c1";
    const { handle } = handler();
    handle({ type: "resync" });
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledWith("c1");
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  test("a resync re-reads every summary", async () => {
    const { handle } = handler();
    handle({ type: "resync" });
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(invalidatedKeys()).toEqual([
      CHANNEL_UNREAD_COUNTS_KEY,
      CHANNEL_LATEST_MESSAGES_KEY,
      SHARED_CONVERSATIONS_KEY,
    ]);
  });

  test("an edit or delete re-reads the latest lines and counts, and stamps nothing, even in the thread being viewed (#4442)", async () => {
    viewing = "c1";
    const { handle } = handler();
    handle({
      type: "changed",
      channelId: "c1",
      messageId: "m1",
      deleted: true,
    });
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_LATEST_MESSAGES_KEY,
      exact: true,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
  });

  test("dispose drops pending work and ignores what comes after", async () => {
    viewing = "c1";
    const { handle, dispose } = handler();
    handle(message("c1", OTHER));
    dispose();
    handle(message("c2", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS * 4);
    expect(markRead).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("createChatActivityHandler: the inbox's first join (#4961)", () => {
  /*
    The server's unread count for `c1`, and how many times the counts were
    read. The counts are a real query with a mounted observer, so an
    invalidation refetches them as the badge's own query would.
  */
  let serverUnread: number;
  let reads: number;
  let queryClient: QueryClient;
  let markRead: Mock<(channelId: string) => Promise<unknown>>;
  let viewing: string | null;
  let stopObserving: () => void;
  /** Runs inside each read of `mountBadge`'s query, before it answers. */
  let observerFn: () => Promise<void>;

  beforeEach(() => {
    vi.useFakeTimers();
    observerFn = async () => {};
    serverUnread = 0;
    reads = 0;
    viewing = null;
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    markRead = vi.fn<(channelId: string) => Promise<unknown>>(
      async () => undefined,
    );
    stopObserving = () => {};
  });

  afterEach(() => {
    stopObserving();
    vi.useRealTimers();
    queryClient.clear();
  });

  const handler = () =>
    createChatActivityHandler({
      queryClient,
      viewerId: () => VIEWER,
      viewing: () => (viewing ? [viewing] : []),
      markRead,
    });

  /** Mounts the badge's query, which reads the counts once. */
  const mountBadge = async () => {
    const observer = new QueryObserver<ChannelUnreadCount[]>(queryClient, {
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      queryFn: async () => {
        reads += 1;
        await observerFn();
        return [
          { channel_id: "c1", unread_count: serverUnread, mention_count: 0 },
        ];
      },
    });
    stopObserving = observer.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
  };

  const badge = () =>
    queryClient.getQueryData<ChannelUnreadCount[]>(
      CHANNEL_UNREAD_COUNTS_KEY,
    )?.[0]?.unread_count;

  test("a message between the counts' read and the join lights the badge", async () => {
    await mountBadge();
    expect(reads).toBe(1);
    expect(badge()).toBe(0);

    // A message lands after the server read the counts and before the inbox
    // joined: no inbox saw it, so nothing reports it.
    serverUnread = 1;
    const { handle } = handler();
    handle({ type: "joined" });

    // No read of the counts starts after the join, so the handler starts one.
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS);
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(reads).toBe(2);
    expect(badge()).toBe(1);
  });

  test("a read that starts after the join is enough: no second read", async () => {
    await mountBadge();
    serverUnread = 1;
    const { handle } = handler();
    handle({ type: "joined" });

    // Opening the thread stamps it, and the stamp re-reads the counts.
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS / 4);
    void queryClient.invalidateQueries({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toBe(2);
    expect(badge()).toBe(1);

    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS * 2);
    expect(reads).toBe(2);
    expect(markRead).not.toHaveBeenCalled();
  });

  test("the conversations between chapters are checked by their own read", async () => {
    let sharedReads = 0;
    const stopShared = new QueryObserver(queryClient, {
      queryKey: SHARED_CONVERSATIONS_KEY,
      queryFn: async () => {
        sharedReads += 1;
        return sharedList("s1");
      },
    }).subscribe(() => {});
    await mountBadge();
    handler().handle({ type: "joined" });
    // The chapter's counts are read after the join; the other list isn't.
    await queryClient.refetchQueries({ queryKey: CHANNEL_UNREAD_COUNTS_KEY });
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS);
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect({ reads, sharedReads }).toEqual({ reads: 2, sharedReads: 2 });
    stopShared();
  });

  test("a read still in flight at the join is not enough", async () => {
    // Its server read may have run before the join.
    let answer!: () => void;
    const observer = new QueryObserver<ChannelUnreadCount[]>(queryClient, {
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      queryFn: async () => {
        reads += 1;
        if (reads === 1) {
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
        }
        return [
          { channel_id: "c1", unread_count: serverUnread, mention_count: 0 },
        ];
      },
    });
    stopObserving = observer.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toBe(1);

    const { handle } = handler();
    handle({ type: "joined" });
    serverUnread = 1;
    answer();
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS);
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(reads).toBe(2);
    expect(badge()).toBe(1);
  });

  test("a first read that outlasts the check is read again once it settles", async () => {
    // A slow bootstrap: the counts' first read is still running, with no data
    // yet, when the check gives up waiting. An invalidation now would be
    // folded into that read and send nothing new.
    let answer!: () => void;
    const observer = new QueryObserver<ChannelUnreadCount[]>(queryClient, {
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      queryFn: async () => {
        reads += 1;
        if (reads === 1) {
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
        }
        return [
          { channel_id: "c1", unread_count: serverUnread, mention_count: 0 },
        ];
      },
    });
    stopObserving = observer.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);

    const { handle } = handler();
    handle({ type: "joined" });
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS * 3);
    expect(reads).toBe(1);

    // The message landed after that read's server read, before the join.
    serverUnread = 1;
    answer();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(reads).toBe(2);
    expect(badge()).toBe(1);
  });

  test("a refetch that cancels and replaces a running one counts as a read after the join", async () => {
    viewing = "c1";
    await mountBadge();
    // A refetch running at the join (a remount's stale refetch).
    let answerStale!: () => void;
    let calls = 0;
    observerFn = async () => {
      calls += 1;
      if (calls === 1) {
        await new Promise<void>((resolve) => {
          answerStale = resolve;
        });
      }
    };
    void queryClient.refetchQueries({ queryKey: CHANNEL_UNREAD_COUNTS_KEY });
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toBe(2);

    const { handle } = handler();
    handle({ type: "joined" });

    // The thread's stamp invalidates the counts: TanStack silently cancels
    // the running refetch and sends a new one, with no `fetch` action.
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS / 4);
    void queryClient.invalidateQueries({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toBe(3);
    answerStale();

    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS * 2);
    expect(reads).toBe(3);
    expect(markRead).not.toHaveBeenCalled();
  });

  test("another query's read after the join doesn't count", async () => {
    await mountBadge();
    serverUnread = 1;
    const { handle } = handler();
    handle({ type: "joined" });

    // The channel list, the inbox and the rest of the open read too.
    await queryClient.fetchQuery({
      queryKey: CHANNEL_LIST_KEY,
      queryFn: async () => [],
    });
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS);
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(reads).toBe(2);
    expect(badge()).toBe(1);
  });

  test("counts cached but not read yet (waiting for the chapter) need nothing", async () => {
    viewing = "c1";
    const observer = new QueryObserver<ChannelUnreadCount[]>(queryClient, {
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      queryFn: async () => {
        reads += 1;
        return [];
      },
      enabled: false,
    });
    stopObserving = observer.subscribe(() => {});
    const { handle } = handler();
    handle({ type: "joined" });
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS * 2);
    expect(reads).toBe(0);
    expect(markRead).not.toHaveBeenCalled();
  });

  test("counts never read yet need nothing: their first read follows the join", async () => {
    const { handle } = handler();
    handle({ type: "joined" });
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS * 2);
    expect(reads).toBe(0);
    expect(markRead).not.toHaveBeenCalled();
  });

  test("when it does re-read, it re-stamps the channel being looked at first, as a resync does", async () => {
    viewing = "c1";
    await mountBadge();
    const { handle } = handler();
    handle({ type: "joined" });
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS);
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledWith("c1");
    expect(reads).toBe(2);
  });

  test("dispose ends a pending check", async () => {
    await mountBadge();
    const { handle, dispose } = handler();
    handle({ type: "joined" });
    dispose();
    await vi.advanceTimersByTimeAsync(CHAT_JOIN_CHECK_MS * 2);
    expect(reads).toBe(1);
  });
});

describe("claimViewedChannel (#3698)", () => {
  test("one passed through is on screen, and not read until it settles (#8804)", () => {
    const release = claimViewedChannel("c1", { settled: false });
    expect(viewedChannelId()).toBe("c1");
    expect(readingChannelIds()).toEqual([]);
    // Another thread's settling, come too late, isn't this one's.
    settleViewedChannel("c0");
    expect(readingChannelIds()).toEqual([]);
    settleViewedChannel("c1");
    expect(readingChannelIds()).toEqual(["c1"]);
    release();
    expect(readingChannelIds()).toEqual([]);
  });

  test("a claim names the channel until its own release", () => {
    const release = claimViewedChannel("c1");
    expect(viewedChannelId()).toBe("c1");
    release();
    expect(viewedChannelId()).toBeNull();
  });

  test("a newer claim wins, and the older one's late release can't clear it", () => {
    const releaseA = claimViewedChannel("a");
    const releaseB = claimViewedChannel("b");
    releaseA();
    expect(viewedChannelId()).toBe("b");
    releaseB();
    expect(viewedChannelId()).toBeNull();
  });

  test("two on screen at once are both read, each until it leaves", () => {
    const releaseA = claimViewedChannel("a");
    const releaseB = claimViewedChannel("b");
    expect(readingChannelIds()).toEqual(["a", "b"]);
    releaseB();
    expect(readingChannelIds()).toEqual(["a"]);
    releaseA();
  });
});

describe("createChatActivityHandler: the read-stamp throttle (#5937)", () => {
  let queryClient: QueryClient;
  let invalidate: MockInstance<QueryClient["invalidateQueries"]>;
  let markRead: Mock<(channelId: string) => Promise<unknown>>;
  let viewing: string | null;
  /** The channel a thread has claimed, in front or not. */
  let claimed: string | null;
  /** When each stamp was sent, in ms since the test began. */
  let sentAt: number[];
  let start: number;

  beforeEach(() => {
    vi.useFakeTimers();
    start = Date.now();
    sentAt = [];
    queryClient = new QueryClient();
    invalidate = vi.spyOn(queryClient, "invalidateQueries");
    markRead = vi.fn<(channelId: string) => Promise<unknown>>(async () => {
      sentAt.push(Date.now() - start);
      return undefined;
    });
    viewing = "c1";
    claimed = "c1";
  });

  afterEach(() => {
    vi.useRealTimers();
    queryClient.clear();
  });

  const handler = () =>
    createChatActivityHandler({
      queryClient,
      viewerId: () => VIEWER,
      viewing: () => (viewing ? [viewing] : []),
      claimed: () => (claimed ? [claimed] : []),
      markRead,
    });

  test("a message a second for a minute sends at most ten stamps, the last after the newest message", async () => {
    const { handle } = handler();
    for (let second = 0; second < 60; second++) {
      handle(message("c1", OTHER));
      await vi.advanceTimersByTimeAsync(1_000);
    }
    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);

    expect(markRead.mock.calls.length).toBeLessThanOrEqual(10);
    expect(markRead.mock.calls.length).toBeGreaterThanOrEqual(7);
    // The newest message arrived at 59 s: a stamp lands after it.
    expect(sentAt.at(-1)).toBeGreaterThan(59_000);
    // Never two inside one window, which runs from when a stamp was queued:
    // the leading one waits out the coalescing window before it is sent.
    for (let i = 1; i < sentAt.length; i++) {
      expect(sentAt[i]! - sentAt[i - 1]!).toBeGreaterThanOrEqual(
        CHAT_READ_STAMP_INTERVAL_MS - CHAT_ACTIVITY_COALESCE_MS,
      );
    }
  });

  test("the first message after a quiet spell stamps at once (leading)", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  test("a held stamp holds the re-read with it, so the open channel never counts its own messages", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    invalidate.mockClear();

    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
  });

  test("a held stamp is dropped once the member has left the channel: leaving stamped it", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    handle(message("c1", OTHER));
    viewing = null;

    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(1);
  });

  test("flushStamps sends a held stamp at once, for the tab hiding", async () => {
    const { handle, flushStamps } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    handle(message("c1", OTHER));
    // Hidden: not looked at, but still the thread's channel.
    viewing = null;

    flushStamps();
    await vi.advanceTimersByTimeAsync(0);
    expect(markRead).toHaveBeenCalledTimes(2);
    // Nothing more when the window ends.
    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  test("a phone's app that closes sends its held stamp and reads nothing, nor for a message it was still waiting on", async () => {
    let closed = false;
    const { handle, flushStamps } = createChatActivityHandler({
      queryClient,
      viewerId: () => VIEWER,
      viewing: () => (viewing ? [viewing] : []),
      claimed: () => (claimed ? [claimed] : []),
      closed: () => closed,
      markRead,
    });
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    invalidate.mockClear();
    handle(message("c1", OTHER));
    handle(message("c2", OTHER));
    closed = true;
    viewing = null;

    flushStamps();
    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(2);
    expect(invalidate).not.toHaveBeenCalled();

    // Its return is told to it as a resync, which reads.
    closed = false;
    handle({ type: "resync" });
    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
  });

  test("a channel refused while the phone's app is closed is forgotten now, and the list read later", () => {
    const { handle } = createChatActivityHandler({
      queryClient,
      viewerId: () => VIEWER,
      viewing: () => [],
      closed: () => true,
      markRead,
    });
    handle({ type: "unavailable", channelId: "gone" });
    expect(isChannelGone("gone")).toBe(true);
    expect(invalidate.mock.calls.map(([filters]) => filters)).toEqual([
      expect.objectContaining({
        queryKey: CHANNEL_LIST_KEY,
        refetchType: "none",
      }),
      expect.objectContaining({ refetchType: "none" }),
    ]);
    markChannelBack("gone");
  });

  test("flushStamps drops a held stamp for a channel the member already left", async () => {
    const { handle, flushStamps } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    handle(message("c1", OTHER));
    // Left c1 (its thread stamped on the way out), then the tab hides.
    viewing = null;
    claimed = null;

    flushStamps();
    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(1);
  });

  test("a message elsewhere while a stamp is held re-reads the counts only once the held stamp lands", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    handle(message("c1", OTHER));
    invalidate.mockClear();

    handle(message("c2", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    // A read now would count the held message in the channel being read.
    expect(invalidate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
  });

  test("a re-read held behind a stamp that is then dropped still runs", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    handle(message("c1", OTHER));
    handle(message("c2", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    invalidate.mockClear();
    viewing = null;

    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
  });

  test("flushStamps with nothing held sends nothing", async () => {
    const { handle, flushStamps } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);

    flushStamps();
    await vi.advanceTimersByTimeAsync(0);
    expect(markRead).toHaveBeenCalledTimes(1);
  });

  test("a held stamp Mark unread then holds is never sent (#3723)", async () => {
    const { handle, flushStamps } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    handle(message("c1", OTHER));
    holdChannelUnread("c1");

    flushStamps();
    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(1);
    releaseChannelUnread("c1");
  });

  test("a resync is not throttled, and takes a held stamp's place", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    handle(message("c1", OTHER));
    handle({ type: "resync" });

    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  test("each channel has its own window", async () => {
    const { handle } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    viewing = "c2";
    handle(message("c2", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    expect(markRead.mock.calls.map(([id]) => id)).toEqual(["c1", "c2"]);
  });

  test("dispose drops a held stamp", async () => {
    const { handle, dispose } = handler();
    handle(message("c1", OTHER));
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS);
    handle(message("c1", OTHER));
    dispose();

    await vi.advanceTimersByTimeAsync(CHAT_READ_STAMP_INTERVAL_MS);
    expect(markRead).toHaveBeenCalledTimes(1);
  });
});
