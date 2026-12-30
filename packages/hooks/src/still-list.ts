"use client";

import { useMemo } from "react";
import { isSettledRefusal, type HeldRowFailure } from "./held-row";
import { useGateOpen } from "./kept-gate";
import { stillAlbums, type StillAlbum } from "./kept-lists";
import { useKeptShell } from "./kept-shell";

/**
 * A page's kept list while its read is out. A read that fails leaves the list
 * up, and `unread` says so, as a page opened from a row does (`held-row.ts`).
 * A refusal takes it down. Until the access check passes a failure is the
 * gate's to say.
 */
export function useStillList<T>(
  read: {
    data: unknown;
    error: unknown;
    isError: boolean;
    isFetching: boolean;
    refetch: () => unknown;
  },
  kept: T | null | undefined,
): { still: T | null; unread: HeldRowFailure | null } {
  const gateOpen = useGateOpen();
  const failed = read.isError && gateOpen;
  if (
    read.data !== undefined ||
    kept == null ||
    (failed && isSettledRefusal(read.error))
  )
    return { still: null, unread: null };
  return {
    still: kept,
    unread: failed
      ? {
          error: read.error,
          retrying: read.isFetching,
          retry: () => void read.refetch(),
        }
      : null,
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
