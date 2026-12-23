/**
 * Pure, immutable operations on the normalized per-channel chat cache.
 *
 * Every function returns a new `ChannelCache` (never mutates) so React Query's
 * structural sharing and re-render detection work. `mergeServerRow` is the one
 * idempotent entry point shared by the Edge Function response, the Postgres
 * Changes echo, and the REST backfill — whichever arrives first wins and the
 * rest are no-ops, keyed simultaneously on `client_message_id` and server `id`.
 */

import type { QueryClient, QueryKey } from "@tanstack/react-query";
import {
  type ChannelCache,
  type ChatMessage,
  type RawChatMessage,
  type RawChatMessageAction,
  type ReplayRequest,
  chatMessagesKey,
  normalizeRow,
  toRawRow,
} from "./types";
import { DELETED_MESSAGE_PLACEHOLDER } from "./reply-preview";
import { compareInstants, normalizeInstant } from "./instant-order";

export function emptyCache(): ChannelCache {
  return { byId: {}, order: [], actionIndex: {} };
}

function createdAtOf(cache: ChannelCache, key: string): string {
  return cache.byId[key]?.created_at ?? "";
}

/**
 * Binary-searches `order` for the insert position keeping it ascending by
 * the instant `created_at` names, never its text (`instant-order.ts`, #7581).
 * A row at the same instant as one already held goes after it.
 */
function insertIndex(cache: ChannelCache, createdAt: string): number {
  const { order } = cache;
  let lo = 0;
  let hi = order.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (compareInstants(createdAtOf(cache, order[mid]!), createdAt) <= 0) {
      lo = mid + 1;
    } else hi = mid;
  }
  return lo;
}

/**
 * Places an already-stored key in `order` at its sorted position. A key
 * `order` already holds is moved when its row's time no longer fits between
 * its neighbours (a re-merge that changed `created_at`), and left where it is
 * otherwise.
 */
function withOrderedKey(cache: ChannelCache, key: string): string[] {
  const held = cache.order.indexOf(key);
  if (held !== -1) {
    if (fitsAt(cache, held)) return cache.order;
    const without = cache.order.slice();
    without.splice(held, 1);
    return withOrderedKey({ ...cache, order: without }, key);
  }
  const at = insertIndex(cache, createdAtOf(cache, key));
  const next = cache.order.slice();
  next.splice(at, 0, key);
  return next;
}

/** Whether the row at `index` is no earlier than the one before it and no later than the one after. */
function fitsAt(cache: ChannelCache, index: number): boolean {
  const { order } = cache;
  const own = createdAtOf(cache, order[index]!);
  const before = index > 0 ? createdAtOf(cache, order[index - 1]!) : null;
  const after =
    index < order.length - 1 ? createdAtOf(cache, order[index + 1]!) : null;
  return (
    (before === null || compareInstants(before, own) <= 0) &&
    (after === null || compareInstants(own, after) <= 0)
  );
}

/** Inserts/updates an optimistic message keyed by its client_message_id. */
export function upsertOptimistic(
  cache: ChannelCache,
  message: ChatMessage,
): ChannelCache {
  const key = message.client_message_id;
  // A row upserted again is the same send: the outbox hydrate rebuilds every
  // queued row on each channel open, and a retry re-sends one, each stamped
  // with the clock at that moment. It keeps the time it was first drawn at,
  // so it doesn't jump below everything said since (#7581 review).
  const held = cache.byId[key];
  const placed =
    held && held._status !== "confirmed"
      ? { ...message, created_at: held.created_at }
      : message;
  const byId = { ...cache.byId, [key]: placed };
  const base: ChannelCache = { ...cache, byId };
  return { ...base, order: withOrderedKey(base, key) };
}

interface AppliedServerRow {
  serverKey: string;
  removedClientKey: string | null;
  previousCreatedAt: string | undefined;
  nextCreatedAt: string;
}

/**
 * Merges one server row into a batch-local cloned `byId` map, carrying over
 * reactions, actions, and block-mask verdicts from any prior entry.
 */
function applyServerRowToById(
  byId: Record<string, ChatMessage>,
  row: RawChatMessage,
): AppliedServerRow {
  const incoming = normalizeRow(row);
  const serverKey = incoming.id;
  const clientKey = incoming.client_message_id;

  // Carry reactions AND hydrated action rows from whichever prior entry
  // exists (server key wins). Server message rows never carry actions —
  // `normalizeRow` always emits `actions: []`; the rows arrive only via the
  // initial-load hydration and the actions channel — so a re-merge of the
  // same message (backfill overlap on a missing last-seen cursor, or a
  // pin/edit UPDATE echo) must not wipe them: the actions channel only
  // delivers *new* inserts, so a wiped tally has no self-heal path.
  const overwritten = byId[serverKey];
  const prior = overwritten ?? byId[clientKey];
  const reactions = prior?.reactions ?? {};
  const actions = prior?.actions ?? incoming.actions;

  // Drop a distinct optimistic entry (key === client_message_id !== server id).
  let removedClientKey: string | null = null;
  if (clientKey !== serverKey && byId[clientKey]) {
    delete byId[clientKey];
    removedClientKey = clientKey;
  }

  // Everything else — `_blockEvaluated` included — is the incoming row's, never
  // carried from `prior`. A pin/edit UPDATE echo of a server-masked row writes
  // the raw, unmasked content; keeping the prior row's "the server evaluated
  // this" would vouch for content the server never saw (#2315 defect 5).
  //
  // One thing is carried: the server's *verdict* that it masked this message
  // for the viewer. The echo's row lands as usual — unevaluated, with its own
  // content and pin/edit/delete state — but keeps `sender_blocked: true`, so
  // the client still knows the server withheld this sender's words here.
  // Dropping it left the client's own list as the only guard, and a list that
  // read `ready` but predated a block made on another device showed a pinned
  // or edited message from a blocked member in full. A later REST read of the
  // row is the server's answer again and replaces it outright.
  const carriesMask =
    overwritten?.sender_blocked === true &&
    !incoming._blockEvaluated &&
    overwritten.sender_id === incoming.sender_id;
  byId[serverKey] = {
    ...incoming,
    ...(carriesMask ? { sender_blocked: true } : {}),
    ...(carriesPreviewMask(overwritten, incoming)
      ? {
          thread: {
            ...incoming.thread!,
            last_reply: {
              ...incoming.thread!.last_reply!,
              sender_blocked: true,
            },
          },
        }
      : {}),
    ...(carriesForwardMask(overwritten, incoming)
      ? {
          forwarded_from: {
            ...incoming.forwarded_from!,
            sender_blocked: true,
          },
        }
      : {}),
    actions,
    reactions,
  };

  return {
    serverKey,
    removedClientKey,
    previousCreatedAt: overwritten?.created_at,
    nextCreatedAt: incoming.created_at,
  };
}

