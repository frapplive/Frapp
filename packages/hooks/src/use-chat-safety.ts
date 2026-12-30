"use client";

import { useCallback, useMemo } from "react";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { statusOf, throwUnlessOk, type components } from "@repo/api-sdk";
import type { BlockListStatus } from "@repo/validation";
import { createChapterQueryKeys } from "./chapter-query-keys";
import {
  CHANNEL_LIST_KEY,
  CHANNEL_LATEST_MESSAGES_KEY,
  CHANNEL_UNREAD_COUNTS_KEY,
} from "./use-chat";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { needsYouKeys } from "./needs-you";
import {
  dropReceivedRequest,
  invalidateSharedConversations,
  type MetIn,
} from "./shared-conversations-cache";
import { suggestionKeys } from "./suggestions-board";
import { rosterQueryKey } from "./use-members";
import { OTHER_CHAPTERS_KEY } from "./other-chapters";
import { notificationKeys } from "./use-notifications";

// ── Report and block (#2257) ────────────────────────────────────────────────
//
// The member-side controls App Store Guideline 1.2 asks for, over
// `POST /v1/chat/reports` and `GET|POST|DELETE /v1/chat/blocks`, and between
// chapters `/v1/blocks`. Contract: `spec/behavior/chat/README.md` § Report and
// block, `spec/behavior/chat/between-chapters.md`.
//
// These hooks deliberately stop at the block list and the unread counts.
// Refreshing a chat thread's message cache is the caller's job: that cache's key lives in `@repo/chat-core`, which
// this leaf package must not depend on (see `use-points.ts`), so each app
// composes it where it has both halves in scope.

/** One per chapter: a block is scoped to the chapter it was made in. */
export const chatBlockKeys = createChapterQueryKeys("chat-blocks");

/**
 * Where the confirmed-changes overlay lives: under the chapter, but outside
 * `lists()`, so invalidating the list never drops it. In-memory like the rest
 * of the query cache, so it is session-scoped, and chapter-scoped by key (the
 * mobile app also clears the whole cache on a chapter switch).
 */
export function confirmedBlockChangesKey(chapterId: string) {
  return [...chatBlockKeys.chapter(chapterId), "confirmed"] as const;
}

/**
 * Which list masks a conversation. `chapter` is the blocks made in the active
 * chapter. `between` is every block the viewer made on anyone, in any chapter
 * or between them, and masks the conversations people from several are in.
 */
export type BlockScope = "chapter" | "between";

/** The viewer's one list of everyone they blocked, whichever chapter is open. */
const SHARED_BLOCKS_KEY = ["shared-blocks"] as const;
const SHARED_BLOCK_LIST_KEY = [...SHARED_BLOCKS_KEY, "list"] as const;
const SHARED_BLOCK_CHANGES_KEY = [...SHARED_BLOCKS_KEY, "confirmed"] as const;

/** Someone blocked, as the `between` list names them. */
type BlockedPersonRow = components["schemas"]["BlockedPersonDto"];

export type ChatReportReason =
  components["schemas"]["CreateChatReportDto"]["reason"];

export type ChatReport = components["schemas"]["ChatReportDto"];

export interface BlockedUserIds {
  /**
   * Everyone known to be blocked: the last list the server returned, with
   * every block and unblock this client has confirmed since applied on top
   * (see `applyConfirmedBlockChange`). Possibly stale when `status` is not
   * `ready`, and empty when nothing was ever read or confirmed.
   *
   * Safe to use as a **floor** in every status (anyone on it is blocked as far
   * as anything this client has seen says), never as a ceiling: an id missing
   * from a stale or empty list proves nothing. That is why `status` exists.
   */
  ids: ReadonlySet<string>;
  /**
   * Members this client confirmed unblocking this session whom no read since
   * has contradicted. The only positive evidence a block *ended*: a ready list
   * that merely lacks someone does not prove it, because that is also what a
   * block made on another device looks like until the list is re-read.
   */
  unblocked: ReadonlySet<string>;
  /** About the server's list only: a confirmed change does not make it `ready`. */
  status: BlockListStatus;
  /** Re-reads the list. Bound to the query, so safe to hand to a button. */
  retry: () => void;
  /** True while any read of the list is in flight, including a retry. */
  isRetrying: boolean;
  /**
   * True while a read is parked waiting for the network (TanStack's `paused`
   * fetch status: the device is offline, so the query's retry waits for
   * reconnect). `retry` cannot run it any sooner — the read resumes on its own
   * when the device is back online — so a retry control should say that
   * rather than offer a tap that visibly does nothing.
   */
  isPaused: boolean;
  /**
   * When the server's list was last read successfully (TanStack's
   * `dataUpdatedAt`), or `0` if it has not been read since the query cache
   * was last cleared. A failed refetch does not move it. Web keys its
   * persisted block-list floor on it (#2688): the floor is written from a
   * ready read, under the same tenant guard as the rest of the first-chunk
   * cache, and consulted only while this is `0`.
   */
  readAt: number;
}

