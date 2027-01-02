/**
 * Singleton realtime manager for chat.
 *
 * Responsibilities:
 *   - Per visible channel: Postgres Changes on `chat_messages` (filtered by
 *     channel_id) → `mergeServerRow` into the normalized cache. A merged row
 *     (live or backfilled) also evicts the persisted heavy-command notice its
 *     sender filed under its `client_message_id` (`heavy-command-notices.ts`,
 *     #1909). Also, per channel, Broadcast for typing and Realtime Presence
 *     (`track`) for presence.
 *   - One private Broadcast topic per member (`inboxTopic`, #5754) that the
 *     database sends to: every new, edited or deleted message in a channel
 *     the member may read, as ids and times, and every reaction and vote,
 *     as rows. Who gets a signal is decided as the row is written, so there
 *     is nothing to filter here. Messages are reported to
 *     `ctx.onMessageActivity` so the client can keep unread badges, the
 *     Messages order and its latest lines live; its rejoins, and `resume()`
 *     (the app back in the foreground), report a `resync`. Actions go to the
 *     caches of the channel they are in, if it is subscribed; one on a
 *     message no cache holds is intentionally dropped. Nothing here reads
 *     back the actions written while the topic was down: the backfill reads
 *     message rows only (#3039).
 *   - Aggregates per-channel subscribe status into `"live" | "polling" |
 *     "reconnecting" | "offline"` for the UI "Reconnecting…" pill, with
 *     exponential backoff (1→2→4→8→16→30s capped) on
 *     `CHANNEL_ERROR`/`TIMED_OUT`. A join Realtime goes on refusing because
 *     the member may not read the channel is not a drop: it stops being asked
 *     for and is reported `unavailable` (#5765, `markUnavailable`).
 *   - Degrades to a REST polling fallback when any subscribed channel (other
 *     than an `unavailable` one) has been non-live for longer than
 *     `POLL_DEGRADE_AFTER_MS`, re-running the same
 *     backfill every `POLL_INTERVAL_MS` until Realtime recovers
 *     (`spec/ui/resilience/message-delivery.md#receiving-messages-realtime`). Reconnect backoff keeps running
 *     underneath, so polling is a stopgap, never a replacement.
 *   - For every channel attach — both the initial join and every reconnect —
 *     **resubscribe first** (so any live row between backfill and re-attach
 *     goes through the same idempotent merge), **then** REST-backfill since
 *     the last confirmed message id (persisted per channel through the
 *     `KeyValueStore` port — `localStorage` on web).
 *     Both paths run the backfill from the single `SUBSCRIBED` callback so
 *     the listener is genuinely attached before the backfill request fires.
 *     Subscribe-then-backfill tolerates a harmless overlap (dedup by id)
 *     instead of risking a gap.
 *
 * Channels are ref-counted, so the sidebar can pre-subscribe for unread
 * counts without the timeline tearing the subscription down.
 *
 * Topic reuse is the sharp edge here. `supabase.channel(topic)` returns the
 * **existing** instance while one is still registered under that topic, and
 * `removeChannel()` is async — so re-creating a channel before its predecessor
 * finished leaving hands back the old, already-subscribed instance, and
 * `.on("postgres_changes", …)` on it throws. Every attach therefore goes
 * through `releaseTopic` first (see `attachChannel`). The topic string itself
 * is a cross-service contract — the push worker reads presence on the same
 * `chat:channel:<id>` topic — so it must stay stable; freeing the
 * topic, not re-keying it, is the fix.
 */

import {
  hashKey,
  type QueryCache,
  type QueryClient,
} from "@tanstack/react-query";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import type {
  RealtimeChannel,
  RealtimePostgresChangesPayload,
  SupabaseClient,
} from "@supabase/supabase-js";
import {
  applyReactionDelete,
  applyActionUpdate,
  applyReactionInsert,
  cacheFromPage,
  dropUnreadThrough,
  holdsServerRow,
  mergeHeldPage,
  mergeServerRow,
  mergeSincePage,
  patchLoadedCache,
  removeMessage,
  writeConversationCache,
} from "./cache";
import type { FrappApiClient } from "./chat-client";
import {
  FIRST_PAGE_LIMIT,
  readMessageRows,
  SinceCursorNotFoundError,
  type HistoryPageQuery,
} from "./history";
import {
  CHAT_MESSAGE_QUERY_ROOT,
  chatMessagesKey,
  chatThreadIds,
  chatThreadRepliesIds,
  type ChannelCache,
  type RawChatMessage,
  type RawChatMessageAction,
} from "./types";
import {
  browserKeyValueStore,
  browserNetworkState,
  type KeyValueStore,
  type NetworkState,
} from "./adapters";
import {
  isTopicOccupied as isRealtimeTopicOccupied,
  releaseTopic as releaseRealtimeTopic,
} from "./topic-registry";
import { dropNotices } from "./heavy-command-notices";
import {
  isJoinDenied,
  onAccessTokenChange,
  REFUSAL_CONFIRM_MS,
} from "./join-denied";
import { realtimeAuthPending } from "./realtime-auth";
import { compareInstants } from "./instant-order";
import {
  CHAT_ACTION_EVENT,
  CHAT_MESSAGE_EVENT,
  CHAT_REQUESTS_EVENT,
  inboxTopic,
  type ChatActionSignal,
  type ChatMessageSignal,
  type SignalledMessage,
} from "./change-topics";

export type ConnectionStatus = "live" | "polling" | "reconnecting" | "offline";

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;
const LAST_SEEN_PREFIX = "chat:lastSeen:";

/**
 * How long a channel may sit non-live before we stop waiting on Realtime and
 * start pulling messages over REST. What polling must keep to:
 * `spec/ui/resilience/message-delivery.md#receiving-messages-realtime`.
 */
export const POLL_DEGRADE_AFTER_MS = 10_000;

/** How often to poll for new messages once degraded. */
export const POLL_INTERVAL_MS = 5_000;

/**
 * Nobody typing: what `getTypingUsers` returns for a channel nobody holds, and
 * what a hook shows with no channel open. One identity, never mutated.
 */
export const NO_TYPING_USERS: readonly string[] = Object.freeze([]);

/**
 * Rows per backfill read after a cursor, reconnect and poll alike. The read
 * is the newest `limit` rows after the cursor, so a page this full may not
 * reach back to it, and is merged as one that may not (`mergeSincePage`,
 * #2807). With no cursor the read is the newest page, at the size the
 * channel query reads it (`FIRST_PAGE_LIMIT`), so it brings no row that page
 * and its reactions don't already cover.
 */
export const BACKFILL_PAGE_LIMIT = 100;

/** One backfill read: after `since` when there is a cursor, else the newest page. */
type BackfillQuery = Pick<HistoryPageQuery, "since" | "limit">;

/**
 * Message rows only. Throws `SinceCursorNotFoundError` when the server holds
 * no message by the cursor in that channel; the manager then drops the
 * cursor and reads the newest page.
 */
export interface BackfillFetcher {
  (channelId: string, query: BackfillQuery): Promise<RawChatMessage[]>;
}

/** The backfill read both clients configure the manager with. */
export function createBackfillFetcher(
  apiClient: FrappApiClient,
): BackfillFetcher {
  return (channelId, query) => readMessageRows(apiClient, channelId, query);
}

interface ManagerContext {
  queryClient: QueryClient;
  supabase: SupabaseClient;
  backfill: BackfillFetcher;
  /**
   * Viewer's app user id, used for Supabase Realtime Presence tracking on
   * the `chat:channel:<id>` topic. The push worker reads the same
   * topic via service role to skip recipients currently in the channel.
   * `null` / omitted disables presence tracking (e.g. signed-out tabs and
   * tests that don't need it).
   */
  viewerId?: string | null;
  /**
   * Platform ports. Omitted fields fall back to the browser implementations
   * (`localStorage`, `navigator.onLine` + window online/offline events) —
   * web runs on the defaults; mobile injects both.
   */
  kv?: KeyValueStore;
  net?: NetworkState;
  /**
   * Told about chat traffic outside the open thread (#3698), so a client can
   * keep what summarizes every channel live: unread badges, the Messages
   * order, the app badge. See {@link MessageActivity}. Optional; called from
   * inside a realtime frame dispatch, so it must not throw (the manager
   * contains it if it does) and should coalesce its own work.
   */
  onMessageActivity?: (activity: MessageActivity) => void;
}

/**
 * What the inbox channel saw.
 *
 * - `message`: a new message the viewer may read landed in `channelId`. If
 *   this client has that channel subscribed, its thread merged the row itself;
 *   the activity is about everything that summarizes channels. Whether the
 *   member is looking at it is the client's to say: a subscribed thread can be
 *   mounted under another screen.
 * - `changed`: message `messageId` in `channelId` was edited or deleted
 *   (#4442). Its channel's latest line and unread count may have changed;
 *   nothing new arrived, so nothing is to be marked read. A phone takes a
 *   deleted message's push out of its tray by the id (#4470).
 * - `requests`: a request between chapters was sent, accepted or otherwise
 *   changed, so the list they are in is out of date.
 * - `resync`: the manager may have missed messages (the inbox rejoined after a
 *   drop, or the app came back from the background) and anything derived from
 *   them should be read again.
 * - `joined`: the inbox's first join went straight through. Nothing was
 *   dropped, but a message that landed after the summaries were read and
 *   before this join reached no one (#4961). The client decides whether to
 *   read them again (`createChatActivityHandler` in `@repo/hooks`).
 * - `dropped`: the inbox stopped delivering, or the device went offline.
 *   Nothing is to be read again yet: the rejoin's `resync` says when.
 * - `unavailable`: Realtime went on refusing `channelId`'s join because the
 *   member may not read it (#5765): it was deleted, or their access went. The
 *   manager has stopped asking for it; the client reads the channel list
 *   again, so a deleted channel leaves the rail, and the open thread says it
 *   is gone (`isUnavailable`).
 */
export type MessageActivity =
  | {
      type: "message";
      channelId: string;
      senderId: string | null;
    }
  | {
      type: "changed";
      channelId: string;
      messageId: string;
      /** Soft-deleted, rather than edited. */
      deleted: boolean;
    }
  | { type: "requests" }
  | { type: "resync" }
  | { type: "joined" }
  | { type: "dropped" }
  | { type: "unavailable"; channelId: string };

/**
 * The query key `useChannels` (`@repo/hooks`, `CHANNEL_LIST_KEY`) caches the
 * channel list under, restated because this package does not depend on
 * `@repo/hooks`. The manager watches it so a channel Realtime refused is asked for
 * again once the list shows it again (#5765).
 */
export const CHANNEL_LIST_QUERY_KEY = ["channels"] as const;

/** The ids in a cached channel list; nothing for a shape that holds none. */
function idsIn(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  return (rows as ({ id?: unknown } | null)[]).flatMap((row) =>
    typeof row?.id === "string" ? [row.id] : [],
  );
}

/** The ids in the cached conversations between chapters (`SHARED_CONVERSATIONS_KEY`). */
function sharedIdsIn(data: unknown): string[] {
  const { councils, direct, groups } = (data ?? {}) as {
    councils?: unknown;
    direct?: unknown;
    groups?: unknown;
  };
  const theirs = Array.isArray(councils)
    ? (councils as ({ channels?: unknown } | null)[])
    : [];
  return [
    ...idsIn(direct),
    ...idsIn(groups),
    ...theirs.flatMap((council) => idsIn(council?.channels)),
  ];
}

/**
 * How often `resume()`'s probe looks at the socket's outstanding heartbeat. A
 * heartbeat seen pending at two looks in a row has gone unanswered for at
 * least this long, and the socket is declared dead. Realtime only notices a
 * socket the OS cut when a heartbeat goes unanswered, on its own schedule up
 * to 50s after the app is back; the probe brings it to a few of these. A live
 * link answers in well under a second, so this leaves a congested one room.
 */
export const RESUME_PROBE_MS = 4_000;

/** How many looks the probe takes before leaving the socket to Realtime. */
export const RESUME_PROBE_LOOKS = 3;

/**
 * How long a message the inbox reported is given to arrive on its own
 * thread's subscription before the thread reads it (`healSkippedBackfill`).
 * The two travel by different roads, and the inbox's is the faster one.
 */
export const HEAL_GRACE_MS = 2_000;

/**
 * How long a reaction or vote on a message no cache holds is kept, in case it
 * overtook its message on the way (`applyAction`).
 */
