import { useEffect, useRef } from "react";
import {
  focusManager,
  onlineManager,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { isRetryableFailure } from "@repo/api-sdk";
import { usePageReads, type PageWithReads } from "./place-reads";
import { deviceConnection, mayWarm, type WarmRead } from "./warm-reads";

/**
 * Loading every page's list before anyone presses it (Paul, 2026-12-30, the
 * whole app data plan). Asked for only at the press, a page's first visit
 * waited 0.6 to 1.1 seconds on a local copy; with its list already in, it
 * draws in 0.15 or less.
 *
 * The reads go one at a time, only while nothing else is loading, because the
 * API runs on one processor and what the member asked for comes first. A list
 * read in the last half hour is left alone: the page reads it again itself
 * when it opens.
 */

/** A list read longer ago than this is read again ahead of a visit. */
export const AHEAD_OLD_MS = 30 * 60_000;

/** The app has settled once nothing has been loading for this long. */
export const AHEAD_QUIET_MS = 500;

/** The pages' lists in the order they are read: the ones opened most first. */
const AHEAD_PAGES: readonly PageWithReads[] = [
  "calendar",
  "resources",
  "directory",
  "photos",
  "recruitment",
  "profile",
  "councilCalendar",
  "councilChapters",
  "suggestions",
];

/** Whether a list is worth reading: never read, changed since, or old. */
function isDue(queryClient: QueryClient, { queryKey }: WarmRead): boolean {
  const state = queryClient.getQueryState(queryKey);
  if (!state) return true;
  if (state.fetchStatus !== "idle") return false;
  if (state.status === "error" && !isRetryableFailure(state.error)) {
    // Refused: the answer would be the same.
    return Date.now() - state.errorUpdatedAt > AHEAD_OLD_MS;
  }
  return (
    state.data === undefined ||
    state.isInvalidated ||
    Date.now() - state.dataUpdatedAt > AHEAD_OLD_MS
  );
}

/** Resolves once nothing has been loading for `AHEAD_QUIET_MS`. */
function whenQuiet(
  queryClient: QueryClient,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      if (queryClient.isFetching() > 0) {
        clearTimeout(timer);
        timer = undefined;
      } else timer ??= setTimeout(done, AHEAD_QUIET_MS);
    };
    const stop = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated") settle();
    });
    function done() {
      clearTimeout(timer);
      stop();
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done);
    settle();
  });
}

/**
 * Reads the lists that are due, one at a time, giving way to anything the
 * member asks for in between. Stops where the app is hidden or offline, or at
 * a failure that may pass, for the next time to carry on from.
 */
export async function readAhead(
  queryClient: QueryClient,
  reads: readonly WarmRead[],
  signal: AbortSignal,
): Promise<void> {
  if (!reads.some((read) => isDue(queryClient, read))) return;
  await whenQuiet(queryClient, signal);
  for (const read of reads) {
    if (queryClient.isFetching() > 0) await whenQuiet(queryClient, signal);
    if (signal.aborted) return;
    if (!focusManager.isFocused() || !onlineManager.isOnline()) return;
    if (!isDue(queryClient, read)) continue;
    await read.start(queryClient);
    const after = queryClient.getQueryState(read.queryKey);
    if (after?.status === "error" && isRetryableFailure(after.error)) return;
  }
}

/**
 * Keeps every page's list in and no more than about half an hour old while
 * the app is in use: read once the first screen has settled, then looked over
 * each time the member moves (`at`) or comes back to the app.
 */
export function useReadPagesAhead(at: string | null): void {
  const queryClient = useQueryClient();
  const readsOf = usePageReads();
  const running = useRef<AbortController | null>(null);
  const look = useRef<() => void>(() => {});

  useEffect(() => {
    look.current = () => {
      if (running.current || !mayWarm(deviceConnection())) return;
      const reads = AHEAD_PAGES.flatMap((page) => readsOf(page) ?? []);
      const run = new AbortController();
      running.current = run;
      void readAhead(queryClient, reads, run.signal).finally(() => {
        if (running.current === run) running.current = null;
      });
    };
    look.current();
    // Another chapter's lists, or none of these: not worth finishing.
    return () => {
      running.current?.abort();
      running.current = null;
    };
  }, [queryClient, readsOf]);

  useEffect(() => look.current(), [at]);

  useEffect(
    () =>
      focusManager.subscribe((focused) => {
        if (focused) look.current();
      }),
    [],
  );
}
