"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import type { MessageActivity } from "@repo/chat-core/realtime-manager";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { useFrappClient } from "./use-frapp-client";
import { chatFeedDown, chatFeedUp, noteChatArrival } from "./chat-feed";
import { isChannelHeldUnread, trackActivityStamping } from "./read-cursor";
import { isChannelGone } from "./gone-record";
import {
  invalidateSharedConversations,
  sharedChannelIds,
} from "./shared-conversations-cache";
import {
  CHANNEL_LIST_KEY,
  CHANNEL_UNREAD_COUNTS_KEY,
  forgetChannel,
  invalidateChannelSummaries,
  invalidateChapterSummaries,
  type ChannelUnreadCount,
} from "./use-chat";

/** The ids `GET /v1/channels` or its unread counts hold, or nothing yet. */
function chapterChannelIds(queryClient: QueryClient): Set<string> {
  const listed = queryClient.getQueryData<{ id: string }[]>(CHANNEL_LIST_KEY);
  const counted = queryClient.getQueryData<ChannelUnreadCount[]>(
    CHANNEL_UNREAD_COUNTS_KEY,
  );
  return new Set([
    ...(listed ?? []).map((row) => row.id),
    ...(counted ?? []).map((row) => row.channel_id),
  ]);
}

/**
 * Reads again the summaries the touched channels are drawn from: the
 * chapter's own, the conversations between chapters, or both for a channel
 * neither holds, which may be new to either. `requests` reads the shared list
 * whatever was touched. So a message in a busy chapter
 * channel costs no read of the shared list, nor the other way round.
 *
 * The inbox also reports the member's other chapters. A channel that a full
 * re-read still didn't list is one of those, and is passed over until what
 * this chapter lists changes.
 */
function createSummaryRefresh(
  queryClient: QueryClient,
): (touched: ReadonlySet<string> | "all", requests: boolean) => void {
  let elsewhere = { among: "", ids: new Set<string>() };
  const updates = () =>
    [CHANNEL_UNREAD_COUNTS_KEY, SHARED_CONVERSATIONS_KEY].map(
      (key) => queryClient.getQueryState(key)?.dataUpdateCount ?? 0,
    );
  return (touched, requests) => {
    if (touched === "all") {
      invalidateChannelSummaries(queryClient);
      return;
    }
    const chapter = chapterChannelIds(queryClient);
    const shared = new Set(sharedChannelIds(queryClient));
    const listed = () =>
      [
        ...chapterChannelIds(queryClient),
        ...sharedChannelIds(queryClient),
      ].sort();
    const unknown = [...touched].filter(
      (id) => !chapter.has(id) && !shared.has(id),
    );
    const skipped =
      unknown.length > 0 && elsewhere.among === listed().join()
        ? elsewhere.ids
        : new Set<string>();
    const fresh = unknown.filter((id) => !skipped.has(id));
    if (fresh.length === 0) {
      if ([...touched].some((id) => chapter.has(id))) {
        invalidateChapterSummaries(queryClient);
      }
      if (requests || [...touched].some((id) => shared.has(id))) {
        void invalidateSharedConversations(queryClient);
      }
      return;
    }
    const before = updates();
    void invalidateChannelSummaries(queryClient).then(() => {
      // A read that failed, or that nothing on screen asked for, says nothing.
      if (updates().some((count, at) => count <= before[at]!)) return;
      const now = listed();
      const missing = fresh.filter((id) => !now.includes(id));
      if (missing.length === 0) return;
      elsewhere = {
        among: now.join(),
        ids: new Set([...skipped, ...missing]),
      };
    });
  };
}

/** What the chat realtime manager reports about traffic outside the open thread. */
export type ChatActivity = MessageActivity;

/**
 * How long activity is gathered before it is acted on. A burst (three quick
 * messages, a rejoin plus the rows behind it) becomes one round of reads,
 * and a single message still lands well inside the ~1s the member expects
 * (#3698).
 */
export const CHAT_ACTIVITY_COALESCE_MS = 250;