export const EARLY_ACTION_MS = 10_000;

/**
 * Holds a thread's `SUBSCRIBED` until the server says its `postgres_changes`
 * are streaming (#5022). Without it Realtime reports `SUBSCRIBED` once the
 * channel itself has joined, which can come before the replication behind it
 * is live, and a row written in between reaches no one: the thread's
 * gap-recovery read has already run on that `SUBSCRIBED`, which it treats as
 * "every row from here on arrives", so this is what makes that true. Against
 * local Realtime (v2.130.0), the first join after a restart missed a row
 * written straight after its `SUBSCRIBED` in three tries out of three without
 * this and in none of two with it, which held that `SUBSCRIBED` back
 * 200–350 ms.
 *
 * If the stream can't be set up, the join fails with `CHANNEL_ERROR` instead
 * (`PostgresChangesSubscribeTimeout`). That lands about 20 s in: the server's
 * wait (15 s by default) plus the few seconds it pauses before refusing, and
 * realtime-js stretches the join's own timeout to 25 s to outlast it. A
 * thread then goes to the reconnect backoff and, past
 * `POLL_DEGRADE_AFTER_MS`, the polling fallback, as with any failed join. A
 * thread's typing and presence ride the same join, so they go down with it; a
 * member not receiving the channel live then gets its pushes, which is right.
 * A server too old to know the option ignores it and reports `SUBSCRIBED`
 * early, as before.
 *
 * The inbox binds no `postgres_changes`, so it has nothing to wait for. After
 * a Realtime restart it can miss what is written in the first instant after
 * its `SUBSCRIBED` (measured 2026-12-23: a write at once was lost, one 30 ms
 * later was not), which the read its `joined` or `resync` leads to covers.
 */
const STREAMING_JOIN = { wait: true } as const;

/** The broadcast event for typing inside a message thread (#3785). */
const THREAD_TYPING_EVENT = "thread_typing";

/**
 * A `postgres_changes` row, stripped of anything that would let it read as
 * server-evaluated for the viewer (#2315).
 *
 * `sender_blocked` is how a REST row says the server ran the viewer's block
 * list over it, and its presence is what `normalizeRow` turns into
 * `ChatMessage._blockEvaluated`. An echo is the raw table row, delivered with
 * no viewer attached, so it can vouch for nothing. It carries no such key
 * today — `chat_messages` has no such column — which is exactly why this is
 * enforced here rather than assumed: the one path that knows a row arrived by
 * echo is the one that must say so, and an echo that read as evaluated would
 * render in the clear while the block list is loading or unavailable.
 */
function asEcho(row: RawChatMessage): RawChatMessage {
  if (!("sender_blocked" in row)) return row;
  const echo = { ...row };
  delete echo.sender_blocked;
  return echo;
}

interface NewestReadHandle {
  complete: (newestMessageId: string | null) => void;
  fail: () => void;
}

interface NewestReadState {
  seq: number;
  status: "in-flight" | "completed";
  inboxLive: boolean;
  inboxEpoch: number;
  activityEpoch: number;
  startedWhileLive: boolean;
  subscribedDuringRead: boolean;
  subscribedInboxLive: boolean;
  subscribedInboxEpoch: number;
  subscribedActivityEpoch: number;
}

interface CleanExitWitness {
  inboxEpoch: number;
  activityEpoch: number;
}

interface PerChannelState {
  channelId: string;
  refCount: number;
  channel: RealtimeChannel | null;
  /**
   * `unavailable`: Realtime went on refusing the join because the member may
   * not read the channel (#5765). Nothing retries it on a timer, polls it or
   * counts it as a drop. It is asked again, staying `unavailable` while it
   * waits, when the session's token becomes a different one, when the channel
   * list shows it again after leaving it out, or when the viewer changes
   * (`retryUnavailable`, `noteChannelList`, `configure`); and afresh when the
   * thread is opened again.
   */
  status: "joining" | "live" | "reconnecting" | "unavailable";
  /**
   * True until this subscription's first `SUBSCRIBED` or first disconnect /
   * reopen. Only a clean first join may skip backfill via `beginNewestRead`
   * coordination or a clean-exit witness.
   */
  initialJoin: boolean;
  /**
   * True after an initial `SUBSCRIBED` skipped its backfill based on
   * the inbox's continuity. Because the channel and inbox topics are
   * independent `postgres_changes` streams, an inbox event for a commit in the
   * open gap can arrive after `SUBSCRIBED`; while this is true, an inbox
   * INSERT/UPDATE whose row the channel cache does not hold (or holds older)
   * clears the flag and triggers `runBackfill`.
   */
  skippedInitialBackfill: boolean;
  /**
   * The thread may hold rows changed while nothing here was listening, so the
   * next join's backfill reads the held rows again too (#6862, `refreshHeld`).
   * True from the first join on, since every later one is a rejoin; and from
   * the start when the thread's cache outlived its last subscription (a
   * thread left and opened again), which is no fresh read either.
   */
  heldUnseen: boolean;
  backoffStep: number;
  retryTimer: ReturnType<typeof setTimeout> | null;
  typingUsers: Map<string, number>; // userId → expires-at ms
  /**
   * The list `getTypingUsers` last returned for this channel, handed back
   * again while the membership is unchanged. See `getTypingUsers`.
   */
  typingSnapshot: readonly string[];
  typingLastEmit: number;
  /**
   * Who this client last announced as typing here (the viewer), so their own
   * message arriving can reset the send throttle (`endTyping`).
   */
  typingSelf?: string;
  /**
   * Typing inside this channel's message threads (#3785), keyed by thread
   * root: kept apart from `typingUsers` so a thread typist never shows on the
   * channel's own typing line. Each thread has its own snapshot and throttle,
   * like the channel's.
   */
  threadTyping: Map<string, ThreadTypingState>;
  /**
   * Ticket for the in-flight attach. Freeing an occupied topic is async, so two
   * reopens can overlap; only the holder of the newest ticket is allowed to
   * install a channel. See `attachChannel`.
   */
  attachSeq: number;
  /**
   * When Realtime first refused this channel's join since it was last let
   * through (#5765). A refusal counts only once one is still coming back
   * `REFUSAL_CONFIRM_MS` after this, so a join refused for a moment (sent
   * before the client had the member's token) isn't given up on.
   */
  firstRefusedAt: number | null;
  /**
   * Set when a channel list read while this channel was `unavailable` left it
   * out, so the list showing it again is news worth one more join (#5765).
   */
  listedAbsent: boolean;
}

interface ThreadTypingState {
  users: Map<string, number>; // userId → expires-at ms
  snapshot: readonly string[];
  lastEmit: number;
}

/** A thread reply's realtime row, handed to `onThreadReply` listeners. */
type ThreadReplyListener = (
  row: RawChatMessage,
  event: "INSERT" | "UPDATE",
) => void;

/** How long a typist stays on the line after their last broadcast. */
const TYPING_TTL_MS = 4000;

/**
 * A broadcast this recent outlives a message from the same typist. Broadcast
 * and the message's row reach each client by different paths, so a typist who
 * sends and starts their next message at once (their throttle reset by their
 * own copy of the row, `endTyping`) can have that new broadcast land here
 * before the row it follows. Ending them on the late row would blank the line
 * for the 3s their throttle then holds while they are typing.
 */
const TYPING_FRESH_MS = 500;

/** Drop `userId` from `users` unless their broadcast just arrived; true when dropped. */
function endTypist(users: Map<string, number>, userId: string): boolean {
  const expires = users.get(userId);
  if (expires === undefined) return false;
  const heardAt = expires - TYPING_TTL_MS;
  if (Date.now() - heardAt < TYPING_FRESH_MS) return false;
  return users.delete(userId);
}

/** The live list in `users`, reusing `previous` while its membership holds. */
function liveTypists(
  users: Map<string, number>,
  previous: readonly string[],
): readonly string[] {
  const now = Date.now();
  const live: string[] = [];
  for (const [user, expires] of users) {
    if (expires > now) live.push(user);
  }
  if (
    live.length === previous.length &&
    live.every((userId, index) => userId === previous[index])
  ) {
    return previous;
  }
  return live.length === 0 ? NO_TYPING_USERS : live;
}

/** The part of a thread's parent read (`ThreadMeta` in `./threads`) a frame patches. */
interface ThreadParentRead {
  root: RawChatMessage;
  root_actions?: readonly RawChatMessageAction[];
}

/**
 * Runs a cache updater over a thread's parent read: the parent as a one-row
 * cache, so an action frame applies to it exactly as to a timeline row, and
 * the read keeps its identity when the frame isn't the parent's.
 */
function patchThreadParent(
  read: ThreadParentRead,
  updater: (cache: ChannelCache) => ChannelCache,
): ThreadParentRead {
  const before = cacheFromPage([read.root], read.root_actions ?? []);
  const after = updater(before);
  if (after === before) return read;
  const parent = after.byId[read.root.id];
  return parent ? { ...read, root_actions: parent.actions } : read;
}

interface EarlyAction {
  channelId: string;
  op: "INSERT" | "UPDATE";
  action: RawChatMessageAction;
  timer: ReturnType<typeof setTimeout>;
}