/** One server read of the list, and which confirmed changes it could reflect. */
interface BlockListRead {
  ids: string[];
  /** `blockChangeSeq` when the read started — see `confirmedBlockChangesKey`. */
  readSeq: number;
  /** Their names: only the `between` list has any, a chapter has its roster. */
  people: readonly BlockedPersonRow[];
}

/** A block or unblock the server confirmed to this client. */
interface ConfirmedBlockChange {
  blocked: boolean;
  seq: number;
}

/** The latest confirmed change per `users.id`. */
type ConfirmedBlockChanges = Readonly<Record<string, ConfirmedBlockChange>>;

const NO_IDS: ReadonlySet<string> = new Set();
const NO_CHANGES: ConfirmedBlockChanges = {};
const NO_PEOPLE: readonly BlockedPersonRow[] = [];

/**
 * Orders confirmed changes against list reads, across every chapter and client.
 *
 * A read records the value when it *starts*; a change takes the next value when
 * the server *confirms* it. So a read whose `readSeq` is at least a change's
 * `seq` started after that change committed and reflects it, and one below it
 * may be the pre-change list — which is exactly the response a read already in
 * flight during a Block returns (#2257 review, finding 5b). Module-level and
 * monotonic; only ordering matters, never the value.
 */
let blockChangeSeq = 0;

/**
 * Narrows the response to its id array, throwing on anything else.
 *
 * Throwing rather than defaulting to `[]` is the point: a body this client
 * cannot read is an unavailable list, not an empty one, and only an error puts
 * the query where `useBlockedUserIds` reports it as such.
 */
function readBlockedUserIds(data: unknown): string[] {
  const ids =
    data && typeof data === "object" && "blocked_user_ids" in data
      ? (data as { blocked_user_ids: unknown }).blocked_user_ids
      : undefined;
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
    throw new Error("Unreadable block list");
  }
  return ids;
}

/**
 * The server's last list with every confirmed change it could not have seen
 * applied on top. A change the read *did* see is the server's to answer for:
 * applying it anyway would override a block or unblock made since on another
 * device.
 */
function effectiveBlockList(
  read: BlockListRead | undefined,
  changes: ConfirmedBlockChanges,
): { ids: ReadonlySet<string>; unblocked: ReadonlySet<string> } {
  const ids = new Set(read?.ids ?? []);
  const unblocked = new Set<string>();
  for (const [userId, change] of Object.entries(changes)) {
    const reflected = read !== undefined && change.seq <= read.readSeq;
    if (reflected) {
      if (!change.blocked && !ids.has(userId)) unblocked.add(userId);
      continue;
    }
    if (change.blocked) {
      ids.add(userId);
    } else {
      ids.delete(userId);
      unblocked.add(userId);
    }
  }
  if (ids.size === 0 && unblocked.size === 0) {
    return { ids: NO_IDS, unblocked: NO_IDS };
  }
  return { ids, unblocked };
}

/** The chapter's block list. */
function blockListQuery(client: FrappClient, chapterId: string) {
  return queryOptions({
    queryKey: chatBlockKeys.list(chapterId),
    queryFn: async ({ signal }): Promise<BlockListRead> => {
      // Taken before the request leaves: a change confirmed after this point
      // may or may not be in the answer, so the overlay keeps applying it.
      const readSeq = blockChangeSeq;
      const result = await client.GET("/v1/chat/blocks", { signal });
      throwUnlessOk(result);
      return {
        ids: readBlockedUserIds(result.data),
        readSeq,
        people: NO_PEOPLE,
      };
    },
  });
}

/**
 * The `between` list, which Settings' Blocked members shows and loads ahead
 * (#7605).
 */