/**
 * How long after the inbox's first join the handler waits for a read of the
 * unread counts to start before it starts one itself (#4961). A read that
 * starts after the join counts every message the join could have missed.
 * Opening a thread stamps it read, and the stamp zeroes that channel's count
 * in place without re-reading the rest (#7465), so a cold open onto a thread,
 * like a cold open anywhere else (another web page, the phone's chat home),
 * pays this one read of the counts and previews to close the gap.
 */
export const CHAT_JOIN_CHECK_MS = 1_000;

/**
 * The least time between two read stamps the activity handler sends for one
 * channel while the member keeps looking at it (#5937). The first message
 * after a quiet spell stamps at once (leading); what arrives inside the window
 * is stamped once when it ends (trailing), so the newest message is always
 * stamped. A message a second for a minute is then about eight writes, not
 * sixty. Mark-read's own route allows a member 30 writes a minute (each route
 * counts on its own, `docs/guides/api-architecture.md`), and a stamp it refused
 * left the channel counting messages the member had read. Leaving the channel
 * stamps at once (the thread's own stamp on the way out), and so does the tab
 * or app going out of view ({@link flushChatReadStamps}).
 */
export const CHAT_READ_STAMP_INTERVAL_MS = 8_000;

/*
  The channels on screen right now, process-wide, in the order they were
  claimed. The web can show two; the phone shows one.

  Not "subscribed": a mobile thread stays mounted and subscribed under a screen
  pushed over it (another thread, an event), and a web conversation under what
  covers it, and a message there is not on screen. Each claims this as it comes
  on screen and releases it as it leaves.
*/
const viewed = new Set<{ channelId: string; settled: boolean }>();

const viewedHearers = new Set<(channelId: string) => void>();

/** Hears each thread as it comes on screen, until what it returns is run. */
export function onChannelViewed(hear: (channelId: string) => void): () => void {
  viewedHearers.add(hear);
  return () => void viewedHearers.delete(hear);
}

/**
 * Says `channelId` is a thread on screen until the returned release runs.
 * Call it as the thread comes on screen, and release where it stamps on blur.
 *
 * `settled: false` is a thread that may only be passed through (#8804): what
 * lands in it isn't read until {@link settleViewedChannel}.
 */
export function claimViewedChannel(
  channelId: string,
  { settled = true }: { settled?: boolean } = {},
): () => void {
  const claim = { channelId, settled };
  viewed.add(claim);
  for (const hear of [...viewedHearers]) hear(channelId);
  return () => {
    viewed.delete(claim);
  };
}

/** Says the member stayed on `channelId`, so what lands there now is read. */
export function settleViewedChannel(channelId: string): void {
  for (const claim of viewed) {
    if (claim.channelId === channelId) claim.settled = true;
  }
}

/** The channel a thread screen claimed last, or `null`. */
export function viewedChannelId(): string | null {
  return [...viewed].at(-1)?.channelId ?? null;
}

/** Whether a thread on screen now shows `channelId`. */
export function isChannelViewed(channelId: string): boolean {
  return [...viewed].some((claim) => claim.channelId === channelId);
}

/** The claimed channels the member has stayed on. */
export function readingChannelIds(): readonly string[] {
  return [...viewed]
    .filter((claim) => claim.settled)
    .map((claim) => claim.channelId);
}

export interface ChatActivityHandlerOptions {
  queryClient: QueryClient;
  /** `users.id` of the signed-in member, read at the time of each message. */
  viewerId: () => string | null;
  /**
   * The channels the member is looking at right now (their threads on screen,
   * and the app or tab in front of them). Only there does a message count as
   * read.
   */
  viewing: () => readonly string[];
  /** `POST /v1/channels/{id}/read`; its result is not read. */
  markRead: (channelId: string) => Promise<unknown>;
  delayMs?: number;
  /** {@link CHAT_JOIN_CHECK_MS}, overridable for tests. */
  joinCheckMs?: number;
  /** {@link CHAT_READ_STAMP_INTERVAL_MS}, overridable for tests. */
  stampIntervalMs?: number;
  /**
   * The channels the member stayed on, whether or not the app is in front
   * ({@link readingChannelIds}, the default). A held stamp is sent on the way
   * out of view only for a channel still claimed: one the member already left
   * was stamped as they left it.
   */
  claimed?: () => readonly string[];
  /**
   * The phone's app is closed (`ChatRealtimeManager.pause`), so nothing is
   * read: the `resync` of its return reads both summaries. Left out on web,
   * where a hidden tab keeps its unread count.
   */
  closed?: () => boolean;
}