class ChatRealtimeManager {
  /** Thread reply listeners, per channel (#3785). See `onThreadReply`. */
  private threadReplyListeners = new Map<string, Set<ThreadReplyListener>>();
  private ctx: ManagerContext | null = null;
  private channels = new Map<string, PerChannelState>();
  /** The member's own signal channel (`inboxTopic`, #3698, #5754). */
  private inboxChannel: RealtimeChannel | null = null;
  /** The topic the inbox last attached to; `null` with no viewer. */
  private inboxTopic: string | null = null;
  private inboxAttachSeq = 0;
  /** Reactions and votes waiting for their message, by action id. */
  private earlyActions = new Map<string, EarlyAction>();
  private inboxLive = false;
  /**
   * Increments whenever the inbox disconnects, reopens, rejoins, or
   * `resume()` runs, invalidating any zero-gap witness captured before that.
   */
  private inboxEpoch = 0;
  /**
   * Per-channel counter incremented on every non-imported `INSERT` or `UPDATE`
   * the inbox reports.
   */
  private channelActivityEpoch = new Map<string, number>();
  /** In-flight or just-completed newest-page reads, keyed by channel id. */
  private newestReads = new Map<string, NewestReadState>();
  private newestReadSeq = 0;
  /** Clean-exit witnesses recorded when a live channel detaches while inbox is live. */
  private cleanExitWitnesses = new Map<string, CleanExitWitness>();
  /** Last message id written to `lastSeen` by a live `INSERT` echo per channel. */
  private liveLastSeen = new Map<string, string>();
  /**
   * Set by the first SUBSCRIBED or the first failure, whichever comes first:
   * every SUBSCRIBED after either follows a gap and owes a resync.
   */
  private inboxOwesResync = false;
  /** When Realtime first refused the inbox since it last let it join (#5765). */
  private inboxFirstRefusedAt: number | null = null;
  /** Refused for good: waits for another token (rule 8, #5765). */
  private inboxRefused = false;
  /** The app is hidden or closed: see `setViewerAway`. */
  private viewerAway = false;
  /** How many places show each channel's messages now: see `showChannel`. */
  private shown = new Map<string, number>();
  /** The phone's app is closed: see `pause`. */
  private paused = false;
  /**
   * Threads whose catch-up read a pause kept back, or that failed. Their cursor
   * stays where it is, live rows or not, until a read lands: moved past what
   * was missed, it would never be asked for again. Each debt is its own object,
   * so a read that went out before one doesn't settle it.
   */
  private owedReads = new Map<string, object>();
  private inboxBackoffStep = 0;
  private inboxRetryTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The listener that asks again for refused channels when the session's
   * token changes (#5765), and the client it listens on, so a rebind to the
   * same client keeps it and one to another moves it.
   */
  private authUnsub: (() => void) | null = null;
  private authClient: SupabaseClient | null = null;
  /** The channel-list watch (`noteChannelList`) and the cache it is on. */
  private listUnsub: (() => void) | null = null;
  private listCache: QueryCache | null = null;
  /** The second heartbeat of a `resume()` probe, pending. */
  private probeTimer: ReturnType<typeof setTimeout> | null = null;
  private statusListeners = new Set<(status: ConnectionStatus) => void>();
  private offline = false;
  /** Unsubscribe for the `NetworkState` connectivity subscription. */
  private netUnsub: (() => void) | null = null;
  /**
   * This process's copy of each channel's backfill cursor (`null` once
   * dropped), read before the store. The store is best-effort: a browser that
   * refuses site storage drops every write silently, and without this copy
   * every reconnect and poll would then read without a cursor, and a full
   * newest page would trim the history the member scrolled back through on
   * each pass (#2807).
   */
  private lastSeen = new Map<string, string | null>();
  private typingTickHandle: ReturnType<typeof setInterval> | null = null;
  /** Armed while a channel is non-live; firing promotes us into polling. */
  private pollDegradeTimer: ReturnType<typeof setTimeout> | null = null;
  /** The 5s poll loop itself. Non-null exactly while `polling` is true. */
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private polling = false;
  /** Guards against overlapping poll passes on a slow connection. */
  private pollInFlight = false;

  /**
   * Binds the manager to a client, and may be called again without `destroy()`
   * to rebind it: both clients re-configure when the viewer resolves or
   * changes, and neither tears the manager down to do it (#3002).
   */
  configure(ctx: ManagerContext): void {
    const previous = this.ctx;
    this.ctx = ctx;
    this.syncInbox();
    this.ensureTypingTick();
    this.bindAuth(ctx.supabase);
    this.watchChannelList(ctx.queryClient);
    const net = ctx.net ?? browserNetworkState;
    this.offline = net.isOffline();
    // Re-configure without destroy() must not stack subscriptions. The old
    // window.addEventListener wiring was naturally idempotent (stable handler
    // refs); `subscribe` mints a fresh closure per call, so release the
    // previous one first.
    this.netUnsub?.();
    this.netUnsub = net.subscribe((online) =>
      online ? this.handleOnline() : this.handleOffline(),
    );

    /*
      What a (re)configure owes the channels already subscribed (#3002):

      - One subscribed while the manager had no `ctx`, before the first
        `configure` or since a `destroy()`, gets its attach. `attachChannel`
        returned at its `ctx` guard before taking a ticket, so `attachSeq` is
        still 0 and the channel sat in `joining` with nothing scheduled. React
        runs a child's effects before its parent's, so a thread's `subscribe`
        runs before the provider's `configure` on any mount where the channel
        is already known.
      - A viewer that has only just resolved is told to presence. Nothing
        else changed: the session that joined is this viewer's own, and web
        joins before `GET /v1/users/me` answers on most cold loads. A joined
        channel on screen tracks them now (the push worker reads presence to
        skip members reading the thread); one still joining reads the viewer
        when its SUBSCRIBED lands (`trackViewer`).
      - A different viewer gets every channel rejoined. A private channel's
        join was authorised for the session that made it
        (`can_read_chat_channel`), so re-tracking presence on it would keep
        another member's authorisation behind this one's identity.

      `reopenChannel` takes a fresh ticket, so an attach already in flight
      for the same channel installs nothing.
    */
    const before = previous ? (previous.viewerId ?? null) : null;
    const after = ctx.viewerId ?? null;
    for (const state of this.channels.values()) {
      if (state.attachSeq === 0) {
        this.reopenChannel(state);
      } else if (previous === null || before === after) {
        continue;
      } else if (before === null) {
        this.trackViewer(state);
      } else {
        this.reopenChannel(state);
      }
    }
  }

  destroy(): void {
    this.netUnsub?.();
    this.netUnsub = null;
    this.unbindAuth();
    this.unwatchChannelList();
    for (const state of this.channels.values()) {
      this.dropChannel(state);
    }
    this.channels.clear();
    if (this.inboxRetryTimer) clearTimeout(this.inboxRetryTimer);
    this.inboxRetryTimer = null;
    if (this.probeTimer) clearTimeout(this.probeTimer);
    this.probeTimer = null;
    if (this.inboxChannel) {
      void this.ctx?.supabase.removeChannel(this.inboxChannel);
      this.inboxChannel = null;
    }
    this.inboxTopic = null;
    // An attach still waiting must not install against the next `configure`.
    this.inboxAttachSeq += 1;
    this.inboxFirstRefusedAt = null;
    this.inboxRefused = false;
    this.dropEarlyActions();
    this.inboxDown();
    this.inboxEpoch = 0;
    this.channelActivityEpoch.clear();
    this.newestReads.clear();
    this.cleanExitWitnesses.clear();
    this.liveLastSeen.clear();
    this.inboxOwesResync = false;
    this.inboxBackoffStep = 0;
    if (this.typingTickHandle) clearInterval(this.typingTickHandle);
    this.typingTickHandle = null;
    this.stopPolling();
    this.paused = false;
    this.owedReads.clear();
    // Must reset here, not in stopPolling: a backfill that never settles would
    // otherwise leave the flag latched on this module singleton, and the next
    // configure() would come up with polling permanently short-circuited.
    this.pollInFlight = false;
    this.lastSeen.clear();
    this.ctx = null;
  }

  subscribe(channelId: string): void {
    if (!channelId) return;
    let state = this.channels.get(channelId);
    if (state) {
      state.refCount += 1;
      return;
    }
    state = {
      channelId,
      refCount: 1,
      channel: null,
      status: "joining",
      initialJoin: true,
      skippedInitialBackfill: false,
      backoffStep: 0,
      retryTimer: null,
      typingUsers: new Map(),
      typingSnapshot: NO_TYPING_USERS,
      typingLastEmit: 0,
      threadTyping: new Map(),
      attachSeq: 0,
      heldUnseen: this.holdsRows(channelId),
      firstRefusedAt: null,
      listedAbsent: false,
    };
    this.channels.set(channelId, state);
    this.openChannel(state);
    // Backfill is intentionally NOT fired here. `openChannel`'s SUBSCRIBED
    // callback is the single gate for both initial join and reconnect, so the
    // Postgres Changes listener is always attached before the REST backfill
    // request goes out. The other order would lose a message that lands between
    // the two; this one can only overlap, and the merge dedupes that.
    //
    // Do emit, though: the channel is now "joining", and that is what arms the
    // degrade timer. A join that never lands is exactly the case polling has to
    // cover, and without this the timer would only ever arm on a *drop*.
    this.emitStatus();
  }

  /**
   * Coordinates an opening newest-page read (`pager.readNewest`) with the
   * channel's initial `SUBSCRIBED` event so a cold open that stays gap-free
   * under a continuously live inbox skips the redundant REST backfill.
   */
  beginNewestRead(channelId: string): NewestReadHandle {
    this.cleanExitWitnesses.delete(channelId);
    const owed = this.owedReads.get(channelId);
    const seq = (this.newestReadSeq += 1);
    const read: NewestReadState = {
      seq,
      status: "in-flight",
      inboxLive: this.inboxLive,
      inboxEpoch: this.inboxEpoch,
      activityEpoch: this.channelActivityEpoch.get(channelId) ?? 0,
      startedWhileLive: this.channels.get(channelId)?.status === "live",
      subscribedDuringRead: false,
      subscribedInboxLive: false,
      subscribedInboxEpoch: 0,
      subscribedActivityEpoch: 0,
    };
    this.newestReads.set(channelId, read);
    let settled = false;

    return {
      complete: (newestMessageId: string | null) => {
        if (settled) return;
        settled = true;
        this.settleOwed(channelId, owed);
        this.advanceLastSeen(channelId, newestMessageId);
        const state = this.channels.get(channelId);
        if (state) state.heldUnseen = false;

        if (this.newestReads.get(channelId) !== read) return;
        if (read.subscribedDuringRead) {
          this.newestReads.delete(channelId);
          if (!state || state.status !== "live") return;
          const zeroGap =
            read.inboxLive &&
            read.subscribedInboxLive &&
            this.inboxLive &&
            read.subscribedInboxEpoch === read.inboxEpoch &&
            this.inboxEpoch === read.inboxEpoch &&
            read.subscribedActivityEpoch === read.activityEpoch &&
            (this.channelActivityEpoch.get(channelId) ?? 0) ===
              read.activityEpoch;
          if (!zeroGap) {
            void this.runBackfill(channelId, { held: false });
          } else {
            state.skippedInitialBackfill = true;
          }
          return;
        }
        // The thread was live as it began, so no join waits to hear of it.
        if (read.startedWhileLive) this.newestReads.delete(channelId);
        else read.status = "completed";
      },
      fail: () => {
        if (settled) return;
        settled = true;
        if (this.newestReads.get(channelId) !== read) return;
        this.newestReads.delete(channelId);
        if (!read.subscribedDuringRead) return;
        const state = this.channels.get(channelId);
        if (state && state.status === "live") {
          void this.runBackfill(channelId, { held: false });
        }
      },
    };
  }

  unsubscribe(channelId: string): void {
    const state = this.channels.get(channelId);
    if (!state) return;
    state.refCount -= 1;
    if (state.refCount > 0) return;
    if (
      state.status === "live" &&
      this.inboxLive &&
      !this.owedReads.has(channelId)
    ) {
      this.cleanExitWitnesses.set(channelId, {
        inboxEpoch: this.inboxEpoch,
        activityEpoch: this.channelActivityEpoch.get(channelId) ?? 0,
      });
    } else {
      this.cleanExitWitnesses.delete(channelId);
    }
    this.dropChannel(state);
    this.channels.delete(channelId);
    this.emitStatus();
  }

  /**
   * Leaves a channel nobody has open any more. `state.channel` is cleared
   * before the leave is sent, because realtime-js answers the leave with
   * `CLOSED` on this same channel: while the state still held it, that read as
   * a dropped connection and booked a rejoin of the channel just left (#7971).
   */
  private dropChannel(state: PerChannelState): void {
    if (state.retryTimer) clearTimeout(state.retryTimer);
    state.retryTimer = null;
    const channel = state.channel;
    state.channel = null;
    if (channel) void this.ctx?.supabase.removeChannel(channel);
  }

  /**
   * The phone's app was closed. Channels stay joined for as long as the phone
   * lets them, but no thread is read over REST until `resume()`, which reads
   * each one anyway: a phone cuts a closed app off from the network without
   * telling it, so those reads only failed, with nobody there. Nobody is
   * reading the open thread either, so the viewer leaves its presence and its
   * pushes go out (`setViewerAway`). Web never calls this, because a hidden tab
   * keeps its connection and its unread counts.
   */
  pause(): void {
    this.paused = true;
    this.setViewerAway(true);
    this.emitStatus();
  }

  /** Between `pause` and `resume`. A change of it is told as a status is. */
  isPaused(): boolean {
    return this.paused;
  }

  /**
   * The app is back in front of the member: a mobile app returning from the
   * background, a web tab becoming visible (#3698).
   *
   * The socket may have died while nobody was looking, and the client only
   * notices when a heartbeat goes unanswered, on its own schedule up to 50s
   * later. So this does not wait on Realtime to say so:
   *
   * - A socket known to be down is reconnected. One that reads open is probed
   *   (`probeSocket`): if one heartbeat stays unanswered across two looks
   *   `RESUME_PROBE_MS` apart, Realtime's own heartbeat timeout runs, which
   *   errors every channel on the socket, chat's and everyone else's, and
   *   reconnects and rejoins them; each chat rejoin backfills. A socket that
   *   answers is never touched, so the other consumers sharing it (web's
   *   notification and event pings, presence) see no gap.
   * - Each live channel is read since its cursor over REST now (the idempotent
   *   backfill a reconnect runs, so a row that also arrives live collapses to
   *   one), and any channel that isn't live is reopened, which backfills when
   *   it lands.
   *   The rows the thread already holds are read again too, since an edit or
   *   delete made while the app was away is not after the cursor
   *   (`refreshHeld`, #6862): now for a live channel on a socket that reads
   *   open, otherwise by the rejoin.
   * - The channel summaries are read again, and the thread being looked at
   *   re-stamped: by a `resync` reported now when the inbox is live, otherwise
   *   by the one its rejoin reports.
   *
   * Offline it does nothing; the online edge reopens everything when the
   * network returns.
   */
  resume(): void {
    this.paused = false;
    this.setViewerAway(false);
    if (!this.ctx || this.offline) {
      this.emitStatus();
      return;
    }
    this.inboxEpoch += 1;
    const realtime = this.ctx.supabase.realtime;
    // A socket known to be down rejoins every channel, and each rejoin reads
    // its held rows; reading them here too would be the same read twice.
    const held = !realtime || this.socketUp(realtime);
    try {
      if (realtime && !realtime.isConnected()) realtime.connect();
      else if (realtime) this.probeSocket(realtime);
    } catch {
      // A socket that won't come back is the backoff's and polling's to cover.
    }
    for (const state of this.channels.values()) {
      if (state.status === "live") {
        state.skippedInitialBackfill = false;
        void this.runBackfill(state.channelId, { held });
      }
      // A refused join isn't something coming back to the app fixes (#5765).
      else if (state.status !== "unavailable") {
        // The app was away, whether or not this channel ever joined.
        state.initialJoin = false;
        state.skippedInitialBackfill = false;
        state.heldUnseen = true;
        this.reopenChannel(state);
      }
    }
    // A rejoin reports its own resync, so reporting one here too would read the
    // summaries twice. It must owe one, though: an inbox whose first join never
    // landed would otherwise rejoin silently.
    if (this.inboxLive) {
      this.reportActivity({ type: "resync" });
    } else {
      this.inboxOwesResync = true;
      this.reopenInbox();
    }
    this.emitStatus();
  }

  /**
   * Watches a socket that reads open for a heartbeat that never comes back,
   * through Realtime's public heartbeat API.
   *
   * It sends nothing of its own until it has caught one: Realtime's scheduled
   * heartbeat is usually overdue when the app wakes and fires at once, and
   * any heartbeat sent while another is pending runs the client's heartbeat
   * timeout, so a probe heartbeat could time out a live socket whose reply is
   * merely in flight, or be timed out by the scheduled one. Instead it looks at
   * `pendingHeartbeatRef` every `RESUME_PROBE_MS`, up to `RESUME_PROBE_LOOKS`
   * times. The same ref pending at two looks in a row has gone unanswered for
   * a whole window, and only then does `sendHeartbeat()` run the timeout, so a
   * dead socket is handled exactly as a missed scheduled heartbeat would be,
   * only sooner. A probe already running is left to finish.
   */
  private probeSocket(realtime: SupabaseClient["realtime"]): void {
    if (this.probeTimer) return;
    let watched = realtime.pendingHeartbeatRef;
    let looks = 0;
    const look = () => {
      this.probeTimer = null;
      if (this.ctx?.supabase.realtime !== realtime) return;
      const pending = realtime.pendingHeartbeatRef;
      if (pending && pending === watched) {
        void realtime.sendHeartbeat();
        return;
      }
      watched = pending;
      looks += 1;
      if (looks < RESUME_PROBE_LOOKS) {
        this.probeTimer = setTimeout(look, RESUME_PROBE_MS);
      }
    };
    this.probeTimer = setTimeout(look, RESUME_PROBE_MS);
  }

  subscribeStatus(cb: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.computeStatus());
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  /**
   * Announce that `userId` is typing in `channelId`, or inside the thread off
   * `threadRootId` there (#3785). A thread's typing rides the channel's topic,
   * tagged with its root, so the topic never re-keys (rule 2).
   */
  emitTyping(
    channelId: string,
    userId: string,
    displayName?: string,
    threadRootId?: string | null,
  ): void {
    const state = this.channels.get(channelId);
    if (!state || !state.channel) return;
    state.typingSelf = userId;
    const now = Date.now();
    if (threadRootId) {
      const thread = this.threadTypingState(state, threadRootId);
      if (now - thread.lastEmit < 3000) return;
      thread.lastEmit = now;
    } else {
      if (now - state.typingLastEmit < 3000) return;
      state.typingLastEmit = now;
    }
    // A thread's typing is its own event, so a client that predates threads
    // (which reads every `typing` frame as the channel's) ignores it.
    void state.channel.send({
      type: "broadcast",
      event: threadRootId ? THREAD_TYPING_EVENT : "typing",
      payload: threadRootId
        ? { userId, displayName: displayName ?? null, threadRootId }
        : { userId, displayName: displayName ?? null },
    });
  }

  /**
   * Listen for thread replies on `channelId`'s topic (#3785). The timeline
   * drops them (they are not its rows), so a thread panel takes them here
   * into its own cache. It needs the channel subscribed (`subscribe`), which
   * the open channel already holds. Returns the unsubscribe.
   */
  onThreadReply(channelId: string, listener: ThreadReplyListener): () => void {
    let set = this.threadReplyListeners.get(channelId);
    if (!set) {
      set = new Set();
      this.threadReplyListeners.set(channelId, set);
    }
    set.add(listener);
    return () => {
      const current = this.threadReplyListeners.get(channelId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.threadReplyListeners.delete(channelId);
    };
  }

  /**
   * Who is typing in `channelId` now, in the order they started.
   *
   * The same array comes back for as long as that list is unchanged, so a
   * client holding it in React state bails out of the re-render (`Object.is`)
   * on every status ping that carries no typing change for this channel:
   * another channel's typing broadcast, a typist re-announcing, an expiry
   * sweep elsewhere, an attach or a connection transition. The typing line
   * rides the status listeners (`emitStatus`), so without this every one of
   * those re-rendered each client's whole thread. Mobile's hook used to
   * compare membership itself and web's never did (#1004); here it holds for
   * every caller.
   */
  getTypingUsers(
    channelId: string,
    threadRootId?: string | null,
  ): readonly string[] {
    const state = this.channels.get(channelId);
    if (!state) return NO_TYPING_USERS;
    if (threadRootId) {
      const thread = state.threadTyping.get(threadRootId);
      if (!thread) return NO_TYPING_USERS;
      thread.snapshot = liveTypists(thread.users, thread.snapshot);
      return thread.snapshot;
    }
    state.typingSnapshot = liveTypists(state.typingUsers, state.typingSnapshot);
    return state.typingSnapshot;
  }

  /**
   * `userId` sent a message in this channel, or in the thread off
   * `threadRootId`: they are not typing there any more. When it is the viewer's
   * own message, their send throttle resets too, so starting the next message
   * straight away is announced at once rather than up to 3s later.
   */
  private endTyping(
    state: PerChannelState,
    userId: string,
    threadRootId: string | null,
  ): void {
    if (threadRootId) {
      const thread = state.threadTyping.get(threadRootId);
      if (!thread) return;
      if (userId === state.typingSelf) thread.lastEmit = 0;
      if (endTypist(thread.users, userId)) this.emitStatus();
      return;
    }
    if (userId === state.typingSelf) state.typingLastEmit = 0;
    if (endTypist(state.typingUsers, userId)) this.emitStatus();
  }

  private threadTypingState(
    state: PerChannelState,
    threadRootId: string,
  ): ThreadTypingState {
    let thread = state.threadTyping.get(threadRootId);
    if (!thread) {
      thread = { users: new Map(), snapshot: NO_TYPING_USERS, lastEmit: 0 };
      state.threadTyping.set(threadRootId, thread);
    }
    return thread;
  }

  // ─── internals ──────────────────────────────────────────────────────────

  private handleOnline = (): void => {
    this.offline = false;
    for (const state of this.channels.values()) {
      // Refused for access, not for the network (#5765).
      if (state.status === "unavailable") continue;
      state.initialJoin = false;
      state.skippedInitialBackfill = false;
      state.heldUnseen = true;
      this.reopenChannel(state);
    }
    // Its SUBSCRIBED reports the resync that catches the channel summaries up
    // on what landed while offline, even when the drop came before the first
    // join ever landed.
    this.inboxOwesResync = true;
    this.reopenInbox();
    this.emitStatus();
  };

  private handleOffline = (): void => {
    this.offline = true;
    this.reportActivity({ type: "dropped" });
    this.emitStatus();
  };

  private ensureTypingTick(): void {
    if (this.typingTickHandle) return;
    // Sweep expired typing entries and notify listeners.
    this.typingTickHandle = setInterval(() => {
      let dirty = false;
      const now = Date.now();
      for (const state of this.channels.values()) {
        for (const [user, expires] of state.typingUsers) {
          if (expires <= now) {
            state.typingUsers.delete(user);
            dirty = true;
          }
        }
        for (const [rootId, thread] of state.threadTyping) {
          for (const [user, expires] of thread.users) {
            if (expires <= now) {
              thread.users.delete(user);
              dirty = true;
            }
          }
          // Kept while its own 3s send throttle is running: the typist never
          // hears their own broadcast, so their entry has no users.
          if (
            thread.users.size === 0 &&
            thread.snapshot.length === 0 &&
            now - thread.lastEmit >= 3000
          ) {
            state.threadTyping.delete(rootId);
          }
        }
      }
      // Status listeners drive a re-render; piggyback typing changes through them.
      if (dirty) this.emitStatus();
    }, 1500);
  }

  /** The injected key-value store, or the browser default. */
  private kvStore(): KeyValueStore {
    return this.ctx?.kv ?? browserKeyValueStore;
  }

  // The cursor is best-effort by design ("degrade silently" — the backfill
  // falls back to its default window). The pre-extraction code guaranteed
  // that at the call site with its own try/catch, so keep the guarantee here
  // rather than trusting every injected store to be no-throw: one call site
  // sits inside the Supabase postgres_changes dispatch, where an escaping
  // storage error would abort frame processing after the cache merge.
  private readLastSeen(channelId: string): string | null {
    if (this.lastSeen.has(channelId)) return this.lastSeen.get(channelId)!;
    try {
      return this.kvStore().get(LAST_SEEN_PREFIX + channelId);
    } catch {
      return null;
    }
  }

  private writeLastSeen(channelId: string, messageId: string | null): void {
    this.lastSeen.set(channelId, messageId || null);
    try {
      if (!messageId) this.kvStore().remove(LAST_SEEN_PREFIX + channelId);
      else this.kvStore().set(LAST_SEEN_PREFIX + channelId, messageId);
    } catch {
      // Storage unavailable. This session's copy (`lastSeen`) still holds the
      // cursor; after a restart the next backfill reads the newest page.
    }
  }

  /**
   * Advances `lastSeen` for `channelId` without moving backward behind a
   * newer live `INSERT` echo that already landed in this session.
   */
  private advanceLastSeen(channelId: string, messageId: string | null): void {
    const current = this.readLastSeen(channelId);
    const liveId = this.liveLastSeen.get(channelId);
    if (current && liveId === current) {
      if (!messageId || messageId === current) return;
      const cache = this.ctx?.queryClient.getQueryData<ChannelCache>(
        chatMessagesKey(channelId),
      );
      const currentRow = cache?.byId[current];
      const nextRow = cache?.byId[messageId];
      if (
        !currentRow ||
        !nextRow ||
        compareInstants(nextRow.created_at, currentRow.created_at) <= 0
      ) {
        return;
      }
    }
    this.writeLastSeen(channelId, messageId);
  }

  /**
   * Is anything still registered under this topic? A `ctx` guard over the
   * shared registry helper.
   */
  private isTopicOccupied(topic: string): boolean {
    if (!this.ctx) return false;
    return isRealtimeTopicOccupied(this.ctx.supabase, topic);
  }

  /**
   * Frees a topic so the next `supabase.channel(topic)` mints a genuinely new
   * instance.
   *
   * The mechanism — and why the unconditional `teardown()` is load-bearing —
   * lives in `./topic-registry`, which web's non-chat realtime
   * (`lib/realtime/supabase-realtime.ts`) shares via its re-export shim so
   * both attach paths free topics identically (#817).
   *
   * `unsubscribe()` resolves rather than rejects and is bounded by the client's
   * own timeout, so this cannot wedge a reattach — and the poll fallback
   * covers the gap if it does take the full timeout.
   */
  private async releaseTopic(topic: string): Promise<void> {
    const supabase = this.ctx?.supabase;
    if (!supabase) return;
    await releaseRealtimeTopic(supabase, topic);
  }

  /**
   * True while `seq` is still the newest attach for `state` and that state is
   * still the live one for its channel id. Guards every resumption point after
   * an `await`, so a superseded or torn-down attach installs nothing.
   */
  private isCurrentAttach(state: PerChannelState, seq: number): boolean {
    return (
      this.ctx !== null &&
      state.attachSeq === seq &&
      this.channels.get(state.channelId) === state
    );
  }

  /**
   * Fire-and-forget entry point. Every caller is a React effect, a timer or a
   * connectivity-change handler — none of them can await, and a rejection
   * escaping into a commit phase is exactly how this unmounted the shell.
   */
  private openChannel(state: PerChannelState): void {
    void this.attachChannel(state);
  }

  private async attachChannel(state: PerChannelState): Promise<void> {
    if (!this.ctx) return;
    const topic = `chat:channel:${state.channelId}`;
    const seq = (state.attachSeq += 1);
    // The previous instance is unusable from here on: either we are about to
    // tear it down, or a newer attach will.
    state.channel = null;

    try {
      // Only pay for a teardown when the topic is actually taken. A first join
      // is the common case and stays fully synchronous once Realtime holds the
      // member's token, so `state.channel` is live before `subscribe()`
      // returns; before that (a cold start) it waits for the token below.
      if (this.isTopicOccupied(topic)) {
        await this.releaseTopic(topic);
        if (!this.isCurrentAttach(state, seq)) return;
      }
      // A join sent before Realtime has the member's token is checked as
      // nobody and refused (`realtime-auth.ts`). Once the token is there this
      // is `null` and the install stays in the same tick.
      const authWait = realtimeAuthPending(this.ctx.supabase);
      if (authWait) {
        await authWait;
        if (!this.isCurrentAttach(state, seq)) return;
      }
      this.installChannel(state, topic);
    } catch {
      // Never let an attach failure reach the caller's render pass. It is just
      // a connection we do not have yet — hand it to the existing backoff.
      if (!this.isCurrentAttach(state, seq)) return;
      state.channel = null;
      state.status = "reconnecting";
      this.scheduleReconnect(state);
      this.emitStatus();
    }
  }

  /**
   * Binds listeners and subscribes. Runs with no `await` inside, so the channel
   * is installed on `state` atomically with respect to `unsubscribe()` and
   * `destroy()`.
   */
  private installChannel(state: PerChannelState, topic: string): void {
    if (!this.ctx) return;
    const { supabase } = this.ctx;

    // `private: true` since #1552: the join, every `track()` and every typing
    // `send()` are authorised by the `chat:channel:` arms of
    // `realtime_messages_scoped_select` / `_insert` on `realtime.messages`
    // (migration 20260906203000, predicate `can_read_chat_channel`). Private
    // and public are separate rooms on the server, so the push worker's
    // `ensurePresenceChannel` carries the same config — a worker left
    // public would see an empty roster and send every push. The worker also
    // sets `presence.enabled: true`, because it reads the roster; this side
    // only `track()`s, which needs no flag (#2974). Pinned by
    // `presence-contract.spec.ts`. `postgres_changes` bound below still
    // deliver on a private channel; verified against local Realtime before the
    // flip.
    //
    // `postgres_changes_options` is not part of that contract (it names no
    // room) and the worker binds no `postgres_changes`, so it goes without:
    // see `STREAMING_JOIN`.
    const channel = supabase.channel(topic, {
      config: {
        private: true,
        broadcast: { self: false },
        presence: { key: "" },
        postgres_changes_options: STREAMING_JOIN,
      },
    });

    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "chat_messages",
        filter: `channel_id=eq.${state.channelId}`,
      },
      (payload: RealtimePostgresChangesPayload<RawChatMessage>) => {
        const next = payload.new as RawChatMessage | undefined;
        // An archive backfill is not live traffic. The server already keeps
        // these frames off the wire — the `chat_messages` RLS policy, which is
        // what Realtime evaluates per subscriber, excludes `kind = 'imported'`
        // (20260823123000_chat_imported_kind_semantics.sql) — so reaching this
        // branch means that policy regressed.
        //
        // Guarding here anyway is cheap and the failure it prevents is not:
        // there is no batching on this path, so every frame is its own
        // `setQueryData`, full cache-object spread and Virtuoso re-render. An
        // import targeted at a channel somebody has open would otherwise walk
        // thousands of years-old messages into a live timeline one render at a
        // time. History arrives through the ordinary channel read, in order.
        if (next?.kind === "imported") return;
        // A thread reply (#3785) rides this topic but is not part of the
        // channel's timeline: merged here it would land in the timeline cache
        // and move the last-seen cursor to a row the timeline read never
        // returns. The parent's own UPDATE echo carries the new reply count.
        // A thread panel takes it instead, through `onThreadReply`.
        // A message from someone ends their typing there, as Discord's does:
        // the line would otherwise keep saying they are typing for up to four
        // seconds under the message they just sent.
        if (payload.eventType === "INSERT" && next?.sender_id) {
          this.endTyping(state, next.sender_id, next.thread_root_id ?? null);
        }
        if (next?.thread_root_id) {
          if (
            payload.eventType === "INSERT" ||
            payload.eventType === "UPDATE"
          ) {
            this.dispatchThreadReply(state.channelId, next, payload.eventType);
            this.applyEarlyActions(next.id);
          }
          return;
        }
        if (next && next.id) {
          // INSERT / UPDATE — full row is present and authoritative about its
          // content, and says nothing about the viewer's block list: this path
          // has no viewer. `asEcho` makes that explicit (#2315).
          //
          // An UPDATE (an edit, pin or soft delete) of a row the cache doesn't
          // hold is not merged. An old message the window never loaded would
          // otherwise be spliced in below the newest page, become the cache's
          // oldest confirmed row, and make the older-page read (`history.ts`)
          // skip everything in between for good (#2775, #2871). Writing
          // through `patchCache` would also create an empty cache for a
          // channel whose first read hasn't landed.
          //
          // And only an INSERT moves the last-seen cursor, which follows the
          // newest message held. An UPDATE is of a message already at or
          // behind the tail, so moving the cursor to it only ever moved it
          // back, and the next reconnect or poll re-read a page this client
          // already holds.
          const isUpdate = payload.eventType === "UPDATE";
          this.settleNotices(state.channelId, [next]);
          if (
            isUpdate &&
            !holdsServerRow(
              this.ctx?.queryClient.getQueryData<ChannelCache>(
                chatMessagesKey(state.channelId),
              ),
              next,
            )
          ) {
            return;
          }
          const echo = asEcho(next);
          this.patchCache(state.channelId, (cache) =>
            mergeServerRow(cache, echo),
          );
          if (!isUpdate) {
            if (!this.owedReads.has(state.channelId)) {
              this.liveLastSeen.set(state.channelId, next.id);
              this.writeLastSeen(state.channelId, next.id);
            }
            this.applyEarlyActions(next.id);
          }
          return;
        }
        // DELETE — default replica identity gives us only `old.id`, so we
        // remove the message from the cache (matches either the server id or
        // the client_message_id key) and intentionally do *not* advance
        // last-seen (a delete is not a new tail). A channel whose first read
        // hasn't landed holds nothing to remove, so no cache is made for it.
        const old = payload.old as { id?: string } | undefined;
        if (old?.id && this.ctx) {
          patchLoadedCache(this.ctx.queryClient, state.channelId, (cache) =>
            removeMessage(cache, old.id!),
          );
        }
      },
    );

    channel.on("broadcast", { event: "typing" }, (msg) => {
      const payload = msg.payload as
        { userId?: string; displayName?: string | null } | undefined;
      if (!payload?.userId) return;
      state.typingUsers.set(payload.userId, Date.now() + TYPING_TTL_MS);
      this.emitStatus();
    });
    channel.on("broadcast", { event: THREAD_TYPING_EVENT }, (msg) => {
      const payload = msg.payload as
        { userId?: string; threadRootId?: string | null } | undefined;
      if (!payload?.userId || typeof payload.threadRootId !== "string") return;
      if (!payload.threadRootId) return;
      this.threadTypingState(state, payload.threadRootId).users.set(
        payload.userId,
        Date.now() + TYPING_TTL_MS,
      );
      this.emitStatus();
    });

    state.channel = channel;
    channel.subscribe((subscribeStatus, error) => {
      // A channel we have since replaced can still deliver a late status —
      // notably `CLOSED` from its own teardown, which would otherwise book a
      // reconnect against the channel that superseded it.
      if (state.channel !== channel) return;
      if (subscribeStatus === "SUBSCRIBED") {
        const wasInitialJoin = state.initialJoin;
        state.initialJoin = false;
        state.status = "live";
        state.backoffStep = 0;
        state.firstRefusedAt = null;
        state.listedAbsent = false;
        if (state.retryTimer) {
          clearTimeout(state.retryTimer);
          state.retryTimer = null;
        }
        this.trackViewer(state);
        const held = !wasInitialJoin || state.heldUnseen;
        state.heldUnseen = true;
        if (wasInitialJoin) {
          const decision = this.handleInitialSubscribed(state.channelId);
          if (decision === "backfill") {
            void this.runBackfill(state.channelId, { held });
          } else if (decision === "skip") {
            state.skippedInitialBackfill = true;
          }
        } else {
          state.skippedInitialBackfill = false;
          void this.runBackfill(state.channelId, { held });
        }
        this.emitStatus();
      } else if (
        subscribeStatus === "CHANNEL_ERROR" &&
        isJoinDenied(error) &&
        this.refusalHolds(state)
      ) {
        this.markUnavailable(state, topic);
      } else if (
        subscribeStatus === "CHANNEL_ERROR" ||
        subscribeStatus === "TIMED_OUT" ||
        subscribeStatus === "CLOSED"
      ) {
        state.initialJoin = false;
        state.skippedInitialBackfill = false;
        state.heldUnseen = true;
        state.status = "reconnecting";
        this.scheduleReconnect(state);
        this.emitStatus();
      }
    });
  }