/**
 * Idempotently merges a canonical server row. If an optimistic row with the
 * same `client_message_id` exists, it is replaced (its reactions carried over);
 * if the server id is already present, this is a harmless overwrite.
 */
export function mergeServerRow(
  cache: ChannelCache,
  row: RawChatMessage,
): ChannelCache {
  const byId = { ...cache.byId };
  const { serverKey, removedClientKey } = applyServerRowToById(byId, row);
  const order = removedClientKey
    ? cache.order.filter((k) => k !== removedClientKey)
    : cache.order;
  const next: ChannelCache = { ...cache, byId, order };
  return { ...next, order: withOrderedKey(next, serverKey) };
}

type BatchRowMergeResult =
  | { changed: false; cache: ChannelCache }
  | {
      changed: true;
      byId: Record<string, ChatMessage>;
      order: string[];
      cache: ChannelCache;
    };

/**
 * Merges a batch of server rows in a single pass: clones `byId` once, filters
 * removed keys once, stably sorts new/repositioned keys by instant, and runs
 * one linear two-pointer merge with `cache.order`.
 */
function mergeServerRowsBatch(
  cache: ChannelCache,
  rows: readonly RawChatMessage[],
  shouldMerge?: (
    row: RawChatMessage,
    byId: Record<string, ChatMessage>,
  ) => boolean,
): BatchRowMergeResult {
  if (rows.length === 0) return { changed: false, cache };

  let byId: Record<string, ChatMessage> | null = null;
  let existingOrderKeys: Set<string> | null = null;
  let removedKeys: Set<string> | null = null;
  let pendingInsertRank: Map<string, number> | null = null;
  let rank = 0;

  for (const row of rows) {
    const currentById = byId ?? cache.byId;
    if (shouldMerge && !shouldMerge(row, currentById)) continue;

    if (byId === null) {
      byId = { ...cache.byId };
      existingOrderKeys = new Set(cache.order);
    }

    const { serverKey, removedClientKey, previousCreatedAt, nextCreatedAt } =
      applyServerRowToById(byId, row);

    if (removedClientKey !== null) {
      if (existingOrderKeys!.has(removedClientKey)) {
        (removedKeys ??= new Set()).add(removedClientKey);
      }
      pendingInsertRank?.delete(removedClientKey);
    }

    const stillInExistingOrder =
      existingOrderKeys!.has(serverKey) && !removedKeys?.has(serverKey);
    if (stillInExistingOrder) {
      if (
        previousCreatedAt === undefined ||
        compareInstants(previousCreatedAt, nextCreatedAt) !== 0
      ) {
        (removedKeys ??= new Set()).add(serverKey);
        (pendingInsertRank ??= new Map()).set(serverKey, rank++);
      }
    } else if (!pendingInsertRank) {
      pendingInsertRank = new Map([[serverKey, rank++]]);
    } else if (!pendingInsertRank.has(serverKey)) {
      pendingInsertRank.set(serverKey, rank++);
    } else if (
      previousCreatedAt !== undefined &&
      compareInstants(previousCreatedAt, nextCreatedAt) !== 0
    ) {
      pendingInsertRank.set(serverKey, rank++);
    }
  }

  if (byId === null) return { changed: false, cache };

  let nextOrder: string[];
  if (!removedKeys && !pendingInsertRank) {
    nextOrder = cache.order;
  } else {
    const remainingOrder = removedKeys
      ? cache.order.filter((k) => !removedKeys!.has(k))
      : cache.order;

    if (!pendingInsertRank || pendingInsertRank.size === 0) {
      nextOrder = remainingOrder;
    } else {
      const toInsert = Array.from(pendingInsertRank.keys());
      toInsert.sort(
        (a, b) =>
          compareInstants(byId![a]!.created_at, byId![b]!.created_at) ||
          pendingInsertRank!.get(a)! - pendingInsertRank!.get(b)!,
      );

      if (remainingOrder.length === 0) {
        nextOrder = toInsert;
      } else {
        nextOrder = [];
        let i = 0;
        let j = 0;
        while (i < remainingOrder.length && j < toInsert.length) {
          const heldKey = remainingOrder[i]!;
          const incomingKey = toInsert[j]!;
          if (
            compareInstants(
              byId[heldKey]?.created_at ?? "",
              byId[incomingKey]?.created_at ?? "",
            ) <= 0
          ) {
            nextOrder.push(heldKey);
            i += 1;
          } else {
            nextOrder.push(incomingKey);
            j += 1;
          }
        }
        while (i < remainingOrder.length) {
          nextOrder.push(remainingOrder[i]!);
          i += 1;
        }
        while (j < toInsert.length) {
          nextOrder.push(toInsert[j]!);
          j += 1;
        }
      }
    }
  }

  return {
    changed: true,
    byId,
    order: nextOrder,
    cache: { ...cache, byId, order: nextOrder },
  };
}