export interface ChatActivityHandler {
  handle: (activity: ChatActivity) => void;
  /**
   * Sends now every stamp the throttle is holding back (#5937), for the
   * moment the member stops looking: the tab or app goes out of view.
   */
  flushStamps: () => void;
  /** Drops anything pending; nothing is read or written after it. */
  dispose: () => void;
}

/**
 * Keeps the per-channel summaries live (#3698): `GET /v1/channels/unread`,
 * which drives every unread badge, the app badge and the rail's bold rows,
 * `GET /v1/channels/latest`, which orders and previews the Messages screen,
 * and `GET /v1/shared-conversations`, which carries both for the
 * conversations between chapters. A round reads only the ones its messages
 * are in ({@link createSummaryRefresh}).
 *
 * - A message from someone else in the thread the member is looking at
 *   re-stamps that channel's read cursor before the summaries are read again.
 *   Without the stamp the next count would light up the very channel the
 *   member is reading (the cursor was stamped when it opened, before this
 *   message). At most one stamp per channel per
 *   {@link CHAT_READ_STAMP_INTERVAL_MS} (#5937): the first at once, the
 *   rest held and sent once, at the end of the window, if the member is
 *   still looking. Every re-read of the summaries waits while a stamp is
 *   held (a message elsewhere lights its badge up to one window late), so
 *   this handler never reads the open channel's count behind its newest
 *   message. A read the counts query starts itself (stale, window focus) can
 *   still, until the held stamp lands.
 * - A `changed` (an edit or delete, #4442) reads them again and stamps
 *   nothing: no new message arrived to be read.
 * - A `requests` reads the conversations between chapters, whose list holds
 *   the requests too.
 * - Anything else reads them again.
 * - A `resync` reads every summary again, and first re-stamps the channel being looked
 *   at: whatever arrived in it while the app was away, the member is now
 *   looking at, and nothing else would stamp it until they leave.
 * - A `joined` (the inbox's first join, nothing dropped) is a resync only if
 *   the counts were read, or were being read, before the join and no read of
 *   them starts within {@link CHAT_JOIN_CHECK_MS} after it (#4961). A message
 *   that landed between the counts' read and the join reached no inbox, and
 *   only a read that starts after the join is sure to count it. Counts never
 *   read yet need nothing: their first read starts after the join. A message
 *   in that gap in the channel being looked at may still count as unread
 *   until the member leaves it; it is on screen, and its rail row shows no
 *   badge while it is the active channel. The conversations between chapters
 *   are checked the same way, on their own read.
 *
 * - A `dropped` reads and stamps nothing: it is `chat-feed.ts`'s, which keeps
 *   what the feed can vouch for.
 * - An `unavailable` (Realtime refused a channel the member may no longer
 *   read, #5765) reads the channel list again at once, with everything under
 *   it except that channel's own reads (`forgetChannel`, #5936): a deleted
 *   channel leaves the rail, and a thread whose channel is gone closes. It is rare (one per refused channel per token), so it isn't
 *   coalesced.
 *
 * A round's stamps wait for every earlier round's, so a slow stamp can't be
 * overtaken by a later round's re-read that would count the message as unread.
 * The re-reads themselves aren't waited on: a slow or retrying summary read
 * must not hold back the next message's update.
 *
 * Message traffic invalidates those keys exactly, never the `["channels"]`
 * prefix, which would also re-read the channel list, its categories and every
 * open channel's detail on every message in the chapter. Only `unavailable`,
 * which says the channel set itself changed, reads the prefix.
 */