  /**
   * Whether a refused join counts as final (#5765): the channel is already
   * `unavailable` (this was one more ask, refused again), or Realtime has gone
   * on refusing it for `REFUSAL_CONFIRM_MS` since the first refusal. Until
   * then a refusal is handled like any failed join, backoff and all, because
   * one can pass: a join sent before the client had the member's token (a
   * cold start refreshing a stored session) is checked as nobody and refused,
   * and the next goes through.
   */
  private refusalHolds(state: PerChannelState): boolean {
    if (state.status === "unavailable") return true;
    const now = Date.now();
    state.firstRefusedAt ??= now;
    return now - state.firstRefusedAt >= REFUSAL_CONFIRM_MS;
  }

  /**
   * Realtime keeps refusing this channel's join: the member may not read it
   * (#5765).
   *
   * Asking again won't change the answer, so the channel leaves every retry
   * path. The refused instance is freed, not just forgotten: phoenix rejoins an
   * errored channel on its own timer for as long as it stays registered, which
   * is what asked every 12 s on staging, so dropping our reference alone would
   * leave that loop running. `releaseTopic` is the one release (rule 1), and no
   * newer attach can be in flight here: each starts by clearing
   * `state.channel`, and this runs only while it still holds the refused one.
   *
   * The client is told (`unavailable`) on the way in, not on a later ask that
   * is refused again, so it reads the channel list again and the thread can
   * say the channel is gone instead of "Reconnecting…".
   */
  private markUnavailable(state: PerChannelState, topic: string): void {
    const already = state.status === "unavailable";
    if (state.retryTimer) {
      clearTimeout(state.retryTimer);
      state.retryTimer = null;
    }
    state.channel = null;
    state.initialJoin = false;
    state.skippedInitialBackfill = false;
    state.heldUnseen = true;
    state.status = "unavailable";
    state.backoffStep = 0;
    state.typingUsers.clear();
    state.threadTyping.clear();
    void this.releaseTopic(topic);
    if (already) return;
    this.reportActivity({ type: "unavailable", channelId: state.channelId });
    this.emitStatus();
  }