/**
 * The same carry for a thread parent's latest-reply preview (#4297): the
 * server withheld it because the viewer blocked its replier, and the parent's
 * echo now carries that replier's words raw (an edit, or the trigger's
 * rewrite). Kept while the same replier's reply is still the latest; a newer
 * reply from someone else is a new question for the client's own list.
 */
function carriesPreviewMask(
  overwritten: ChatMessage | undefined,
  incoming: ChatMessage,
): boolean {
  const before = overwritten?.thread?.last_reply;
  const after = incoming.thread?.last_reply;
  return (
    before?.sender_blocked === true &&
    !!after &&
    !after.sender_blocked &&
    !incoming._blockEvaluated &&
    after.sender_id === before.sender_id
  );
}

/**
 * The same carry for a forward's copy of its original (#4864): the server
 * withheld it because the viewer blocked the original's author, and the
 * row's echo (a pin, an edit of the comment) carries the copy raw. The copy
 * never changes but to be blanked, so the carry holds while it is still the
 * same original's. The body is the echo's; `hiddenForwardedText` reads the
 * verdict.
 */
function carriesForwardMask(
  overwritten: ChatMessage | undefined,
  incoming: ChatMessage,
): boolean {
  const before = overwritten?.forwarded_from;
  const after = incoming.forwarded_from;
  return (
    before?.sender_blocked === true &&
    !!after &&
    !after.sender_blocked &&
    !after.deleted &&
    !incoming._blockEvaluated &&
    after.message_id === before.message_id
  );
}

/**
 * `mergeServerRow`, but only for a row the cache already holds, under its
 * server id or, while its send is still settling, its `client_message_id`;
 * otherwise the cache is returned unchanged.
 *
 * For anything that updates an existing message: the answer to an edit or
 * delete (#2775), and a Realtime UPDATE echo (#2871). Merging a row the window
 * doesn't hold would splice it in at its `created_at`: an old message edited
 * after its channel reloaded with only the newest page would land below that
 * page, `oldestConfirmed` would become it, and the next older-page read
 * (`history.ts`) would skip every message in between for good. A row the
 * window doesn't hold has nothing on screen to update, and the next read of
 * its page brings the change with it.
 */
export function mergeHeldServerRow(
  cache: ChannelCache,
  row: RawChatMessage,
): ChannelCache {
  return holdsServerRow(cache, row) ? mergeServerRow(cache, row) : cache;
}

function hasRowKey(
  byId: Record<string, ChatMessage>,
  row: Pick<RawChatMessage, "id" | "client_message_id">,
): boolean {
  const held = (key: string | null | undefined) =>
    !!key && Object.prototype.hasOwnProperty.call(byId, key);
  return held(row.id) || held(row.client_message_id);
}

/**
 * Whether the cache holds this row, under its server id or, while its send is
 * still settling, its `client_message_id`. What `mergeHeldServerRow` checks.
 */
export function holdsServerRow(
  cache: ChannelCache | undefined,
  row: Pick<RawChatMessage, "id" | "client_message_id">,
): boolean {
  if (!cache) return false;
  return hasRowKey(cache.byId, row);
}

/**
 * Folds a fresh read of the newest page into the rows the cache already holds,
 * and only where the read is ahead of them: a row now deleted, or edited
 * since (#6862). It is what a client that wasn't live for an edit or a delete
 * reads to catch up on it, since a `since=` read brings only rows newer than
 * the cursor.
 *
 * A row the cache doesn't hold stays out, for the reason `mergeHeldServerRow`
 * gives, so this never widens the window. A row that is neither is left as the
 * cache has it: the read can come back behind a live echo that landed while
 * it was out, and merged anyway it would undo that echo's pin, reply count,
 * edit or delete. When the held copy came from an unevaluated echo and the
 * read is not behind it, only the server's block evaluation (`sender_blocked`,
 * `_blockEvaluated`, and the masked body when blocked) is folded onto it,
 * leaving every other field untouched (#2315). A row still settling under its
 * `client_message_id` has no server state to be behind, so it lands.
 */
export function mergeHeldPage(
  cache: ChannelCache,
  rows: readonly RawChatMessage[],
): ChannelCache {
  const result = mergeServerRowsBatch(cache, rows, (row, byId) => {
    const held = byId[row.id];
    if (held && !isAhead(row, held)) return false;
    return hasRowKey(byId, row);
  }).cache;

  let nextById: Record<string, ChatMessage> | null = null;
  for (const row of rows) {
    const currentById = nextById ?? result.byId;
    const held = currentById[row.id];
    if (
      !held ||
      held._blockEvaluated ||
      typeof row.sender_blocked !== "boolean" ||
      isBehind(row, held)
    ) {
      continue;
    }
    nextById ??= { ...result.byId };
    nextById[row.id] = {
      ...held,
      sender_blocked: row.sender_blocked,
      _blockEvaluated: true,
      ...(row.sender_blocked && typeof row.content === "string"
        ? { content: row.content }
        : {}),
    };
  }
  return nextById ? { ...result, byId: nextById } : result;
}

/**
 * Whether `row` carries a delete or an edit the held copy doesn't. Neither is
 * ever undone, so the copy with the delete, or the later edit, is the newer.
 */
function isAhead(row: RawChatMessage, held: ChatMessage): boolean {
  if (held.is_deleted) return false;
  if (row.is_deleted || row.deleted_at != null) return true;
  if (!row.edited_at) return false;
  return !held.edited_at || compareInstants(row.edited_at, held.edited_at) > 0;
}