export function createChatActivityHandler(
  options: ChatActivityHandlerOptions,
): ChatActivityHandler {
  const delayMs = options.delayMs ?? CHAT_ACTIVITY_COALESCE_MS;
  const joinCheckMs = options.joinCheckMs ?? CHAT_JOIN_CHECK_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Ends the pending `joined` check, if any. */
  let stopJoinCheck = () => {};
  /** The channels whose summaries are out of date, or every one. */
  let touched: Set<string> | "all" = new Set();
  const touch = (channelId: string) => {
    if (touched !== "all") touched.add(channelId);
  };
  /** Whether a request between chapters changed, which no channel says. */
  let requests = false;
  const isTouched = () => touched === "all" || touched.size > 0 || requests;
  const refreshSummaries = createSummaryRefresh(options.queryClient);
  const stamps = new Set<string>();
  let disposed = false;
  const closed = options.closed ?? (() => false);
  const stampIntervalMs =
    options.stampIntervalMs ?? CHAT_READ_STAMP_INTERVAL_MS;
  const claimed = options.claimed ?? readingChannelIds;
  /** When each channel's latest stamp was queued, for the throttle. */
  const lastStampAt = new Map<string, number>();
  /** Stamps the throttle is holding, each sent when its window ends. */
  const heldStamps = new Map<string, ReturnType<typeof setTimeout>>();
  /** The stamps in flight, which the next round's stamps wait on. */
  let stamping: Promise<void> = Promise.resolve();

  const round = async () => {
    // A channel Mark unread is holding sends nothing, even a stamp queued
    // before the hold (#3723).
    const toStamp = [...stamps].filter((id) => !isChannelHeldUnread(id));
    stamps.clear();
    toStamp.forEach(touch);
    // A failed stamp still re-reads: the count is then the server's honest
    // answer, which is better than a badge left stale.
    await Promise.allSettled(toStamp.map((id) => options.markRead(id)));
    // Asked here, where every way to a read ends, the stamps sent on leaving
    // and a round that was already waiting included.
    if (disposed || !isTouched() || closed()) return;
    // A stamp the throttle holds is behind the message it is for, so a read
    // of the counts now would count that message in the channel being read.
    // The re-read waits for the held stamp's round, at most one window
    // (#5937), or for the stamp being dropped.
    if (heldStamps.size > 0) return;
    refreshSummaries(touched, requests);
    touched = new Set();
    requests = false;
  };

  const flush = () => {
    timer = null;
    // Taken now, at the end of the coalescing window; what arrives while the
    // previous round is still running joins this round.
    stamping = stamping.then(round, round);
    trackActivityStamping(stamping);
  };

  /*
    Decides, `joinCheckMs` after the join, whether a read under `queryKey`
    started after it, and calls `missed` when none did. Such a read is seen
    two ways:
    - a `fetch` action, dispatched when a read starts on an idle query;
    - a promise other than the one in flight at the join. A refetch that
      cancels and replaces a running one dispatches no `fetch` action, but
      each request runs in a fresh retryer, whose promise `query.promise` is
      until it settles, its `success` included.
    A read already in flight at the join is shared, not restarted, and keeps
    its promise: it may have read the server before the join, so it doesn't
    count.

    When no read started after the join, the resync's invalidation must not
    be folded into a read still running from before it: a query with no data
    yet hands an invalidation the running promise and sends nothing new. So
    the resync waits for that read to settle first.
  */
  const checkRead = (queryKey: QueryKey, missed: () => void): (() => void) => {
    const cache = options.queryClient.getQueryCache();
    const read = cache.find({ queryKey, exact: true });
    const neverRead =
      !read ||
      (read.state.dataUpdatedAt === 0 && read.state.fetchStatus === "idle");
    if (neverRead) return () => {};
    const promiseAtJoin = read.promise;
    let readSinceJoin = false;
    const sentSinceJoin = () =>
      readSinceJoin ||
      (read.promise !== undefined && read.promise !== promiseAtJoin) ||
      cache.find({ queryKey, exact: true }) !== read;
    const unsubscribe = cache.subscribe((event) => {
      if (event.type !== "updated" || event.query !== read) return;
      if (
        event.action.type === "fetch" ||
        (event.action.type === "success" && read.promise !== promiseAtJoin)
      ) {
        readSinceJoin = true;
        stop();
      }
    });
    let stopped = false;
    const timeout = setTimeout(() => {
      const settle = () => {
        const isMissed = !stopped && !sentSinceJoin();
        stop();
        if (isMissed) missed();
      };
      const running =
        !sentSinceJoin() && read.state.fetchStatus === "fetching"
          ? read.promise
          : undefined;
      if (running) running.then(settle, settle);
      else settle();
    }, joinCheckMs);
    const stop = () => {
      stopped = true;
      unsubscribe();
      clearTimeout(timeout);
    };
    return stop;
  };

  const checkJoin = () => {
    stopJoinCheck();
    const stopUnread = checkRead(CHANNEL_UNREAD_COUNTS_KEY, () =>
      handle({ type: "resync" }),
    );
    const stopShared = checkRead(SHARED_CONVERSATIONS_KEY, () => {
      sharedChannelIds(options.queryClient).forEach(touch);
      timer ??= setTimeout(flush, delayMs);
    });
    stopJoinCheck = () => {
      stopUnread();
      stopShared();
    };
  };

  /** Queues a stamp for the next round, ending any the throttle holds. */
  const stampNow = (channelId: string) => {
    const held = heldStamps.get(channelId);
    if (held) clearTimeout(held);
    heldStamps.delete(channelId);
    lastStampAt.set(channelId, Date.now());
    stamps.add(channelId);
  };

  /*
    Leading and trailing per channel (#5937). A stamp already queued for this
    round, or held for the window's end, takes in this message too: it stamps
    to server `now()` when it lands, which is after the message.
  */
  const stampThrottled = (channelId: string) => {
    if (stamps.has(channelId) || heldStamps.has(channelId)) return;
    const last = lastStampAt.get(channelId);
    const now = Date.now();
    if (last === undefined || now - last >= stampIntervalMs) {
      stampNow(channelId);
      timer ??= setTimeout(flush, delayMs);
      return;
    }
    heldStamps.set(
      channelId,
      setTimeout(
        () => {
          heldStamps.delete(channelId);
          if (disposed) return;
          // No longer looked at: leaving stamped on the way out (the thread's
          // own stamp), and the tab or app going out of view sent this through
          // `flushStamps`. Stamping now would read what arrived since, unseen.
          // A re-read the held stamp deferred still runs.
          if (options.viewing().includes(channelId)) stampNow(channelId);
          else if (!isTouched()) return;
          timer ??= setTimeout(flush, 0);
        },
        last + stampIntervalMs - now,
      ),
    );
  };

  const flushStamps = () => {
    if (disposed || heldStamps.size === 0) return;
    const stillClaimed = claimed();
    for (const [channelId, held] of [...heldStamps]) {
      // A channel left already was stamped as the member left it; stamping it
      // now would read what arrived since, unseen.
      if (stillClaimed.includes(channelId)) {
        stampNow(channelId);
      } else {
        clearTimeout(held);
        heldStamps.delete(channelId);
      }
    }
    if (stamps.size === 0 && !isTouched()) return;
    if (timer) clearTimeout(timer);
    flush();
  };

  const handle = (activity: ChatActivity) => {
    if (disposed) return;
    if (activity.type === "unavailable") {
      // Its own reads stop rather than being read again into refusals
      // (#5936); the rest of the channel set is read again.
      forgetChannel(options.queryClient, activity.channelId, {
        later: closed(),
      });
      return;
    }
    if (activity.type === "dropped") return;
    if (activity.type === "joined") {
      checkJoin();
      return;
    }
    if (activity.type === "resync") {
      touched = "all";
      // Not throttled: it is rare (a rejoin, a return to the foreground), and
      // what arrived while away has to be read at once.
      options.viewing().forEach(stampNow);
    } else if (activity.type === "requests") {
      requests = true;
    } else if (activity.type === "changed") {
      touch(activity.channelId);
    } else {
      const viewerId = options.viewerId();
      const fromSomeoneElse =
        activity.senderId !== null && activity.senderId !== viewerId;
      if (fromSomeoneElse && options.viewing().includes(activity.channelId)) {
        // Queues its own round when it stamps at once.
        stampThrottled(activity.channelId);
        return;
      }
      touch(activity.channelId);
    }
    timer ??= setTimeout(flush, delayMs);
  };

  const dispose = () => {
    disposed = true;
    stopJoinCheck();
    if (timer) clearTimeout(timer);
    timer = null;
    for (const held of heldStamps.values()) clearTimeout(held);
    heldStamps.clear();
    stamps.clear();
    touched = new Set();
    requests = false;
  };

  return { handle, flushStamps, dispose };
}