  /**
   * True once Realtime has kept refusing `channelId` because the member may
   * not read it, until a later join is let through (#5765). A thread shows
   * `CHANNEL_UNAVAILABLE_TITLE` (`./join-denied`) in place of its timeline.
   */
  isUnavailable(channelId: string): boolean {
    return this.channels.get(channelId)?.status === "unavailable";
  }

  /**
   * Asks once more for the given refused channels, or all of them (#5765). The
   * channel stays `unavailable` while it waits, so the thread doesn't flash
   * its timeline and "Reconnecting…" before a refusal puts it back: a join let
   * through makes it `live`, and one refused again leaves it where it was.
   */
  private retryUnavailable(states?: readonly PerChannelState[]): void {
    for (const state of states ?? [...this.channels.values()]) {
      if (state.status === "unavailable") this.reopenChannel(state);
    }
  }

  /**
   * Asks again for refused channels, the inbox included, each time the session's token becomes a
   * different one (`onAccessTokenChange`): a new token can carry access the
   * old one didn't, or belong to another member.
   */
  private bindAuth(supabase: SupabaseClient): void {
    if (this.authClient === supabase && this.authUnsub) return;
    this.unbindAuth();
    this.authClient = supabase;
    this.authUnsub = onAccessTokenChange(supabase, () => {
      this.retryUnavailable();
      if (this.inboxRefused) this.reopenInbox();
    });
  }