/** The reverse: the held copy carries a delete or an edit `row` doesn't. */
function isBehind(row: RawChatMessage, held: ChatMessage): boolean {
  if (row.is_deleted || row.deleted_at != null) return false;
  if (held.is_deleted) return true;
  if (!held.edited_at) return false;
  return !row.edited_at || compareInstants(row.edited_at, held.edited_at) < 0;
}

/** Merges many rows (backfill / initial load). */
export function mergeServerRows(
  cache: ChannelCache,
  rows: readonly RawChatMessage[],
): ChannelCache {
  return mergeServerRowsBatch(cache, rows).cache;
}

/**
 * Apply a patch to one optimistic row, keyed by `client_message_id`.
 *
 * The single place row bookkeeping happens, so the status transitions below
 * cannot drift apart as that bookkeeping changes. Returns the cache untouched
 * when the row is gone — `mergeServerRow` deletes the client-keyed entry the
 * moment the server echo re-keys it under the server id, which is a race every
 * caller can lose.
 */
function patchRow(
  cache: ChannelCache,
  clientMessageId: string,
  patch: Partial<ChatMessage>,
): ChannelCache {
  const existing = cache.byId[clientMessageId];
  if (!existing) return cache;
  return {
    ...cache,
    byId: { ...cache.byId, [clientMessageId]: { ...existing, ...patch } },
  };
}

/**
 * Where a `client_message_id` currently lives in the cache.
 *
 * The three answers are genuinely different and a caller that collapses them
 * gets the wrong copy (#1733 review):
 *
 * - `"optimistic"` — still keyed by the client id, so it can be marked and
 *   retried from the timeline.
 * - `"confirmed"` — `mergeServerRow` re-keyed it under the server id, which
 *   only happens when the server's card actually arrived. That is *positive
 *   evidence the write committed and carded*, not an absence.
 * - `"absent"` — no trace, which proves nothing either way.
 */
export type RowPlacement = "optimistic" | "confirmed" | "absent";

export function locateRow(
  cache: ChannelCache | undefined,
  clientMessageId: string,
): RowPlacement {
  if (!cache) return "absent";
  if (cache.byId[clientMessageId] !== undefined) return "optimistic";
  // A server row keeps the `client_message_id` it was posted with, so a
  // re-keyed row is still findable by it — the evidence a key-only lookup
  // throws away.
  const merged = Object.values(cache.byId).some(
    (row) => row.client_message_id === clientMessageId,
  );
  return merged ? "confirmed" : "absent";
}

/**
 * Marks an optimistic message as failed (4xx) so the UI can offer retry, or,
 * with `final`, only Discard: the server refused it because its module is
 * off (#5448).
 */
export function markFailed(
  cache: ChannelCache,
  clientMessageId: string,
  error: string,
  options: { final?: boolean } = {},
): ChannelCache {
  return patchRow(cache, clientMessageId, {
    _status: "failed",
    _error: error,
    _final: options.final === true ? true : undefined,
  });
}

/**
 * Marks an optimistic message as **unconfirmed** — the request may or may not
 * have committed — and records what an explicit retry would replay (#1733).
 *
 * Distinct from {@link markFailed} on purpose. `failed` asserts nothing was
 * written, so its UI may offer discard; this one asserts nothing at all, and a
 * discard would throw away the only trace of a write that may have landed.
 * The row keeps its `client_message_id` as its cache key, so the replay carried
 * here reuses the original key rather than minting a fresh one — the whole
 * point of the exercise, since a fresh key misses the server's dedupe index and
 * double-grants.
 */
export function markUnconfirmed(
  cache: ChannelCache,
  clientMessageId: string,
  replay: ReplayRequest,
  note: string,
): ChannelCache {
  return patchRow(cache, clientMessageId, {
    _status: "unconfirmed",
    _error: note,
    _replay: replay,
  });
}

/**
 * Marks an optimistic placeholder as **recorded** — the side effect committed,
 * the chat card did not (#1789).
 *
 * Distinct from {@link markFailed} (that asserts nothing was written, so Retry
 * is safe) and from {@link markUnconfirmed} (that asserts nothing, so Retry
 * under the original key is the recovery). This one asserts the write landed.
 * Clearing `_replay` is load-bearing: the row keeps `kind: "loading"` like the
 * other terminal placeholders, and a leftover replay handle would draw a Retry
 * on a write that must not be sent again.
 */
export function markRecorded(
  cache: ChannelCache,
  clientMessageId: string,
  note: string,
): ChannelCache {
  return patchRow(cache, clientMessageId, {
    _status: "recorded",
    _error: note,
    _replay: undefined,
  });
}

/** Removes a message by cache key (server id or client_message_id). */
export function removeMessage(cache: ChannelCache, key: string): ChannelCache {
  if (!cache.byId[key]) return cache;
  const byId = { ...cache.byId };
  delete byId[key];
  return { ...cache, byId, order: cache.order.filter((k) => k !== key) };
}

/**
 * Apply a soft delete the client learned of **without the deleted row** — the
 * officer's report-scoped removal (#2311), whose response is the report and
 * never the message.
 *
 * The same tombstone the server writes (`ChatService` soft delete: the
 * placeholder body, `is_deleted`, `metadata` wiped — so no attachment count),
 * merged through {@link mergeServerRow} so reactions and action rows carry
 * over exactly as they do for a delete echo. A no-op when the message is not
 * cached or is already deleted.
 *
 * A patch rather than a refetch on purpose: the timeline's `queryFn` rebuilds
 * the cache from the server page alone, so refetching a channel drops this
 * member's unsent outbox rows from view until the next hydrate.
 */
export function markMessageDeleted(
  cache: ChannelCache,
  messageId: string,
): ChannelCache {
  const existing = cache.byId[messageId];
  if (!existing || existing.is_deleted) return cache;
  return mergeServerRow(cache, {
    ...toRawRow(existing),
    content: DELETED_MESSAGE_PLACEHOLDER,
    is_deleted: true,
    metadata: {},
  });
}

