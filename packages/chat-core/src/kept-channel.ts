import type { QueryClient } from "@tanstack/react-query";
import { chatMessagesKey } from "./types";

/**
 * How long a kept channel may go unwatched before its next open reads it
 * again. Nothing keeps a channel current while no thread shows it, and the
 * realtime join's backfill adds new rows, edits and deletes but not the votes,
 * reactions, reply counts and pins changed on rows already kept.
 */
const REREAD_AFTER_MS = 10 * 60_000;

/**
 * `unwatchedSince`: when a kept copy last stopped being known to be current,
 * or `null` while a thread shows a copy read from the server. Timed from the
 * reads and never from `dataUpdatedAt`, which every write moves: the backfill
 * on each open would keep saying the copy is new (#7607).
 *
 * `read`: whether the server has answered for the channel since the app
 * started. A copy the device kept has none.
 */
type Watch = { shown: number; unwatchedSince: number | null; read: boolean };

const watches = new WeakMap<QueryClient, Map<string, Watch>>();

function watchesOf(queryClient: QueryClient): Map<string, Watch> {
  let known = watches.get(queryClient);
  if (!known) {
    known = new Map();
    watches.set(queryClient, known);
  }
  return known;
}

function unwatchedSince(
  queryClient: QueryClient,
  channelId: string,
): number | null {
  const watch = watchesOf(queryClient).get(channelId);
  if (watch) return watch.unwatchedSince;
  // Kept, and not read here yet: a copy the device held since it was saved.
  return (
    queryClient.getQueryState(chatMessagesKey(channelId))?.dataUpdatedAt ?? null
  );
}

/** A thread shows the channel from now until the returned function is called. */
export function watchChannel(
  queryClient: QueryClient,
  channelId: string,
): () => void {
  const known = watchesOf(queryClient);
  const watch = known.get(channelId) ?? {
    shown: 0,
    unwatchedSince: unwatchedSince(queryClient, channelId),
    read: false,
  };
  known.set(channelId, watch);
  watch.shown += 1;
  return () => {
    watch.shown -= 1;
    if (watch.shown === 0) watch.unwatchedSince ??= Date.now();
  };
}

/** The channel's newest page was just read from the server. */
export function noteNewestRead(
  queryClient: QueryClient,
  channelId: string,
): void {
  const known = watchesOf(queryClient);
  const watch = known.get(channelId) ?? {
    shown: 0,
    unwatchedSince: null,
    read: true,
  };
  watch.unwatchedSince = watch.shown > 0 ? null : Date.now();
  watch.read = true;
  known.set(channelId, watch);
}

/** Whether the server has answered for the channel since the app started. */
export function hasReadNewest(
  queryClient: QueryClient,
  channelId: string,
): boolean {
  return watchesOf(queryClient).get(channelId)?.read ?? false;
}

/** Whether the channel's kept copy is due to be read again as it opens. */
export function isKeptChannelDue(
  queryClient: QueryClient,
  channelId: string,
): boolean {
  if (!queryClient.getQueryData(chatMessagesKey(channelId))) return false;
  const since = unwatchedSince(queryClient, channelId);
  return since !== null && Date.now() - since > REREAD_AFTER_MS;
}