export function sharedBlocksQuery(client: FrappClient) {
  return queryOptions({
    queryKey: SHARED_BLOCK_LIST_KEY,
    queryFn: async ({ signal }): Promise<BlockListRead> => {
      const readSeq = blockChangeSeq;
      const result = await client.GET("/v1/blocks", { signal });
      throwUnlessOk(result);
      const people = result.data?.people;
      if (!Array.isArray(people)) throw new Error("Unreadable block list");
      return { ids: people.map((person) => person.user_id), readSeq, people };
    },
  });
}

/**
 * The viewer's own blocked members in the active chapter, or everyone they
 * blocked anywhere ({@link BlockScope}), with an honest status.
 *
 * **An error wins over cached data.** TanStack v5 keeps `data` when a refetch
 * fails and only moves `status` to `"error"`, so reading `data` first would
 * report `ready` with a list the server just failed to confirm (#2315 defect
 * 3). The ids survive only as a floor.
 *
 * **A paused fetch is unavailable, not loading.** Under `offlineFirst`, or
 * offline under the default network mode, a first read parks until reconnect
 * and `status` stays `"pending"` the whole time; reporting that as "loading"
 * would promise a list that is not coming.
 *
 * **Confirmed changes apply whatever the status.** A Block the server
 * confirmed takes effect at once even while the list is loading or
 * unavailable, and an Unblock removes the id from the floor — the overlay
 * `applyConfirmedBlockChange` keeps, never a write into the list's own query,
 * which would flip it to `ready` (#2257 review, finding 5a).
 *
 * **No polling.** Retries ride the app's query defaults (reconnect, foreground)
 * and the `retry` handle a screen puts behind a button. An error-only
 * `refetchInterval` becomes a permanent 30s poll for every member once the
 * endpoint is down, because v5 sits at `"error"` indefinitely while keeping
 * `data` (#2315 defect 6).
 */
export function useBlockedUserIds(
  scope: BlockScope = "chapter",
): BlockedUserIds & Pick<BlockListRead, "people"> {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const between = scope === "between";
  // `chapterId!` is safe under `enabled`: the factory refuses a null chapter
  // by design, and the query never runs without one.
  const query = useQuery<BlockListRead>({
    ...(between
      ? sharedBlocksQuery(client)
      : blockListQuery(client, chapterId!)),
    enabled: !!chapterId,
  } as UseQueryOptions<BlockListRead>);

  const changesKey: QueryKey = between
    ? SHARED_BLOCK_CHANGES_KEY
    : confirmedBlockChangesKey(chapterId!);
  const changesQuery = useQuery({
    queryKey: changesKey,
    // Never a source of truth — only `applyConfirmedBlockChange` writes this
    // key. Returning the cached value means a broad invalidation (say, of the
    // whole `chat-blocks` family) re-reads the overlay rather than wiping it.
    queryFn: () =>
      queryClient.getQueryData<ConfirmedBlockChanges>(changesKey) ?? NO_CHANGES,
    initialData: NO_CHANGES,
    staleTime: Infinity,
    gcTime: Infinity,
    enabled: !!chapterId,
  });

  const {
    data,
    dataUpdatedAt,
    isError,
    isSuccess,
    fetchStatus,
    isFetching,
    refetch,
  } = query;
  const changes = changesQuery.data;
  const { ids, unblocked } = useMemo(
    () => effectiveBlockList(data, changes),
    [data, changes],
  );
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const status: BlockListStatus = isError
    ? "unavailable"
    : isSuccess
      ? "ready"
      : fetchStatus === "paused"
        ? "unavailable"
        : "loading";

  return {
    ids,
    unblocked,
    status,
    retry,
    isRetrying: isFetching,
    isPaused: fetchStatus === "paused",
    readAt: data === undefined ? 0 : dataUpdatedAt,
    people: data?.people ?? NO_PEOPLE,
  };
}

/**
 * Record a confirmed block/unblock, then re-read the list.
 *
 * The change goes into its own overlay rather than into the list's query:
 * `setQueryData` always lands as `success`, so writing over a list sitting at
 * `"error"` would flip an unavailable list to `ready` with whatever stale ids it
 * held, and seeding a list that was never read would report `ready` with one id
 * and nobody else blocked. The overlay applies in every status, so the change
 * still takes effect at once.
 *
 * A read already in flight started before the change and may answer with the
 * pre-change list. `invalidateQueries` does not cancel a *first* read (TanStack
 * dedupes onto it when there is no data yet), so it is cancelled explicitly
 * before the re-read; the `seq` ordering keeps the change applied even if that
 * stale answer lands anyway.
 *
 * A block made here masks the person between chapters too. An unblock may
 * not: another block on them can remain, so only that list's next read says.
 */