function dedupePush(list: string[] | undefined, userId: string): string[] {
  const base = list ?? [];
  return base.includes(userId) ? base : [...base, userId];
}

/** Optimistically toggles the viewer's reaction before the server confirms. */
export function toggleReactionLocal(
  cache: ChannelCache,
  messageId: string,
  actionType: string,
  userId: string,
  add: boolean,
): ChannelCache {
  const message = cache.byId[messageId];
  if (!message) return cache;
  const current = message.reactions[actionType] ?? [];
  let nextUsers: string[];
  if (add) {
    nextUsers = current.includes(userId) ? current : [...current, userId];
  } else {
    nextUsers = current.filter((id) => id !== userId);
  }
  const reactions = { ...message.reactions };
  if (nextUsers.length === 0) delete reactions[actionType];
  else reactions[actionType] = nextUsers;
  return {
    ...cache,
    byId: { ...cache.byId, [messageId]: { ...message, reactions } },
  };
}

/**
 * Folds a batch of inbound reaction/card actions into a batch-local cloned
 * `byId` map and returns the updated `actionIndex`. Clones `actionIndex` once
 * and each touched `ChatMessage`, `reactions` map, reaction user list, and
 * `actions` array at most once per batch without mutating input cache objects.
 */
function applyReactionInsertsToBatch(
  byId: Record<string, ChatMessage>,
  sourceActionIndex: ChannelCache["actionIndex"],
  actions: readonly RawChatMessageAction[],
  allowedMessageIds?: ReadonlySet<string>,
): ChannelCache["actionIndex"] {
  if (actions.length === 0) return sourceActionIndex;

  let actionIndex: ChannelCache["actionIndex"] | null = null;
  const clonedMessages = new Set<string>();
  const clonedReactionLists = new Map<string, Set<string>>();
  const messageActionIds = new Map<string, Set<string>>();

  for (const action of actions) {
    if (allowedMessageIds && !allowedMessageIds.has(action.message_id)) {
      continue;
    }
    const currentActionIndex = actionIndex ?? sourceActionIndex;
    if (currentActionIndex[action.id]) continue;

    let message = byId[action.message_id];
    if (!message) continue;

    if (actionIndex === null) {
      actionIndex = { ...sourceActionIndex };
    }

    if (!clonedMessages.has(action.message_id)) {
      message = {
        ...message,
        reactions: { ...message.reactions },
        actions: [...message.actions],
      };
      byId[action.message_id] = message;
      clonedMessages.add(action.message_id);
      messageActionIds.set(
        action.message_id,
        new Set(message.actions.map((a) => a.id)),
      );
    }

    let clonedTypes = clonedReactionLists.get(action.message_id);
    if (!clonedTypes?.has(action.action_type)) {
      const existing = message.reactions[action.action_type];
      if (!existing) {
        message.reactions[action.action_type] = [action.user_id];
        if (!clonedTypes) {
          clonedTypes = new Set();
          clonedReactionLists.set(action.message_id, clonedTypes);
        }
        clonedTypes.add(action.action_type);
      } else if (!existing.includes(action.user_id)) {
        message.reactions[action.action_type] = [...existing, action.user_id];
        if (!clonedTypes) {
          clonedTypes = new Set();
          clonedReactionLists.set(action.message_id, clonedTypes);
        }
        clonedTypes.add(action.action_type);
      }
    } else {
      const list = message.reactions[action.action_type]!;
      if (!list.includes(action.user_id)) {
        list.push(action.user_id);
      }
    }

    const seenIds = messageActionIds.get(action.message_id)!;
    if (seenIds.has(action.id)) {
      const idx = message.actions.findIndex((a) => a.id === action.id);
      if (idx !== -1) message.actions.splice(idx, 1);
    }
    seenIds.add(action.id);
    message.actions.push(action);

    actionIndex[action.id] = {
      messageKey: action.message_id,
      actionType: action.action_type,
      userId: action.user_id,
    };
  }

  return actionIndex ?? sourceActionIndex;
}

/** Folds an inbound reaction (INSERT) into its message, idempotent by action id. */
export function applyReactionInsert(
  cache: ChannelCache,
  action: RawChatMessageAction,
): ChannelCache {
  if (cache.actionIndex[action.id]) return cache;
  const message = cache.byId[action.message_id];
  if (!message) return cache; // message not loaded — recovered on backfill
  const reactions = {
    ...message.reactions,
    [action.action_type]: dedupePush(
      message.reactions[action.action_type],
      action.user_id,
    ),
  };
  // Append the raw row so renderers that need the per-row `payload` (poll
  // card option tallies) can read it. Filter out any prior row with the
  // same id (shouldn't happen — guard against duplicate broadcasts).
  const actions = [
    ...message.actions.filter((a) => a.id !== action.id),
    action,
  ];
  return {
    ...cache,
    byId: {
      ...cache.byId,
      [action.message_id]: { ...message, reactions, actions },
    },
    actionIndex: {
      ...cache.actionIndex,
      [action.id]: {
        messageKey: action.message_id,
        actionType: action.action_type,
        userId: action.user_id,
      },
    },
  };
}

/**
 * Applies a vote-change UPSERT (ADR-07). The unique index on
 * `(message_id, user_id, action_type)` collapses any prior row for the
 * same (user, action_type) so the response carries `updated:true` and a
 * fresh payload. The cache replaces that row in place.
 */
