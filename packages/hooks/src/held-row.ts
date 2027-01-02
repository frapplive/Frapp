import {
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { statusOf } from "@repo/api-sdk";
import { useActiveChapterId } from "./use-frapp-client";

/**
 * One row of a list this app already read, so the page it opens starts from
 * what was pressed (#7607). Given as a query's `placeholderData`: never
 * cached as the page's own answer, and gone the moment that lands or fails.
 */
export function heldRow<T>(
  queryClient: QueryClient,
  listKey: QueryKey,
  id: string,
): T | undefined {
  const rows = queryClient.getQueryData(listKey);
  if (!Array.isArray(rows)) return undefined;
  return (rows as { id?: unknown }[]).find((row) => row?.id === id) as
    T | undefined;
}

/** Why a page drawn from a held row isn't up to date, and the way to ask again. */
export type HeldRowFailure = {
  error: unknown;
  retrying: boolean;
  retry: () => void;
};

/** What a page's own read says, as `useQuery` answers it. */
type PageRead<T> = {
  data: T | undefined;
  error: unknown;
  isError: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
};

/** Refusals a retry would not change: the thing is gone, or not theirs. */
const SETTLED = new Set([400, 403, 404]);

/** Whether a read was refused for good: gone, or not theirs. */
export function isSettledRefusal(error: unknown): boolean {
  return SETTLED.has(statusOf(error) ?? 0);
}

/**
 * A page's own read over the row it started from (#7607). A read that fails
 * takes its placeholder with it, which would swap the page someone is reading
 * for an error card, so the row stays and `failed` says so. A refusal drops
 * it, and what was read before it: what is gone, or not theirs, is not kept on
 * screen.
 */
export function overHeldRow<T>(
  read: PageRead<T>,
  /** The held row, asked for only when the read has failed; `null` for none. */
  row: (() => T | undefined) | null,
): { data: T | undefined; answered: boolean; failed: HeldRowFailure | null } {
  const refused = read.isError && isSettledRefusal(read.error);
  if (read.data !== undefined && !refused) {
    return {
      data: read.data,
      answered: !read.isPlaceholderData,
      failed: null,
    };
  }
  const kept = read.isError && !refused ? row?.() : undefined;
  if (kept === undefined) {
    return { data: undefined, answered: false, failed: null };
  }
  return {
    data: kept,
    answered: false,
    failed: {
      error: read.error,
      retrying: read.isFetching,
      retry: () => void read.refetch(),
    },
  };
}

/** {@link overHeldRow}, the row looked up in one of the open chapter's lists. */
export function useOverHeldRow(
  read: PageRead<unknown>,
  {
    listKey,
    id,
    fromList = false,
  }: {
    listKey: (chapterId: string | null) => QueryKey;
    id: string;
    /** The page starts from the list's row; off, a failed read is an error. */
    fromList?: boolean;
  },
) {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return overHeldRow(
    read,
    fromList ? () => heldRow(queryClient, listKey(chapterId), id) : null,
  );
}