export async function applyConfirmedBlockChange(
  queryClient: QueryClient,
  chapterId: string,
  userId: string,
  blocked: boolean,
): Promise<void> {
  confirmBlockChange(
    queryClient,
    blocked
      ? [confirmedBlockChangesKey(chapterId), SHARED_BLOCK_CHANGES_KEY]
      : [confirmedBlockChangesKey(chapterId)],
    userId,
    blocked,
  );
  await rereadBlockLists(queryClient, [
    chatBlockKeys.lists(chapterId),
    SHARED_BLOCK_LIST_KEY,
  ]);
  rereadSharedAfterBlock(queryClient, chapterId);
  rereadChapterAfterBlock(queryClient, chapterId);
}

/**
 * The same for `/v1/blocks`. An unblock there ends every block on them, the
 * chapter's own among them; a block leaves the chapter's list as it is.
 */
async function applyConfirmedSharedBlockChange(
  queryClient: QueryClient,
  chapterId: string | null,
  userId: string,
  blocked: boolean,
): Promise<void> {
  const here = blocked ? null : chapterId;
  confirmBlockChange(
    queryClient,
    [
      SHARED_BLOCK_CHANGES_KEY,
      ...(here ? [confirmedBlockChangesKey(here)] : []),
    ],
    userId,
    blocked,
  );
  await rereadBlockLists(queryClient, [
    SHARED_BLOCK_LIST_KEY,
    ...(here ? [chatBlockKeys.lists(here)] : []),
  ]);
  rereadSharedAfterBlock(queryClient, chapterId);
  if (here) rereadChapterAfterBlock(queryClient, here);
}

function confirmBlockChange(
  queryClient: QueryClient,
  overlays: readonly QueryKey[],
  userId: string,
  blocked: boolean,
): void {
  blockChangeSeq += 1;
  const seq = blockChangeSeq;
  for (const overlay of overlays) {
    queryClient.setQueryData<ConfirmedBlockChanges>(overlay, (prev) => ({
      ...(prev ?? NO_CHANGES),
      [userId]: { blocked, seq },
    }));
  }
}