export function applyActionUpdate(
  cache: ChannelCache,
  action: RawChatMessageAction,
): ChannelCache {
  const message = cache.byId[action.message_id];
  if (!message) return cache;
  const actions = message.actions.map((a) =>
    a.user_id === action.user_id && a.action_type === action.action_type
      ? action
      : a,
  );
  // Reactions map is keyed by action_type → user ids. Vote-change keeps the
  // same key + same user id, so the user-id list is unchanged; only the
  // per-row payload moves. No `reactions` mutation needed.
  return {
    ...cache,
    byId: {
      ...cache.byId,
      [action.message_id]: { ...message, actions },
    },
    actionIndex: {
      ...cache.actionIndex,
      [action.id]: {
        messageKey: action.message_id,
        actionType: action.action_type,
        userId: action.user_id,
      },
    },
  };
}

/**
 * Removes a reaction (DELETE) using the action-id index, since a Postgres
 * delete event only carries the row id under the default replica identity.
 */
export function applyReactionDelete(
  cache: ChannelCache,
  actionId: string,
): ChannelCache {
  const entry = cache.actionIndex[actionId];
  if (!entry) return cache;
  const actionIndex = { ...cache.actionIndex };
  delete actionIndex[actionId];

  const message = cache.byId[entry.messageKey];
  if (!message) return { ...cache, actionIndex };
  const current = message.reactions[entry.actionType] ?? [];
  const nextUsers = current.filter((id) => id !== entry.userId);
  const reactions = { ...message.reactions };
  if (nextUsers.length === 0) delete reactions[entry.actionType];
  else reactions[entry.actionType] = nextUsers;
  const actions = message.actions.filter((a) => a.id !== actionId);
  return {
    ...cache,
    byId: {
      ...cache.byId,
      [entry.messageKey]: { ...message, reactions, actions },
    },
    actionIndex,
  };
}

/**
 * Told when `selectMessages` found a cache out of order and sorted it (#7581):
 * the channel's id, and how many rows sat before an earlier one. Ids and
 * counts only, never a message's content. The apps point it at Sentry, so the
 * next writer that breaks the order names itself.
 */
export type CacheOrderReporter = (report: {
  channelId: string;
  misplaced: number;
}) => void;

let orderReporter: CacheOrderReporter | null = null;
const reportedChannels = new Set<string>();

/** The two calls of a Sentry SDK (web or React Native) the reporter makes. */
export interface OrderReportSink {
  addBreadcrumb(breadcrumb: {
    category: string;
    level: "warning";
    message: string;
    data: Record<string, unknown>;
  }): void;
  captureMessage(
    message: string,
    context: {
      level: "warning";
      fingerprint: string[];
      tags: Record<string, string>;
      extra: Record<string, unknown>;
    },
  ): unknown;
}

/**
 * The reporter both apps install beside `Sentry.init`: a breadcrumb and one
 * warning, grouped as one issue however many channels hit it.
 */
export function sentryCacheOrderReporter(
  sentry: OrderReportSink,
): CacheOrderReporter {
  return ({ channelId, misplaced }) => {
    const data = { channel_id: channelId, misplaced };
    sentry.addBreadcrumb({
      category: "chat.cache",
      level: "warning",
      message: "Message cache out of order; drawn sorted",
      data,
    });
    sentry.captureMessage("Chat: message cache out of order", {
      level: "warning",
      fingerprint: ["chat-cache-order"],
      tags: { area: "chat" },
      extra: data,
    });
  };
}

/** Sets (or, with `null`, clears) where an out-of-order cache is reported. */
export function setCacheOrderReporter(reporter: CacheOrderReporter | null) {
  orderReporter = reporter;
  reportedChannels.clear();
}

/**
 * Materializes the cache into a created_at-ascending message array for
 * rendering. Every list (web and phone, channels and thread panels) draws
 * this as it comes, so this is
 * where the order is made sure of: one pass checks it, and a cache some
 * writer left out of order is drawn sorted (stably, by instant) and reported
 * once per channel per session (#7581).
 */
export function selectMessages(cache: ChannelCache | undefined): ChatMessage[] {
  if (!cache) return [];
  const messages = cache.order
    .map((key) => cache.byId[key])
    .filter((m): m is ChatMessage => m != null);
  let misplaced = 0;
  for (let i = 1; i < messages.length; i += 1) {
    if (
      compareInstants(messages[i - 1]!.created_at, messages[i]!.created_at) > 0
    ) {
      misplaced += 1;
    }
  }
  if (misplaced === 0) return messages;
  const channelId = messages[0]!.channel_id;
  if (orderReporter && !reportedChannels.has(channelId)) {
    reportedChannels.add(channelId);
    try {
      orderReporter({ channelId, misplaced });
    } catch {
      // A reporter that throws must never cost the member their list.
    }
  }
  return messages
    .map((message, index) => ({ message, index }))
    .sort(
      (a, b) =>
        compareInstants(a.message.created_at, b.message.created_at) ||
        a.index - b.index,
    )
    .map(({ message }) => message);
}

/** Epoch ms of a row's `created_at`; comparing strings breaks on mixed offsets. */
function timeOf(message: ChatMessage): number {
  return Date.parse(normalizeInstant(message.created_at));
}

/** The newest row the server has confirmed, or `null` when there is none. */
export function newestConfirmed(
  cache: ChannelCache | undefined,
): ChatMessage | null {
  if (!cache) return null;
  for (let i = cache.order.length - 1; i >= 0; i -= 1) {
    const message = cache.byId[cache.order[i]!];
    if (message?._status === "confirmed") return message;
  }
  return null;
}

/**
 * The oldest row the server has confirmed, or `null` when there is none.
 *
 * The cursor for loading older history (#1571). Only a confirmed row has a
 * server `created_at`; an optimistic row's is the device clock at send time.
 */
export function oldestConfirmed(
  cache: ChannelCache | undefined,
): ChatMessage | null {
  if (!cache) return null;
  for (const key of cache.order) {
    const message = cache.byId[key];
    if (message?._status === "confirmed") return message;
  }
  return null;
}

