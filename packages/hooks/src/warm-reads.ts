import type {
  FetchInfiniteQueryOptions,
  FetchQueryOptions,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";

/**
 * Starting a screen's reads before the member gets there (#7605, #7607): the
 * parts Settings' pages (`settings-page-reads.ts`) and the shell's places and
 * records (`place-reads.ts`) share.
 */

/**
 * How long a page's list is held once nothing draws it: for as long as the
 * app is open (Paul, 2026-12-30), so coming back to a page never starts from
 * nothing. The list on screen is still read again when it is old. Signing out
 * or changing chapter empties the whole cache on both apps. Every list in
 * `PLACE_READS` carries it, and `place-reads.spec.ts` fails for one that
 * doesn't.
 */
export const KEPT_WHILE_OPEN = Infinity;

/** One read to start: under the key the page reads, and how to start it. */
export type WarmRead = {
  queryKey: QueryKey;
  start: (queryClient: QueryClient) => Promise<void>;
};

/** A single query to start. */
export function one<TData, TError, TSelected, TKey extends QueryKey>(
  options: FetchQueryOptions<TData, TError, TSelected, TKey>,
): WarmRead {
  return {
    queryKey: options.queryKey,
    start: (queryClient) => queryClient.prefetchQuery(options),
  };
}

/** A list's first page to start. */
export function firstPage<
  TData,
  TError,
  TSelected,
  TKey extends QueryKey,
  TPage,
>(
  options: FetchInfiniteQueryOptions<TData, TError, TSelected, TKey, TPage>,
): WarmRead {
  return {
    queryKey: options.queryKey,
    start: (queryClient) => queryClient.prefetchInfiniteQuery(options),
  };
}

/** What the device says about its connection, where it says anything. */
export type ConnectionHint = {
  saveData?: boolean;
  effectiveType?: string;
};

/**
 * The browser's connection hint (`navigator.connection`), where it has one.
 * React Native has none, so the phone always warms: it has no data-saver
 * signal to read (#7605 names this).
 */
export function deviceConnection(): ConnectionHint | null {
  const nav = (globalThis as { navigator?: { connection?: ConnectionHint } })
    .navigator;
  return nav?.connection ?? null;
}

/**
 * Whether to fetch ahead on this connection: not when the member asked to
 * save data, nor on a 2G-class link where a guess would slow what they did
 * ask for. A device that says nothing is warmed.
 */
export function mayWarm(
  connection: ConnectionHint | null | undefined,
): boolean {
  if (!connection) return true;
  if (connection.saveData) return false;
  return !["slow-2g", "2g"].includes(connection.effectiveType ?? "");
}

/**
 * Starts reads, each kept fresh for its own `staleTime`, so one already in
 * the cache, or on its way, is not asked again. Errors are dropped: the
 * screen asks again when it opens and shows its own state.
 */
export function startReads(
  queryClient: QueryClient,
  reads: readonly WarmRead[],
  connection?: ConnectionHint | null,
): void {
  if (!mayWarm(connection)) return;
  for (const read of reads) void read.start(queryClient);
}