async function rereadBlockLists(
  queryClient: QueryClient,
  lists: readonly QueryKey[],
): Promise<void> {
  await Promise.all(
    lists.map((queryKey) => queryClient.cancelQueries({ queryKey })),
  );
  for (const queryKey of lists) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/** What any block changes outside the lists: previews and counts between chapters, and the bell. */
function rereadSharedAfterBlock(
  queryClient: QueryClient,
  chapterId: string | null,
): void {
  void invalidateSharedConversations(queryClient);
  // Who can be found at another chapter, and what their card says.
  void queryClient.invalidateQueries({ queryKey: OTHER_CHAPTERS_KEY });
  // The in-app notification list withholds a blocked member's chat rows, the
  // ones written before the block included (#2715). Without this the web
  // drawer, whose query stays mounted in the dashboard shell, keeps showing
  // their message previews after a block until something else refetches.
  if (!chapterId) return;
  void queryClient.invalidateQueries({
    queryKey: notificationKeys.lists(chapterId),
  });
}

function rereadChapterAfterBlock(
  queryClient: QueryClient,
  chapterId: string,
): void {
  // The unread and mention counts follow the list too:
  // `get_channel_unread_counts` skips a sender the caller blocked (#2521).
  // Without this a block leaves the blocked member's messages on the badges,
  // and an unblock leaves them off, until something next refetches the counts.
  void queryClient.invalidateQueries({
    queryKey: CHANNEL_UNREAD_COUNTS_KEY,
  });
  // And Chat home's previews: `get_channel_latest_messages` skips a blocked
  // sender the same way, so a cached row would keep showing what they wrote.
  void queryClient.invalidateQueries({
    queryKey: CHANNEL_LATEST_MESSAGES_KEY,
  });
  // And the channel list, re-read together with the counts: a hidden 1:1 DM
  // stays hidden only while no member the viewer has not blocked has written
  // in it (`get_hidden_channel_ids`), so an unblock can resurface one. Re-read
  // alone, the counts would badge that DM while the cached list still files
  // it under Hidden conversations, where no row shows a badge. `exact`, so
  // this re-reads the list and not every channel query under its prefix.
  void queryClient.invalidateQueries({
    queryKey: CHANNEL_LIST_KEY,
    exact: true,
  });
  // And Needs you over the channel list, which leaves out a blocked member's
  // cards and masks a reminder on their message.
  void queryClient.invalidateQueries({
    queryKey: needsYouKeys.chapter(chapterId),
  });
  // And the suggestions board, which leaves out what they posted from this
  // chapter (#8869), whichever chapter it is read in.
  void queryClient.invalidateQueries({ queryKey: suggestionKeys.all });
}

/**
 * Block someone, by their `users.id`. Idempotent server-side, so a retry is
 * safe. Silent to the blocked member by contract — nothing here, and nothing
 * in the response, tells them.
 *
 * Someone of the active chapter or council gets that chapter's block, met in a
 * conversation between chapters or not: it counts there too, and only it hides
 * what they write in the chapter's own channels. `met` is where someone from
 * another chapter was met, whose block is on the person. While the roster can't
 * say which they are, the server does. Someone who only sent a request is
 * blocked by declining it, which makes whichever block is right.
 *
 * A 404 means they aren't a member of this chapter, nor, with
 * `met`, in that conversation (the API's `Member not found`); read
 * it with `statusOf` rather than showing a connection error.
 */
export function useBlockMember(met: MetIn | null = null) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const blockInChapter = async (userId: string) => {
    throwUnlessOk(
      await client.POST("/v1/chat/blocks", { body: { user_id: userId } }),
    );
    return "chapter" as const;
  };
  const blockPerson = async (userId: string, channelId: string) => {
    throwUnlessOk(
      await client.POST("/v1/blocks", {
        body: { user_id: userId, channel_id: channelId },
      }),
    );
    return "between" as const;
  };
  return useMutation({
    mutationKey: ["chat-blocks", "block-member"],
    mutationFn: async (userId: string): Promise<BlockScope | "either"> => {
      if (met === null) return blockInChapter(userId);
      if ("requestId" in met) {
        await declineRequest(client, met.requestId, { block: true });
        return "either";
      }
      const { channelId } = met;
      const roster = queryClient.getQueryData<{ user_id: string }[]>(
        rosterQueryKey(chapterId),
      );
      if (roster && !roster.some((member) => member.user_id === userId)) {
        return blockPerson(userId, channelId);
      }
      try {
        return await blockInChapter(userId);
      } catch (error) {
        if (statusOf(error) !== 404) throw error;
        return blockPerson(userId, channelId);
      }
    },
    onSuccess: async (made, userId) => {
      if (met && "requestId" in met) {
        await dropReceivedRequest(queryClient, met.requestId);
      }
      if (made !== "chapter") {
        await applyConfirmedSharedBlockChange(
          queryClient,
          chapterId,
          userId,
          true,
        );
      }
      if (made !== "between" && chapterId) {
        await applyConfirmedBlockChange(queryClient, chapterId, userId, true);
      }
    },
    onError: (error) => {
      if (met && "requestId" in met && statusOf(error) === 404) {
        void invalidateSharedConversations(queryClient);
      }
    },
  });
}

/** Unblock. The API answers 204 whether or not a block existed. */
export function useUnblockMember() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["chat-blocks", "unblock-member"],
    mutationFn: async (userId: string) => {
      const result = await client.DELETE("/v1/chat/blocks/{userId}", {
        params: { path: { userId } },
      });
      throwUnlessOk(result);
    },
    onSuccess: async (_data, userId) => {
      if (!chapterId) return;
      await applyConfirmedBlockChange(queryClient, chapterId, userId, false);
    },
  });
}

/** End every block on someone, wherever it was made. */
export function useUnblockEverywhere() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["shared-blocks", "unblock-everywhere"],
    mutationFn: async (userId: string) => {
      const result = await client.DELETE("/v1/blocks/{userId}", {
        params: { path: { userId } },
      });
      throwUnlessOk(result);
    },
    onSuccess: (_data, userId) =>
      applyConfirmedSharedBlockChange(queryClient, chapterId, userId, false),
  });
}

export interface ReportMessageInput {
  messageId: string;
  reason: ChatReportReason;
  /** Optional free text; blank is sent as absent. The API caps it at 1000. */
  details?: string;
}

export interface ReportMessageResult {
  report: ChatReport;
  /**
   * The API already held an open report from this member on this message and
   * returned it unchanged, so nothing new reached the queue. A client must not
   * say "Report sent" for this.
   */
  alreadyReported: boolean;
}

/** Report ids `POST /v1/chat/reports` has handed this client this session. */
const reportIdsSeen = new Set<string>();