/**
 * A page of history built into a cache from nothing: its rows, then its
 * reactions and card actions through the canonical merge. The one place a
 * fetched page becomes a cache, so every reader of a page builds it alike: a
 * local variant that skipped the action merge once left reloaded polls at
 * zero votes until a live echo happened to re-deliver them.
 */
export function cacheFromPage(
  rows: RawChatMessage[],
  actions: readonly RawChatMessageAction[],
): ChannelCache {
  const base = emptyCache();
  const batch = mergeServerRowsBatch(base, rows);
  if (!batch.changed) return base;
  const actionIndex = applyReactionInsertsToBatch(
    batch.byId,
    base.actionIndex,
    actions,
  );
  return { byId: batch.byId, order: batch.order, actionIndex };
}

/**
 * Lays a kept tail (`first-chunk.ts`) onto what the cache already holds, which
 * is only the outbox's rows. `actions` is absent from a tail an older build
 * wrote.
 */
export function mergeKeptTail(
  cache: ChannelCache,
  tail: {
    rows: readonly RawChatMessage[];
    actions?: readonly RawChatMessageAction[];
  },
): ChannelCache {
  return mergeUnheldRows(cache, tail.rows, tail.actions ?? []).cache;
}

/**
 * Folds a freshly fetched newest page into the cache as it stands when the
 * fetch lands, instead of replacing it (#2486, #1571).
 *
 * The server is authoritative over the page, and anything cached older than
 * it goes: a refetch is how a thread gets back to server truth after
 * something it missed (an outage, a removal whose response was lost, a
 * week-old disk tail), and an older row it did not re-read is not known to be
 * current. Older history the member had scrolled through loads again, fresh,
 * when they scroll back to it. A plain replace, which is what the channel
 * query used to return, also dropped two things the page cannot know about,
 * and they are kept:
 *
 * - **Optimistic rows** — queued, failed and unconfirmed sends. The outbox
 *   hydrate and the first-chunk seed both write them before a fetch lands, and
 *   the replace hid them until the next channel switch (#2486): a queued
 *   message that vanished, or a failed one whose Retry went with it. They are
 *   kept unless the page carries the server row that confirms them.
 * - **Rows newer than the page** — Realtime arrivals that landed while the
 *   request was in flight. A row in the same millisecond as the page's newest
 *   is kept too: `created_at` carries microseconds the comparison cannot see,
 *   and dropping a real message is worse than keeping one the server deleted
 *   in that millisecond.
 */
export function reconcileNewestPage(
  current: ChannelCache | undefined,
  fresh: ChannelCache,
): ChannelCache {
  if (!current || current.order.length === 0) return fresh;
  // The page's newest readable time. An unreadable one sorts last but dates
  // nothing, so it can't stand as the page's edge. An empty page (or one with
  // no readable time) says no cached row is newer.
  let newestTime = Number.NEGATIVE_INFINITY;
  for (const key of fresh.order) {
    const time = timeOf(fresh.byId[key]!);
    if (time > newestTime) newestTime = time;
  }
  if (newestTime === Number.NEGATIVE_INFINITY) {
    newestTime = Number.POSITIVE_INFINITY;
  }

  const byId = { ...fresh.byId };
  const newer: string[] = [];
  const optimistic: string[] = [];
  for (const key of current.order) {
    const message = current.byId[key];
    if (!message || byId[key]) continue;
    if (message._status !== "confirmed") {
      if (locateRow(fresh, message.client_message_id) === "confirmed") continue;
      optimistic.push(key);
    } else if (timeOf(message) >= newestTime) {
      newer.push(key);
    } else {
      continue;
    }
    byId[key] = message;
  }

  const kept = new Set([...newer, ...optimistic]);
  if (kept.size === 0) return fresh;
  const actionIndex = { ...fresh.actionIndex };
  for (const [actionId, entry] of Object.entries(current.actionIndex)) {
    if (kept.has(entry.messageKey) && !actionIndex[actionId]) {
      actionIndex[actionId] = entry;
    }
  }
  // Every kept row goes into its sorted place: appending the newer ones
  // assumed they were already in order, and one that wasn't stayed under the
  // page for good (#7581).
  let next: ChannelCache = { byId, order: fresh.order, actionIndex };
  for (const key of [...newer, ...optimistic]) {
    next = { ...next, order: withOrderedKey(next, key) };
  }
  return next;
}

/**
 * Drops every confirmed row strictly older than `time` (epoch ms), with its
 * reactions. For a caller that re-read a thread only so far back and must not
 * leave rows it could not vouch for beyond that point: they read again, fresh,
 * when the member next scrolls to them.
 */
export function trimOlderThan(cache: ChannelCache, time: number): ChannelCache {
  return dropConfirmed(cache, (message) => timeOf(message) < time);
}

/**
 * Drops the confirmed rows a newest-page read proves gone (#2807): those at or
 * before `through` (epoch ms) that `rows` doesn't carry. For a read the server
 * answered as the channel's newest page, which holds every row it has up to
 * its newest one, or up to `through` when the caller knows a later instant it
 * has none before (a purged cursor's). Rows in the page keep their reactions,
 * and optimistic rows stay.
 */
export function dropUnreadThrough(
  cache: ChannelCache,
  rows: readonly RawChatMessage[],
  through: number,
): ChannelCache {
  const read = new Set(rows.map((row) => row.id));
  return dropConfirmed(
    cache,
    (message) => !read.has(message.id) && timeOf(message) <= through,
  );
}