/** Keeps what the feed can vouch for (`chat-feed.ts`). `viewerId` is the signed-in member. */
export function trackChatFeed(
  activity: ChatActivity,
  viewerId: string | null,
): void {
  if (activity.type === "dropped") chatFeedDown();
  else if (activity.type === "joined" || activity.type === "resync") {
    chatFeedUp();
  } else if (
    activity.type === "message" &&
    // One with no sender (an archive or system line) counts as unread too.
    (activity.senderId === null || activity.senderId !== viewerId)
  ) {
    noteChatArrival(activity.channelId);
  }
}

/** The handlers `useChatActivityHandler` has bound, for {@link flushChatReadStamps}. */
const boundHandlers = new Set<ChatActivityHandler>();

/**
 * Sends the read stamps the activity handler is holding back (#5937). Call
 * when the tab hides (web) or the app leaves the foreground (mobile): the
 * member stops looking at the open channel then, and a held stamp would
 * otherwise be dropped, leaving what they read counted as unread.
 */
export function flushChatReadStamps(): void {
  for (const handler of boundHandlers) handler.flushStamps();
}

/**
 * {@link createChatActivityHandler} bound to the app's query and API clients,
 * as the `onMessageActivity` both clients configure the realtime manager with.
 * The member is viewing a channel when its thread has claimed it
 * ({@link claimViewedChannel}), the member has stayed on it, and
 * `isForeground()` says the app or tab is in front of them.
 *
 * The returned function keeps its identity for the life of the component, so
 * a `configure` effect keyed on it doesn't re-run per render; the viewer and
 * the foreground check are read through refs at the time of each message.
 * So is `isClosed`, the phone's ({@link ChatActivityHandlerOptions.closed}).
 */
