import { useEffect, useRef, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

/**
 * Whether a read is out for the first time, so what waits for it won't wait
 * long. False once it answered or failed once, and while it isn't being read
 * (offline, or not for this member). A read that failed stays so while it is
 * tried again: `failureCount` starts over with each new try, `errorUpdateCount`
 * doesn't.
 *
 * Parts of one list land together by waiting on this (#7607's plan, step 3):
 * a slow or failing part never holds the parts that came.
 */
export function onFirstTry(
  read: Pick<
    UseQueryResult,
    "data" | "errorUpdateCount" | "failureCount" | "fetchStatus"
  >,
): boolean {
  return (
    read.data === undefined &&
    read.failureCount === 0 &&
    !read.errorUpdateCount &&
    read.fetchStatus === "fetching"
  );
}

/**
 * Why a read has nothing to show, and the way to ask again. `null` while it has
 * something, or hasn't failed. A read with nothing to show forgets its failure
 * as it is tried again, which would take the card, and its Try again, from under
 * the press, so this keeps it until the read answers. One opened while a read
 * that failed elsewhere is tried again has no card to keep: `null` until that
 * try answers.
 */
export function useFailedRead(
  read: Pick<
    UseQueryResult,
    "data" | "error" | "errorUpdateCount" | "isFetching" | "refetch"
  >,
): { error: unknown; retry: () => void; retrying: boolean } | null {
  const [said, setSaid] = useState<unknown>(null);
  if (read.error && read.error !== said) setSaid(read.error);
  const error = read.error ?? said;
  if (read.data !== undefined || !read.errorUpdateCount || !error) return null;
  return {
    error,
    retry: () => void read.refetch(),
    retrying: read.isFetching,
  };
}

/** Where a read stands, for what draws nothing until it answers. */
export type ReadStatus = "ready" | "loading" | "offline" | "error";

/**
 * Where a read stands. `offline` is one that waits for the connection, or
 * failed while there was none: trying again can't help, so it has no card.
 */
export function readStatusOf(
  read: { known: boolean; failed: boolean } & Pick<
    UseQueryResult,
    "fetchStatus"
  >,
  isOffline: boolean,
): ReadStatus {
  if (read.known) return "ready";
  if (read.fetchStatus === "paused" || (read.failed && isOffline))
    return "offline";
  return read.failed ? "error" : "loading";
}

/**
 * Back from an outage with nothing read: reads it again. The query's own
 * refetch on reconnect misses one where only the API was unreachable (#2267).
 */
export function useReadAgainOnceBack(
  {
    data,
    isError,
    refetch,
  }: { data: unknown; isError: boolean; refetch: () => unknown },
  isOffline: boolean,
): void {
  const wasOffline = useRef(isOffline);
  const failed = data === undefined && isError;
  useEffect(() => {
    const cameBack = wasOffline.current && !isOffline;
    wasOffline.current = isOffline;
    if (cameBack && failed) void refetch();
  }, [isOffline, failed, refetch]);
}

/**
 * Where a page's one read stands (`readStatusOf`), read again once the
 * connection is back. `failed` is the error card's, and stays while the read is
 * tried again (`useFailedRead`).
 */
export function useReadStatus(
  read: Parameters<typeof useFailedRead>[0] &
    Pick<UseQueryResult, "fetchStatus" | "isError">,
  isOffline: boolean,
): { status: ReadStatus; failed: ReturnType<typeof useFailedRead> } {
  const failed = useFailedRead(read);
  useReadAgainOnceBack(read, isOffline);
  const status = readStatusOf(
    {
      known: read.data !== undefined,
      // One that failed before this page opened has no card, but offline its
      // next try can't answer either.
      failed: failed !== null || (isOffline && read.errorUpdateCount > 0),
      fetchStatus: read.fetchStatus,
    },
    isOffline,
  );
  return { status, failed: status === "error" ? failed : null };
}

/**
 * What a screen of one read draws. `shows` is what was read (`"read"`), its
 * shape while it is on its way (`"loading"`), or nothing (`null`): it failed,
 * or it isn't this member's to read. `failed` is the error card, which stands
 * alone, or over what was read before. It keeps its place, its Try again
 * busy, until the read answers (`useFailedRead`).
 */
export function useScreenRead(
  read: Pick<
    UseQueryResult,
    | "data"
    | "error"
    | "errorUpdateCount"
    | "fetchStatus"
    | "isEnabled"
    | "isFetching"
    | "refetch"
  >,
  /** What the card says: nothing came, or what is under it may be old. */
  words: { loadFailed: string; refreshFailed: string },
): {
  shows: "read" | "loading" | null;
  failed: {
    title: string;
    error: unknown;
    onRetry: () => void;
    retrying: boolean;
  } | null;
} {
  const lost = useFailedRead(read);
  // Read before the role that let this member read it was taken away.
  if (!read.isEnabled) return { shows: null, failed: null };
  const error = lost ? lost.error : read.error;
  const came = read.data !== undefined;
  const shows = came
    ? "read"
    : error || read.fetchStatus === "idle"
      ? null
      : "loading";
  return {
    shows,
    failed: error
      ? {
          title: came ? words.refreshFailed : words.loadFailed,
          error,
          onRetry: () => void read.refetch(),
          retrying: read.isFetching,
        }
      : null,
  };
}

/**
 * Where a part of a screen stands with the reads it draws from: `coming`
 * while one is out for the first time, `in` once every one answered, and
 * `missing` when one failed or isn't being read (offline).
 */
export type ReadsState = "coming" | "in" | "missing";

export function readsState(
  reads: readonly Parameters<typeof onFirstTry>[0][],
): ReadsState {
  if (reads.some(onFirstTry)) return "coming";
  return reads.every((read) => read.data !== undefined) ? "in" : "missing";
}

/**
 * Whether to hold a screen's first drawing. Once it has drawn, a read that
 * starts over (an answer resets the officers), or starts late, never blanks it
 * again. `of` is whose screen it is, where one stays up as that changes.
 */
export function useFirstHold(coming: boolean, of = ""): boolean {
  const [drawn, setDrawn] = useState<string | null>(null);
  if (!coming && drawn !== of) setDrawn(of);
  return coming && drawn !== of;
}