/** Drops the confirmed rows `matches` picks, with their reactions. */
function dropConfirmed(
  cache: ChannelCache,
  matches: (message: ChatMessage) => boolean,
): ChannelCache {
  const drop = new Set(
    cache.order.filter((key) => {
      const message = cache.byId[key];
      return message?._status === "confirmed" && matches(message);
    }),
  );
  if (drop.size === 0) return cache;
  const byId = { ...cache.byId };
  for (const key of drop) delete byId[key];
  const actionIndex = Object.fromEntries(
    Object.entries(cache.actionIndex).filter(
      ([, entry]) => !drop.has(entry.messageKey),
    ),
  );
  return {
    byId,
    order: cache.order.filter((key) => !drop.has(key)),
    actionIndex,
  };
}

/**
 * Merges what a `since=` read returned: the newest `limit` rows created after
 * a cursor, which is how the reconnect and poll backfill reads what it missed
 * (`realtime-manager.ts`, #2807).
 *
 * A page shorter than `limit` holds every row after the cursor, so it merges
 * as it is. A full page may not reach back that far: rows between the cursor
 * and the page's oldest row can be missing, and merged as is the thread would
 * draw that hole as silence. So the confirmed rows older than the page go,
 * as a rebuild from the newest page drops them (`reconcileNewestPage`), and
 * reading back from the page's oldest row (`history.ts`) runs through the hole.
 * Optimistic rows stay, and so does a row in the page's oldest millisecond,
 * for the reasons `reconcileNewestPage` keeps them.
 *
 * Rows merge through `mergeServerRow`, so a row the cache holds keeps its
 * reactions: a `since=` page carries none. A row the cache holds deleted, or
 * with a later edit, is kept as it is.
 */
export function mergeSincePage(
  cache: ChannelCache,
  rows: readonly RawChatMessage[],
  limit: number,
): ChannelCache {
  // A read can come back behind a live echo that landed while it was out;
  // the row it holds deleted, or edited later, is the newer one (#6862).
  const merged = mergeServerRowsBatch(cache, rows, (row, byId) => {
    const held = byId[row.id];
    return !(held && isBehind(row, held));
  }).cache;
  if (rows.length < limit) return merged;
  const oldest = Math.min(
    ...rows.map((row) => Date.parse(normalizeInstant(row.created_at))),
  );
  return Number.isNaN(oldest) ? merged : trimOlderThan(merged, oldest);
}

/**
 * Merges a page of history into the cache, older (#1571) or newer, skipping
 * rows it already holds so a boundary overlap cannot re-merge a row over the
 * reactions it has accumulated since. Returns how many rows were new, which
 * is how the caller tells a page that moved the cursor from one that did not.
 */
export function mergeUnheldRows(
  cache: ChannelCache,
  rows: readonly RawChatMessage[],
  actions: readonly RawChatMessageAction[],
): { cache: ChannelCache; added: number } {
  const incoming = rows.filter((row) => !cache.byId[row.id]);
  if (incoming.length === 0) return { cache, added: 0 };
  const batch = mergeServerRowsBatch(cache, incoming);
  if (!batch.changed) return { cache, added: 0 };
  const incomingIds = new Set(incoming.map((row) => row.id));
  const actionIndex = applyReactionInsertsToBatch(
    batch.byId,
    cache.actionIndex,
    actions,
    incomingIds,
  );
  return {
    cache: { byId: batch.byId, order: batch.order, actionIndex },
    added: incoming.length,
  };
}

/**
 * Patch a channel's timeline cache only when it exists; never create one.
 *
 * For a write that only changes rows a cache already holds (a reaction or
 * vote frame, a delete, a card acted on from outside the channel). Creating
 * the cache instead leaves one holding nothing, which is wrong twice over:
 * for a channel the member hasn't opened it is a cache with no rows, and for
 * a channel whose first read is in flight it ends the query's pending state,
 * so the timeline draws the channel's start ("Welcome to #channel") over a
 * channel with history until the page lands (#6019).
 */
export function patchLoadedCache(
  qc: QueryClient,
  channelId: string,
  updater: (cache: ChannelCache) => ChannelCache,
): void {
  qc.setQueryData<ChannelCache>(chatMessagesKey(channelId), (prev) =>
    prev ? updater(prev) : prev,
  );
}

/**
 * Writes rows into a conversation's cache (a channel's timeline, or a
 * thread's replies), making the cache when it isn't there yet. A made cache
 * holds only what this write brought, so it is marked stale at once: the
 * query reads its newest page as soon as something shows it, and that read
 * folds this write's rows in rather than losing them (`reconcileNewestPage`).
 *
 * Without the mark, a cache made here stood as the whole conversation for
 * good: its query is `staleTime: Infinity`, so the one live message that made
 * it was all the conversation ever drew, and paging back never ran because
 * one message never fills the screen enough to scroll (#7421). The cache
 * goes missing under a mounted conversation more often than it sounds: a
 * chapter or account change clears every query while the page stays up, and
 * a live message arriving before the next render makes the new cache. A
 * first read that failed leaves none either.
 *
 * `cancelRefetch: false`, as `seedQuery` passes, so a first read already in
 * flight is kept rather than started again: it reads the cache when it lands
 * and keeps this write's rows. Only queries something is showing refetch;
 * any other is read when it is next shown.
 */
export function writeConversationCache(
  qc: QueryClient,
  key: QueryKey,
  updater: (cache: ChannelCache) => ChannelCache,
): void {
  let made = false;
  qc.setQueryData<ChannelCache>(key, (prev) => {
    if (prev) return updater(prev);
    made = true;
    return updater(emptyCache());
  });
  if (made) readOverMadeCache(qc, key);
}

/**
 * Marks a conversation cache a write just made as stale, so its newest page
 * is read over it (`writeConversationCache` says why). For a writer that
 * makes the cache itself, as the outbox's does when it may make none.
 */
export function readOverMadeCache(qc: QueryClient, key: QueryKey): void {
  void qc.invalidateQueries(
    { queryKey: key, exact: true },
    { cancelRefetch: false },
  );
}