/**
 * How much older than the response's own `Date` a report's `created_at` may be
 * and still be the row this request inserted. The insert stamps `created_at`
 * inside the request, so a fresh report is at most one request duration older;
 * a minute is generous for that and far short of a member re-opening the sheet
 * to report the same message again.
 */
const FRESH_REPORT_WINDOW_MS = 60_000;

/**
 * Whether the API answered with a report that already existed.
 *
 * The API keeps one open report per member per message and returns that first
 * report, unchanged and still a 2xx, to a second attempt — so the only evidence
 * is in the row. Any one of three signals decides:
 *
 * 1. This client has had that id back before this session.
 * 2. The row's reason or details differ from what was just sent; a new row
 *    stores exactly what the request carried.
 * 3. The row predates the response by more than a request could take. Measured
 *    against the response's `Date` header, the server's own clock, never the
 *    device's; with no readable header this signal abstains.
 */
function isExistingReport(
  report: ChatReport,
  sent: { reason: ChatReportReason; details: string | null },
  response: Response,
): boolean {
  if (reportIdsSeen.has(report.id)) return true;
  if (report.reason !== sent.reason) return true;
  if ((report.details ?? null) !== sent.details) return true;
  const serverNow = Date.parse(response.headers?.get("date") ?? "");
  const filedAt = Date.parse(report.created_at);
  return (
    Number.isFinite(serverNow) &&
    Number.isFinite(filedAt) &&
    serverNow - filedAt > FRESH_REPORT_WINDOW_MS
  );
}

/**
 * File a report as the signed-in member. The API authorizes it as a read of the
 * message's channel and keeps one open report per member per message, so a
 * double tap or a retry returns the same report rather than queueing two —
 * `alreadyReported` says when that happened.
 */
export function useReportMessage() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["chat-reports", "report-message"],
    mutationFn: async ({
      messageId,
      reason,
      details,
    }: ReportMessageInput): Promise<ReportMessageResult> => {
      const trimmed = details?.trim() || null;
      const result = await client.POST("/v1/chat/reports", {
        body: {
          message_id: messageId,
          reason,
          ...(trimmed ? { details: trimmed } : {}),
        },
      });
      throwUnlessOk(result);
      const report = result.data;
      // A 2xx with no body is not a report anyone can point at; saying "sent"
      // over it would be faking success.
      if (!report) throw new Error("The report response had no body");
      const alreadyReported = isExistingReport(
        report,
        { reason, details: trimmed },
        result.response,
      );
      reportIdsSeen.add(report.id);
      return { report, alreadyReported };
    },
  });
}

export interface ReportOutsideInput {
  /** The conversation, or the request they sent. */
  of: MetIn;
  reason: ChatReportReason;
  details?: string;
}

/**
 * Reports someone at another chapter to Frapp's team: a conversation with them,
 * whose last messages of theirs go with it, or a request of theirs, which it
 * declines too. One report of either is open at a time: `alreadyReported` says
 * the first still is, and nothing new was sent.
 */
export function useReportOutside() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["chat-reports", "report-outside"],
    mutationFn: async ({
      of,
      reason,
      details,
    }: ReportOutsideInput): Promise<{ alreadyReported: boolean }> => {
      const trimmed = details?.trim();
      const body = { reason, ...(trimmed ? { details: trimmed } : {}) };
      const result =
        "requestId" in of
          ? await client.POST("/v1/chat/reports/requests", {
              body: { request_id: of.requestId, ...body },
            })
          : await client.POST("/v1/chat/reports/conversations", {
              body: { channel_id: of.channelId, ...body },
            });
      throwUnlessOk(result);
      if (!result.data) throw new Error("The report response had no body");
      return { alreadyReported: result.data.already_reported };
    },
    onSuccess: async (_sent, { of }) => {
      if ("requestId" in of) {
        await dropReceivedRequest(queryClient, of.requestId);
      }
    },
    onError: (error, { of }) => {
      if ("requestId" in of && statusOf(error) === 404) {
        void invalidateSharedConversations(queryClient);
      }
    },
  });
}

/**
 * Says no to a request, and with `block` to whoever sent it from then on. They
 * are told of neither.
 */
export async function declineRequest(
  client: FrappClient,
  id: string,
  body: { block?: boolean } = {},
): Promise<void> {
  throwUnlessOk(
    await client.POST("/v1/shared-conversations/requests/{id}/decline", {
      params: { path: { id } },
      body,
    }),
  );
}
