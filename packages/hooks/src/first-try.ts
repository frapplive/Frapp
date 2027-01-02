import { useState } from "react";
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
 * the press, so this keeps it until the read answers.
 */
export function useFailedRead(
  read: Pick<
    UseQueryResult,
    "data" | "error" | "errorUpdateCount" | "isFetching" | "refetch"
  >,
): { error: unknown; retry: () => void; retrying: boolean } | null {
  const [said, setSaid] = useState<unknown>(null);
  if (read.error && read.error !== said) setSaid(read.error);
  if (read.data !== undefined || !read.errorUpdateCount) return null;
  return {
    error: read.error ?? said,
    retry: () => void read.refetch(),
    retrying: read.isFetching,
  };
}

/** Where a page's one read stands (`useReadStatus`). */
export type ReadStatus = "ready" | "loading" | "offline" | "error";

/**
 * Where a page that draws nothing until its one read answers stands. `offline`
 * is a read that waits for the connection, or failed while there was none:
 * trying again can't help, so it has no card. `failed` is the card's, and stays
 * while it is tried again (`useFailedRead`).
 */
export function useReadStatus(
  read: Parameters<typeof useFailedRead>[0] &
    Pick<UseQueryResult, "fetchStatus">,
  isOffline: boolean,
): { status: ReadStatus; failed: ReturnType<typeof useFailedRead> } {
  const failed = useFailedRead(read);
  const status: ReadStatus =
    read.data !== undefined
      ? "ready"
      : read.fetchStatus === "paused" || (failed && isOffline)
        ? "offline"
        : failed
          ? "error"
          : "loading";
  return { status, failed: status === "error" ? failed : null };
}

/**
 * What a screen of one read draws. `shows` is what was read (`"read"`), its
 * shape while it is on its way (`"loading"`), or nothing (`null`): it failed,
 * or it isn't this member's to read. `failed` is the error card, which stands
 * alone, or over what was read before. It keeps its place, its Try again
 * busy, until the read answers. A screen opened while a read that failed
 * elsewhere is tried again has no card to keep, so it draws the shape.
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