export function useChatActivityHandler(
  viewerId: string | null,
  isForeground: () => boolean,
  isClosed?: () => boolean,
): (activity: ChatActivity) => void {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const viewerRef = useRef(viewerId);
  const foregroundRef = useRef(isForeground);
  const closedRef = useRef(isClosed);
  useEffect(() => {
    viewerRef.current = viewerId;
    foregroundRef.current = isForeground;
    closedRef.current = isClosed;
  }, [viewerId, isForeground, isClosed]);

  const handlerRef = useRef<ChatActivityHandler | null>(null);
  useEffect(() => {
    const handler = createChatActivityHandler({
      queryClient,
      viewerId: () => viewerRef.current,
      viewing: () => (foregroundRef.current() ? readingChannelIds() : []),
      closed: () => closedRef.current?.() ?? false,
      markRead: async (id) => {
        // A channel seen to go gets no stamp (#5936).
        if (isChannelGone(id)) return;
        const { error } = await client.POST("/v1/channels/{id}/read", {
          params: { path: { id } },
        });
        if (error) throw error;
      },
    });
    handlerRef.current = handler;
    boundHandlers.add(handler);
    return () => {
      boundHandlers.delete(handler);
      handler.dispose();
      if (handlerRef.current === handler) handlerRef.current = null;
    };
  }, [queryClient, client]);
  // Activity reported before the effect above has run is dropped: the
  // summaries it would refresh are being read for the first time anyway.
  // The feed's own state is kept all the same: it outlives any one handler,
  // and the manager reports its last drop as the shell unmounts.
  return useCallback((activity: ChatActivity) => {
    trackChatFeed(activity, viewerRef.current);
    handlerRef.current?.handle(activity);
  }, []);
}
