"use client";

import { useEffect, useMemo } from "react";
import { isSettledRefusal, type HeldRowFailure } from "./held-row";
import { useGateOpen } from "./kept-gate";
import { stillAlbums, type StillAlbum } from "./kept-lists";
import { useKeptShell } from "./kept-shell";

/**
 * The kept lists the server has refused since the app opened. Asking again
 * clears a query's error, and what was refused stays down through that.
 */
const refused = new WeakSet<object>();

/**
 * A page's kept list while its read is out. A read that fails leaves the list
 * up, and `unread` says so, as a page opened from a row does (`held-row.ts`).
 * A refusal takes it down. Until the access check passes a failure is the
 * gate's to say. `stuck` is a read that failed or waits for a connection:
 * the list may be all there is for a while.
 */
export function useStillList<T extends object>(
  read: {
    data: unknown;
    error: unknown;
    isError: boolean;
    isFetching: boolean;
    fetchStatus?: string;
    refetch: () => unknown;
  },
  kept: T | null | undefined,
): { still: T | null; unread: HeldRowFailure | null; stuck: boolean } {
  const gateOpen = useGateOpen();
  const failed = read.isError && gateOpen;
  const refusal = failed && isSettledRefusal(read.error);
  useEffect(() => {
    if (refusal && kept) refused.add(kept);
  }, [refusal, kept]);
  if (read.data !== undefined || kept == null || refusal || refused.has(kept))
    return { still: null, unread: null, stuck: false };
  return {
    still: kept,
    unread: failed
      ? {
          error: read.error,
          retrying: read.isFetching,
          retry: () => void read.refetch(),
        }
      : null,
    stuck: read.isError || read.fetchStatus === "paused",
  };
}

/** The kept albums while theirs is out. An empty list waits for the read. */
export function useStillAlbums(read: Parameters<typeof useStillList>[0]): {
  still: StillAlbum[] | null;
  unread: HeldRowFailure | null;
} {
  const kept = useKeptShell()?.albums;
  const { still, unread } = useStillList(read, kept?.length ? kept : null);
  return {
    still: useMemo(() => still && stillAlbums(still), [still]),
    unread,
  };
}