  private unbindAuth(): void {
    this.authUnsub?.();
    this.authUnsub = null;
    this.authClient = null;
  }

  /**
   * Watches the channel list (`CHANNEL_LIST_QUERY_KEY`) for a refused channel
   * coming back (`noteChannelList`). Read access to a channel is decided by
   * the database when the join is checked, not by the token, so a role given
   * back changes the answer without any token changing; the list, which the
   * client reads again after a refusal and whenever roles or groups change,
   * is where that shows. The conversations between chapters have a list of
   * their own (`SHARED_CONVERSATIONS_KEY`), so a channel is listed when either
   * shows it.
   */
  private watchChannelList(queryClient: QueryClient): void {
    const cache = queryClient.getQueryCache();
    if (this.listCache === cache && this.listUnsub) return;
    this.unwatchChannelList();
    this.listCache = cache;
    this.listUnsub = cache.subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      const { queryHash } = event.query;
      if (
        queryHash !== hashKey(CHANNEL_LIST_QUERY_KEY) &&
        queryHash !== hashKey(SHARED_CONVERSATIONS_KEY)
      ) {
        return;
      }
      const chapter: unknown = queryClient.getQueryData(CHANNEL_LIST_QUERY_KEY);
      const shared: unknown = queryClient.getQueryData(
        SHARED_CONVERSATIONS_KEY,
      );
      if (!Array.isArray(chapter)) return;
      this.noteChannelList(
        new Set([...idsIn(chapter), ...sharedIdsIn(shared)]),
      );
    });
  }

  private unwatchChannelList(): void {
    this.listUnsub?.();
    this.listUnsub = null;
    this.listCache = null;
  }

  /**
   * A refused channel the list left out and now shows again is asked for once
   * more. Only that change counts: a list that goes on showing a channel
   * Realtime refuses (the two read access a little differently) asks nothing,
   * so the two disagreeing can't start a loop.
   */
  private noteChannelList(listed: ReadonlySet<string>): void {
    const back: PerChannelState[] = [];
    for (const state of this.channels.values()) {
      if (state.status !== "unavailable") continue;
      if (!listed.has(state.channelId)) state.listedAbsent = true;
      else if (state.listedAbsent) {
        state.listedAbsent = false;
        back.push(state);
      }
    }
    if (back.length > 0) this.retryUnavailable(back);
  }

  /**
   * Puts the viewer in this channel's presence map so the push worker can
   * skip them on the same topic, while they can see it (`showChannel`,
   * `setViewerAway`). The viewer is read now, not when the channel was
   * installed, so a join that lands after the viewer resolved tracks them
   * (#3002). `track` is fire-and-forget; a failure here is harmless (worst
   * case is one extra push), so it is not awaited.
   */
  private trackViewer(state: PerChannelState): void {
    if (this.viewerAway || !this.shown.has(state.channelId)) return;
    if (state.status !== "live" || !state.channel) return;
    const viewerId = this.ctx?.viewerId ?? null;
    if (viewerId)
      void state.channel.track({ userId: viewerId, ts: Date.now() });
  }

  /** Fire-and-forget, as `track` is: the worst case is one push held. */
  private untrackViewer(state: PerChannelState): void {
    if (state.status !== "live" || !state.channel) return;
    void Promise.resolve(state.channel.untrack()).catch(() => {});
  }

  /**
   * Says `channelId`'s messages are on screen, its timeline or one of its
   * threads, until the returned release runs.
   *
   * Presence follows this and not the subscription. A conversation stays
   * subscribed while it is kept under something else (a file with the whole
   * window, a screen pushed over it), so that it is current when it shows
   * again. Left in presence there, the viewer would have every push for it
   * held back, on every device, for messages they can't see.
   */
  showChannel(channelId: string): () => void {
    const before = this.shown.get(channelId) ?? 0;
    this.shown.set(channelId, before + 1);
    const opened = this.channels.get(channelId);
    if (before === 0 && opened) this.trackViewer(opened);
    return () => {
      const left = (this.shown.get(channelId) ?? 1) - 1;
      if (left > 0) {
        this.shown.set(channelId, left);
        return;
      }
      this.shown.delete(channelId);
      const state = this.channels.get(channelId);
      if (state && !this.viewerAway) this.untrackViewer(state);
    };
  }

  /**
   * Whether the viewer can see the app. A channel stays subscribed while its
   * page is hidden (a background tab, the desktop app closed to its tray, the
   * phone's app closed), so its messages still arrive, but nobody is reading
   * them: left in presence, the viewer would have every push for that channel
   * held back, on every device, for as long as it stayed hidden (#4842). Away
   * takes them out of the presence of each channel on screen; back puts them
   * in again. A channel that joins while away tracks nobody until then.
   */
  setViewerAway(away: boolean): void {
    if (this.viewerAway === away) return;
    this.viewerAway = away;
    for (const state of this.channels.values()) {
      if (!away) this.trackViewer(state);
      else if (this.shown.has(state.channelId)) this.untrackViewer(state);
    }
  }

  private reopenChannel(state: PerChannelState): void {
    if (state.retryTimer) {
      clearTimeout(state.retryTimer);
      state.retryTimer = null;
    }
    this.openChannel(state);
  }

  private scheduleReconnect(state: PerChannelState): void {
    if (this.offline) return;
    const step = Math.min(state.backoffStep, BACKOFF_STEPS_MS.length - 1);
    const delay = BACKOFF_STEPS_MS[step]!;
    state.backoffStep = Math.min(
      state.backoffStep + 1,
      BACKOFF_STEPS_MS.length - 1,
    );
    if (state.retryTimer) clearTimeout(state.retryTimer);
    state.retryTimer = setTimeout(() => {
      this.openChannel(state);
    }, delay);
  }

  // ─── inbox: every signal the member may have (#3698, #5754) ─────────────

  /**
   * Brings the inbox in line with the viewer `configure` named: joined for a
   * viewer, left for none, moved for another. The topic names the member, so
   * there is nothing to join before they are known. The first join reports
   * `joined`, and the client then checks what landed before it (#4961); a
   * join for a viewer who comes later reports a `resync`.
   */
  private syncInbox(): void {
    const viewerId = this.ctx?.viewerId ?? null;
    const topic = viewerId ? inboxTopic(viewerId) : null;
    if (this.inboxTopic === topic && (this.inboxChannel || !topic)) return;
    if (this.inboxTopic !== topic) {
      // No refusal, backoff or held reaction is the next member's.
      this.inboxFirstRefusedAt = null;
      this.inboxRefused = false;
      this.inboxBackoffStep = 0;
      this.dropEarlyActions();
    }
    this.reopenInbox();
  }

  /** Rejoin the inbox now, cancelling any pending backoff. */
  private reopenInbox(): void {
    if (!this.ctx) return;
    if (this.inboxRetryTimer) {
      clearTimeout(this.inboxRetryTimer);
      this.inboxRetryTimer = null;
    }
    void this.attachInboxChannel();
  }

  /**
   * Same shape as `attachChannel`: free the topic first (rule 1 of the
   * realtime-resilience skill), take a ticket so overlapping reopens can't
   * interleave, and contain any failure in the backoff.
   */
  /**
   * Decides whether an initial `SUBSCRIBED` can skip `runBackfill`, defer the
   * decision to an in-flight `beginNewestRead` completion, or run `runBackfill`
   * immediately.
   */
  private handleInitialSubscribed(
    channelId: string,
  ): "skip" | "defer" | "backfill" {
    const read = this.newestReads.get(channelId);
    if (read) {
      // One started while an earlier subscription was live too: this join
      // follows a leave (a tapped notification replacing the open thread,
      // #8982), and what was sent in between reached no subscription.
      if (read.status === "in-flight") {
        read.subscribedDuringRead = true;
        read.subscribedInboxLive = this.inboxLive;
        read.subscribedInboxEpoch = this.inboxEpoch;
        read.subscribedActivityEpoch =
          this.channelActivityEpoch.get(channelId) ?? 0;
        return "defer";
      }
      this.newestReads.delete(channelId);
      const zeroGap =
        read.inboxLive &&
        this.inboxLive &&
        this.inboxEpoch === read.inboxEpoch &&
        (this.channelActivityEpoch.get(channelId) ?? 0) === read.activityEpoch;
      return zeroGap ? "skip" : "backfill";
    }

    const witness = this.cleanExitWitnesses.get(channelId);
    if (!witness) return "backfill";
    this.cleanExitWitnesses.delete(channelId);
    const zeroGap =
      this.inboxLive &&
      this.inboxEpoch === witness.inboxEpoch &&
      (this.channelActivityEpoch.get(channelId) ?? 0) === witness.activityEpoch;
    return zeroGap ? "skip" : "backfill";
  }

  private bumpChannelActivity(channelId: string): void {
    this.channelActivityEpoch.set(
      channelId,
      (this.channelActivityEpoch.get(channelId) ?? 0) + 1,
    );
  }

  /**
   * Self-heals a skipped initial backfill when an inbox event for a commit in
   * the open gap lands after `SUBSCRIBED`. Given `HEAL_GRACE_MS`, so the live
   * frame that normally follows on the channel topic lands first; if
   * the channel cache still lacks the inserted row (or holds an older
   * edit/delete for an updated row), clears `skippedInitialBackfill` and runs
   * `runBackfill`.
   */
  private healSkippedBackfill(
    channelId: string,
    row: SignalledMessage,
    event: "INSERT" | "UPDATE",
  ): void {
    const state = this.channels.get(channelId);
    if (!state || state.status !== "live" || !state.skippedInitialBackfill) {
      return;
    }
    if (row.thread_root_id) return;
    const ctx = this.ctx;
    setTimeout(() => {
      if (this.ctx !== ctx) return;
      const current = this.channels.get(channelId);
      if (
        !current ||
        current !== state ||
        current.status !== "live" ||
        !current.skippedInitialBackfill
      ) {
        return;
      }
      const cache = ctx?.queryClient.getQueryData<ChannelCache>(
        chatMessagesKey(channelId),
      );
      if (event === "INSERT") {
        if (holdsServerRow(cache, row)) return;
        current.skippedInitialBackfill = false;
        void this.runBackfill(channelId, { held: false });
        return;
      }
      const held = cache?.byId[row.id];
      if (!held) return;
      const rowDeleted = Boolean(row.is_deleted) || row.deleted_at != null;
      const rowAhead =
        !held.is_deleted &&
        (rowDeleted ||
          (row.edited_at != null &&
            (!held.edited_at ||
              compareInstants(row.edited_at, held.edited_at) > 0)));
      if (!rowAhead) return;
      current.skippedInitialBackfill = false;
      void this.runBackfill(channelId, { held: true });
    }, HEAL_GRACE_MS);
  }

  private async attachInboxChannel(): Promise<void> {
    if (!this.ctx) return;
    const seq = (this.inboxAttachSeq += 1);
    const previous = this.inboxTopic;
    const viewerId = this.ctx.viewerId ?? null;
    const topic = viewerId ? inboxTopic(viewerId) : null;
    this.inboxTopic = topic;
    this.inboxChannel = null;
    this.inboxDown();
    this.inboxEpoch += 1;
    try {
      for (const taken of new Set([previous, topic])) {
        if (!taken || !this.isTopicOccupied(taken)) continue;
        await this.releaseTopic(taken);
        if (!this.ctx || this.inboxAttachSeq !== seq) return;
      }
      if (!topic) return;
      // As for a thread: a join sent before the member's token is refused.
      const authWait = realtimeAuthPending(this.ctx.supabase);
      if (authWait) {
        await authWait;
        if (!this.ctx || this.inboxAttachSeq !== seq) return;
      }
      this.installInboxChannel(topic);
    } catch {
      if (!this.ctx || this.inboxAttachSeq !== seq) return;
      this.inboxChannel = null;
      this.scheduleInboxReconnect();
    }
  }

  /** Reads the channel summaries again: signals may have been missed. */
  private inboxMissed(): void {
    this.inboxEpoch += 1;
    this.reportActivity({ type: "resync" });
  }

  private onMessageSignal(signal: ChatMessageSignal): void {
    // Too many rows to name (a bulk update): read again instead.
    const channelId = signal.channel_id;
    if (!signal.rows) {
      this.bumpChannelActivity(channelId);
      this.inboxMissed();
      const state = this.channels.get(channelId);
      if (state?.status === "live" && state.skippedInitialBackfill) {
        state.skippedInitialBackfill = false;
        void this.runBackfill(channelId, { held: true });
      }
      return;
    }
    for (const row of signal.rows) {
      this.bumpChannelActivity(channelId);
      this.healSkippedBackfill(channelId, row, signal.op);
      if (signal.op === "INSERT") {
        this.reportActivity({
          type: "message",
          channelId,
          senderId: row.sender_id,
        });
        continue;
      }
      // An edit or a soft delete can change a channel's latest line and its
      // unread count (#4442). The signal doesn't say what changed: any UPDATE
      // of an edited or deleted row counts (a later pin of an edited row
      // re-reads too, harmlessly). A pin, flag or reply-count bump of an
      // untouched row doesn't.
      const deleted = row.is_deleted || row.deleted_at != null;
      if (deleted || row.edited_at != null) {
        this.reportActivity({
          type: "changed",
          channelId,
          messageId: row.id,
          deleted,
        });
      }
    }
  }

  private onActionSignal(signal: ChatActionSignal): void {
    // Unnamed rows (over 50 in one statement, which nothing writes today) wait
    // for the thread's next page read, as missed ones do (#3039).
    if (!signal.rows || !this.channels.has(signal.channel_id)) return;
    for (const row of signal.rows) {
      this.forgetEarlyAction(row.id);
      if (signal.op === "DELETE") {
        this.dispatchActionDelete(signal.channel_id, row.id);
        continue;
      }
      this.applyAction(
        signal.channel_id,
        signal.op,
        row as RawChatMessageAction,
      );
    }
  }

  /**
   * Puts a reaction or vote on its message. It travels faster than a message
   * does (that one comes on the thread's own subscription), so one made right
   * after the message can get here first. It is kept for `EARLY_ACTION_MS` and
   * put on when the message lands (`applyEarlyActions`), or tried once more
   * when the time is up, for a message a read brought in.
   */
  private applyAction(
    channelId: string,
    op: "INSERT" | "UPDATE",
    action: RawChatMessageAction,
  ): void {
    if (this.dispatchAction(channelId, op, action)) return;
    const timer = setTimeout(() => {
      this.earlyActions.delete(action.id);
      this.dispatchAction(channelId, op, action);
    }, EARLY_ACTION_MS);
    this.earlyActions.set(action.id, { channelId, op, action, timer });
  }

  private forgetEarlyAction(actionId: string): void {
    const early = this.earlyActions.get(actionId);
    if (!early) return;
    clearTimeout(early.timer);
    this.earlyActions.delete(actionId);
  }

  private dropEarlyActions(): void {
    for (const early of this.earlyActions.values()) clearTimeout(early.timer);
    this.earlyActions.clear();
  }

  private applyEarlyActions(messageId: string): void {
    for (const { channelId, op, action } of [...this.earlyActions.values()]) {
      if (action.message_id !== messageId) continue;
      if (this.dispatchAction(channelId, op, action)) {
        this.forgetEarlyAction(action.id);
      }
    }
  }

  private installInboxChannel(topic: string): void {
    if (!this.ctx) return;
    const channel = this.ctx.supabase.channel(topic, {
      config: { private: true },
    });
    channel.on("broadcast", { event: CHAT_MESSAGE_EVENT }, (msg) =>
      this.onMessageSignal(msg.payload as ChatMessageSignal),
    );
    channel.on("broadcast", { event: CHAT_ACTION_EVENT }, (msg) =>
      this.onActionSignal(msg.payload as ChatActionSignal),
    );
    channel.on("broadcast", { event: CHAT_REQUESTS_EVENT }, () =>
      this.reportActivity({ type: "requests" }),
    );
    this.inboxChannel = channel;
    channel.subscribe((status, error) => {
      // A channel since replaced can still report its own teardown.
      if (this.inboxChannel !== channel) return;
      if (status === "SUBSCRIBED") {
        this.inboxLive = true;
        this.inboxFirstRefusedAt = null;
        this.inboxRefused = false;
        if (this.inboxOwesResync) this.inboxEpoch += 1;
        this.inboxBackoffStep = 0;
        if (this.inboxRetryTimer) {
          clearTimeout(this.inboxRetryTimer);
          this.inboxRetryTimer = null;
        }
        // A rejoin, or a first join that only landed after failing, follows a
        // gap. A first join that went straight through dropped nothing, but
        // the summaries may have been read before it, so it says so and the
        // client decides whether they need reading again (#4961).
        this.reportActivity({
          type: this.inboxOwesResync ? "resync" : "joined",
        });
        this.inboxOwesResync = true;
      } else if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        this.inboxLive = false;
        this.inboxEpoch += 1;
        this.inboxOwesResync = true;
        this.reportActivity({ type: "dropped" });
        if (
          status === "CHANNEL_ERROR" &&
          isJoinDenied(error) &&
          this.inboxRefusalHolds()
        ) {
          // Not a drop (rule 8, #5765): let the topic go, so phoenix stops
          // asking on its own timer too, and wait for another token.
          this.inboxRefused = true;
          this.inboxChannel = null;
          if (this.inboxRetryTimer) clearTimeout(this.inboxRetryTimer);
          this.inboxRetryTimer = null;
          console.warn(
            "chat: inbox join refused; no live badges or reactions until the session's token changes",
          );
          void this.releaseTopic(topic);
          return;
        }
        this.scheduleInboxReconnect();
      }
    });
  }

  /** `refusalHolds` for the inbox. */
  private inboxRefusalHolds(): boolean {
    if (this.inboxRefused) return true;
    const now = Date.now();
    this.inboxFirstRefusedAt ??= now;
    return now - this.inboxFirstRefusedAt >= REFUSAL_CONFIRM_MS;
  }

  private scheduleInboxReconnect(): void {
    if (this.offline || !this.ctx) return;
    const step = Math.min(this.inboxBackoffStep, BACKOFF_STEPS_MS.length - 1);
    const delay = BACKOFF_STEPS_MS[step]!;
    this.inboxBackoffStep = Math.min(
      this.inboxBackoffStep + 1,
      BACKOFF_STEPS_MS.length - 1,
    );
    if (this.inboxRetryTimer) clearTimeout(this.inboxRetryTimer);
    this.inboxRetryTimer = setTimeout(() => {
      this.inboxRetryTimer = null;
      void this.attachInboxChannel();
    }, delay);
  }

  /** Fans a thread row out to the open panels' listeners (`onThreadReply`). */
  private dispatchThreadReply(
    channelId: string,
    row: RawChatMessage,
    event: "INSERT" | "UPDATE",
  ): void {
    const listeners = this.threadReplyListeners.get(channelId);
    if (!listeners) return;
    for (const listener of [...listeners]) {
      try {
        listener(row, event);
      } catch {
        // One panel's failure must not starve another, or the timeline.
      }
    }
  }

  /** The inbox is being taken down by this manager, which no status reports. */
  private inboxDown(): void {
    if (!this.inboxLive) return;
    this.inboxLive = false;
    this.reportActivity({ type: "dropped" });
  }

  /** Hands activity to the client, never letting its failure into a frame dispatch. */
  private reportActivity(activity: MessageActivity): void {
    try {
      this.ctx?.onMessageActivity?.(activity);
    } catch {
      // The summaries catch up on focus or the next activity.
    }
  }

  /**
   * Puts a reaction or vote in every cache of the channel that holds its
   * message, and says whether one did.
   *
   * A changed vote is an UPDATE of the member's one vote row, and on
   * a multi-choice poll (#3793) so is every pick after their first. One older
   * than the row the cache holds is dropped: the voter's own client patches
   * from its HTTP answer, and the echo of an earlier tap can arrive after the
   * answer to a later one. One the cache never held (its INSERT was missed)
   * is added.
   */
  private dispatchAction(
    channelId: string,
    op: "INSERT" | "UPDATE",
    action: RawChatMessageAction,
  ): boolean {
    let found = false;
    this.patchActionCaches(channelId, (cache) => {
      const message = cache.byId[action.message_id];
      if (!message) return cache;
      found = true;
      if (op === "INSERT") return applyReactionInsert(cache, action);
      const held = message.actions.find(
        (each) =>
          each.user_id === action.user_id &&
          each.action_type === action.action_type,
      );
      if (!held) return applyReactionInsert(cache, action);
      if (compareInstants(held.created_at, action.created_at) > 0) {
        return cache;
      }
      return applyActionUpdate(cache, action);
    });
    return found;
  }

  private dispatchActionDelete(channelId: string, actionId: string): void {
    this.patchActionCaches(channelId, (cache) =>
      cache.actionIndex[actionId]
        ? applyReactionDelete(cache, actionId)
        : cache,
    );
  }

  // ─── polling fallback (spec/ui/resilience/message-delivery.md#receiving-messages-realtime) ──────────────────────

  /**
   * Reconciles the polling state machine with the current channel statuses.
   * Called from `emitStatus`, so every status transition runs it exactly once.
   *
   * Deliberately does **not** emit — `emitStatus` is its only caller and
   * computes the status right after, so emitting here would recurse.
   */
  private syncPollingState(): void {
    // Offline is its own UI state and REST would fail anyway, so polling stands
    // down until the browser says we have a network again.
    const degraded = !this.offline && this.anyChannelDegraded();
    if (!degraded) {
      this.stopPolling();
      return;
    }
    // Already polling, or already counting down to it.
    if (this.polling || this.pollDegradeTimer) return;
    this.pollDegradeTimer = setTimeout(() => {
      this.pollDegradeTimer = null;
      this.startPolling();
    }, POLL_DEGRADE_AFTER_MS);
  }

  /**
   * Any channel not yet receiving live rows — including a first join still in
   * flight. This is the *polling* trigger: a join that never lands starves the
   * user exactly like a mid-session drop does.
   */
  private anyChannelDegraded(): boolean {
    for (const state of this.channels.values()) {
      // A refused channel has nothing to poll: its read is refused too (#5765).
      if (state.status !== "live" && state.status !== "unavailable") {
        return true;
      }
    }
    return false;
  }

  /**
   * Any channel that was attached and lost it. This is the *display* trigger,
   * and deliberately excludes `"joining"`: a normal channel switch is a fresh
   * join that resolves in well under a second, and flashing "Reconnecting…"
   * every time the user clicks a channel is noise, not information. A join
   * that genuinely stalls is still caught — after `POLL_DEGRADE_AFTER_MS` the
   * poll loop starts and the banner appears then.
   */
  private anyChannelReconnecting(): boolean {
    for (const state of this.channels.values()) {
      if (state.status === "reconnecting") return true;
    }
    return false;
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.polling = true;
    // Poll immediately: we have already waited out the degrade window, and
    // making the user wait another full interval for the first result would
    // put the worst case at 15s of silence.
    void this.pollOnce();
    this.pollTimer = setInterval(() => {
      void this.pollOnce();
    }, POLL_INTERVAL_MS);
    // Flip the UI to the degraded banner.
    this.emitStatus();
  }

  private stopPolling(): void {
    if (this.pollDegradeTimer) {
      clearTimeout(this.pollDegradeTimer);
      this.pollDegradeTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.polling = false;
  }

  /**
   * One poll pass over every channel still waiting on Realtime. Reuses
   * `runBackfill`, so merges go through the same `mergeSincePage` (id-keyed,
   * and trimming behind a full page) and the same last-seen cursor the
   * reconnect backfill uses — a row that arrives by poll and again by
   * Realtime collapses to one message.
   */
  private async pollOnce(): Promise<void> {
    if (!this.ctx || this.offline) return;
    // A degraded connection is exactly where a fetch can outlive the interval;
    // skipping the tick beats stacking requests on a link already in trouble.
    if (this.pollInFlight) return;
    this.pollInFlight = true;
    try {
      const pending: Promise<void>[] = [];
      for (const state of this.channels.values()) {
        if (state.status !== "live" && state.status !== "unavailable") {
          pending.push(this.runBackfill(state.channelId));
        }
      }
      // `runBackfill` swallows its own errors, so this never rejects.
      await Promise.all(pending);
    } finally {
      this.pollInFlight = false;
    }
  }

  /**
   * `held` also refreshes edits and deletes on rows the thread already holds
   * (`resume()`, a rejoin, a dirty warm switch), never for a poll tick or
   * cold-open gap recovery. When the cache holds rows, `held` collapses both
   * gap recovery and held-row refresh into a single newest-page request.
   */
  private async runBackfill(
    channelId: string,
    options: { held?: boolean } = {},
  ): Promise<void> {
    if (this.paused) {
      this.oweRead(channelId);
      return;
    }
    if (options.held && this.holdsRows(channelId)) {
      await this.mergeHeldBackfill(channelId);
      return;
    }
    await this.mergeBackfill(channelId);
  }

  /**
   * Single-request backfill for a channel with cached rows when edits/deletes
   * on held rows may also have been missed (#6862). Reads one newest page
   * (`limit: FIRST_PAGE_LIMIT`):
   * - If `since` is in the page, merges rows newer than `since` without
   *   trimming older history and folds rows at or older than `since` through
   *   `mergeHeldPage`.
   * - If `since` is absent and the page is short, `since` was purged: drops
   *   the cursor (unless replaced by a live row), calls `dropPurged`, and
   *   merges the remaining rows.
   * - If `since` is absent and the page is full, merges with `mergeSincePage`
   *   at `FIRST_PAGE_LIMIT` so holes trim as before.
   */
  private async mergeHeldBackfill(channelId: string): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const since = this.readLastSeen(channelId);
    if (!since) {
      await this.mergeBackfill(channelId);
      return;
    }
    const owed = this.owedReads.get(channelId);
    try {
      const rows = await ctx.backfill(channelId, { limit: FIRST_PAGE_LIMIT });
      if (this.ctx !== ctx) return;
      this.settleOwed(channelId, owed);

      const sinceIdx = rows.findIndex((row) => row.id === since);
      if (sinceIdx !== -1) {
        const sinceRow = rows[sinceIdx]!;
        const newer: RawChatMessage[] = [];
        const olderOrEqual: RawChatMessage[] = [];
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i]!;
          if (i === sinceIdx) {
            olderOrEqual.push(row);
            continue;
          }
          const cmp = compareInstants(row.created_at, sinceRow.created_at);
          if (cmp > 0 || (cmp === 0 && i < sinceIdx)) {
            newer.push(row);
          } else {
            olderOrEqual.push(row);
          }
        }
        ctx.queryClient.setQueryData<ChannelCache>(
          chatMessagesKey(channelId),
          (cache) => {
            if (!cache) return cache;
            const afterHeld = mergeHeldPage(cache, olderOrEqual);
            if (newer.length === 0) return afterHeld;
            return mergeSincePage(afterHeld, newer, Number.POSITIVE_INFINITY);
          },
        );
        if (rows.length > 0) this.settleNotices(channelId, rows);
        const newestId = this.newestRowId(newer);
        if (newestId) this.advanceLastSeen(channelId, newestId);
        return;
      }

      // `since` is absent from the newest page.
      if (rows.length < FIRST_PAGE_LIMIT) {
        if (this.readLastSeen(channelId) === since) {
          this.writeLastSeen(channelId, null);
        }
        this.dropPurged(channelId, since, rows);
        if (rows.length === 0) return;
        this.patchCache(channelId, (cache) =>
          mergeSincePage(cache, rows, FIRST_PAGE_LIMIT),
        );
        this.settleNotices(channelId, rows);
        const newestId = this.newestRowId(rows);
        if (newestId) this.advanceLastSeen(channelId, newestId);
        return;
      }

      // Full newest page without `since`: trim older history beyond the page
      // so a hole does not render as silence.
      this.patchCache(channelId, (cache) =>
        mergeSincePage(cache, rows, FIRST_PAGE_LIMIT),
      );
      this.settleNotices(channelId, rows);
      const newestId = this.newestRowId(rows);
      if (newestId) this.advanceLastSeen(channelId, newestId);
    } catch {
      // Non-fatal, like the backfill: the next return or rejoin reads again.
      if (this.ctx === ctx) this.oweRead(channelId);
    }
  }

  private oweRead(channelId: string): void {
    this.owedReads.set(channelId, {});
  }

  /** A read landed: `owed` is what the thread owed as it went out. */
  private settleOwed(channelId: string, owed: object | undefined): void {
    if (this.owedReads.get(channelId) === owed) {
      this.owedReads.delete(channelId);
    }
  }

  private newestRowId(rows: readonly RawChatMessage[]): string | null {
    let newest: RawChatMessage | null = null;
    for (const row of rows) {
      if (!newest || compareInstants(row.created_at, newest.created_at) > 0) {
        newest = row;
      }
    }
    return newest?.id ?? null;
  }

  /** Whether the thread's cache holds any row. False before `configure`. */
  private holdsRows(channelId: string): boolean {
    const cache = this.ctx?.queryClient.getQueryData<ChannelCache>(
      chatMessagesKey(channelId),
    );
    return !!cache && cache.order.length > 0;
  }

  private socketUp(realtime: SupabaseClient["realtime"]): boolean {
    try {
      return realtime.isConnected();
    } catch {
      return true;
    }
  }

  /** Whether the read was the newest page, not one after a cursor. */
  private async mergeBackfill(channelId: string): Promise<boolean> {
    const ctx = this.ctx;
    if (!ctx) return false;
    let newestRead = false;
    const owed = this.owedReads.get(channelId);
    try {
      const {
        rows,
        limit,
        gone,
        newest: wasNewest,
      } = await this.readBackfill(ctx.backfill, channelId);
      newestRead = wasNewest;
      this.settleOwed(channelId, owed);
      if (gone) this.dropPurged(channelId, gone, rows);
      if (rows.length === 0) return newestRead;
      // The page is the newest rows after the cursor, so a full one may not
      // reach back to it. Merged as is, the rows in between would draw as
      // silence; `mergeSincePage` drops what it can't vouch for instead, and
      // paging back reads through the hole (#2807).
      this.patchCache(channelId, (cache) => mergeSincePage(cache, rows, limit));
      // A card that arrived while Realtime was down lands here instead.
      this.settleNotices(channelId, rows);
      // Advance the cursor to the newest row we just merged.
      let newest: string | null = null;
      let newestTs = "";
      for (const row of rows) {
        if (row.created_at > newestTs) {
          newestTs = row.created_at;
          newest = row.id;
        }
      }
      if (newest) this.writeLastSeen(channelId, newest);
    } catch {
      // Non-fatal: live rows still land, and the next return or rejoin reads
      // what this one didn't.
      if (this.ctx === ctx) this.oweRead(channelId);
    }
    return newestRead;
  }

  /**
   * The cursor's row is gone from the server (purged, its Realtime delete
   * missed), and a purge deletes in slices whose other deletes were missed the
   * same way. The newest page read in its place holds every row the server
   * has up to its own newest, so a confirmed row the thread holds up to that,
   * or up to the gone row's instant when the thread holds it, and the page
   * doesn't carry is gone too. Web's `loadNewer` drops them on the same
   * answer; without this, mobile, which has no `loadNewer`, would show them
   * until the thread was read again from scratch.
   *
   * Never creates a cache for a channel whose first read hasn't landed.
   */
  private dropPurged(
    channelId: string,
    gone: string,
    rows: readonly RawChatMessage[],
  ): void {
    this.ctx?.queryClient.setQueryData<ChannelCache>(
      chatMessagesKey(channelId),
      (cache) => {
        if (!cache) return cache;
        const goneRow = cache.byId[gone];
        const instants = [goneRow, ...rows]
          .map((row) => (row ? Date.parse(row.created_at) : Number.NaN))
          .filter((time) => !Number.isNaN(time));
        if (instants.length === 0) return cache;
        return dropUnreadThrough(cache, rows, Math.max(...instants));
      },
    );
  }

  /**
   * The rows after the channel's cursor, or its newest page when it has none,
   * with the page size they were read at. A cursor the server no longer knows
   * is dropped, unless a live row has replaced it meanwhile, the read is made
   * again as the newest page, and the dropped cursor comes back as `gone`.
   */
  private async readBackfill(
    backfill: BackfillFetcher,
    channelId: string,
  ): Promise<{
    rows: RawChatMessage[];
    limit: number;
    newest: boolean;
    gone?: string;
  }> {
    const newestPage = async () => ({
      rows: await backfill(channelId, { limit: FIRST_PAGE_LIMIT }),
      limit: FIRST_PAGE_LIMIT,
      newest: true,
    });
    const since = this.readLastSeen(channelId);
    if (!since) return newestPage();
    try {
      const limit = BACKFILL_PAGE_LIMIT;
      return {
        rows: await backfill(channelId, { since, limit }),
        limit,
        newest: false,
      };
    } catch (error) {
      if (!(error instanceof SinceCursorNotFoundError)) throw error;
      if (this.readLastSeen(channelId) === since) {
        this.writeLastSeen(channelId, null);
      }
      return { ...(await newestPage()), gone: since };
    }
  }

  /**
   * Evict any persisted heavy-command notice these rows confirm (#1909): the
   * card a heavy command (`/points`, `/task`, `/event`, `/hours`,
   * `/<vocab> add`) was waiting on. Now, not at the next load: by then the card
   * may be outside the loaded window, and the stored entry would come back as
   * a stale Retry.
   *
   * Addressed by each row's sender. A notice is filed under the member who
   * dispatched it, and the server posts that command's card as them.
   *
   * Guarded for the same reason as `readLastSeen`/`writeLastSeen`: this runs
   * inside the frame dispatch, after the cache merge, and an injected store is
   * not trusted to be no-throw.
   */
  private settleNotices(channelId: string, rows: RawChatMessage[]): void {
    try {
      const bySender = new Map<string, string[]>();
      for (const row of rows) {
        if (!row.sender_id || !row.client_message_id) continue;
        const ids = bySender.get(row.sender_id) ?? [];
        ids.push(row.client_message_id);
        bySender.set(row.sender_id, ids);
      }
      for (const [senderId, ids] of bySender) {
        dropNotices(channelId, senderId, ids, this.kvStore());
      }
    } catch {
      // A missed eviction leaves an entry the next load prunes if the card is
      // in its window; losing the cursor write after it would cost more.
    }
  }

  /**
   * A reaction or vote for `channelId`: its timeline cache, every thread reply cache of that channel
   * a panel holds, since a thread's replies never sit in the timeline's, and
   * every open thread's parent (`chatThreadKey`), which a panel draws from
   * its own read while the timeline doesn't hold it (#4034). No cache is
   * created here, the timeline's included (`patchLoadedCache`): a frame only
   * changes a row a cache already holds, and an empty timeline cache made
   * during a cold open drew "Welcome to #channel" over a channel with history
   * whenever anyone in the chapter reacted (#6019).
   */
  private patchActionCaches(
    channelId: string,
    updater: (cache: ChannelCache) => ChannelCache,
  ): void {
    if (!this.ctx) return;
    patchLoadedCache(this.ctx.queryClient, channelId, updater);
    const threads = this.ctx.queryClient.getQueriesData<unknown>({
      queryKey: [CHAT_MESSAGE_QUERY_ROOT, channelId, "thread"],
    });
    for (const [key, data] of threads) {
      if (!data) continue;
      if (chatThreadRepliesIds(key) !== null) {
        this.ctx.queryClient.setQueryData<ChannelCache>(key, (prev) =>
          prev ? updater(prev) : prev,
        );
      } else if (chatThreadIds(key) !== null) {
        this.ctx.queryClient.setQueryData<ThreadParentRead>(key, (prev) =>
          prev ? patchThreadParent(prev, updater) : prev,
        );
      }
    }
  }

  /**
   * A live row or a backfill page for the timeline. Made when the timeline
   * holds no cache (a first read in flight, or a cache cleared under a
   * mounted conversation), and then marked for its newest page, so the
   * rows that made it are never all the conversation draws
   * (`writeConversationCache`).
   */
  private patchCache(
    channelId: string,
    updater: (cache: ChannelCache) => ChannelCache,
  ): void {
    if (!this.ctx) return;
    writeConversationCache(
      this.ctx.queryClient,
      chatMessagesKey(channelId),
      updater,
    );
  }

  private computeStatus(): ConnectionStatus {
    if (this.offline) return "offline";
    if (this.channels.size === 0) return "live";
    // Degraded, and the poll loop is running — messages are arriving, just
    // late. That is a materially different thing to tell the user than
    // "reconnecting", where nothing is arriving at all.
    if (this.polling) return "polling";
    return this.anyChannelReconnecting() ? "reconnecting" : "live";
  }

  private emitStatus(): void {
    this.syncPollingState();
    const status = this.computeStatus();
    for (const cb of this.statusListeners) cb(status);
  }
}

export const chatRealtime = new ChatRealtimeManager();
