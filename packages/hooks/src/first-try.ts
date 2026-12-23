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
