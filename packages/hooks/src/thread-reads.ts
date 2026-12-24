import type { Query, QueryClient } from "@tanstack/react-query";
import { emptyCache, oldestConfirmed } from "@repo/chat-core/cache";
import {
  backfillThreadReplies,
  chatThreadKey,
  chatThreadRepliesKey,
  fetchThread,
  loadThreadReplies,
} from "@repo/chat-core/threads";
import type { ChannelCache } from "@repo/chat-core/types";
import { readAhead } from "./access-hold";
import type { useFrappClient } from "./use-frapp-client";

/**
 * A message thread's two reads, its parent and its replies, as the open thread
 * (`useMessageThread`) and a tapped notification (`readThreadAhead`) both make
 * them: under one key each, so whichever comes second joins the first.
 */

type Api = ReturnType<typeof useFrappClient>;

/** The Supabase client an app reads a thread's reactions and votes with. */
export type ThreadActionsClient = Parameters<typeof fetchThread>[3];

/**
 * Whether replies older than the held ones remain, by the cache that holds
 * them. Known once a newest page or an older one has landed in it. A cache a
 * live reply made has none until then, so it is read in full rather than
 * gap-filled alone (#7421), and one cleared under the open thread starts over.
 * `unchecked` when the read that would say failed: the control offers what may
 * be there, and the next read asks again.
 */
const olderReplies = new WeakMap<Query, "remain" | "none" | "unchecked">();

function repliesQuery(
  queryClient: QueryClient,
  channelId: string,
  rootId: string,
): Query | undefined {
  return queryClient.getQueryCache().find({
    queryKey: chatThreadRepliesKey(channelId, rootId),
    exact: true,
  });
}

/** Whether "Load earlier replies" has anything to load. */
export function threadHasOlder(
  queryClient: QueryClient,
  channelId: string,
  rootId: string,
): boolean {
  const query = repliesQuery(queryClient, channelId, rootId);
  const older = query && olderReplies.get(query);
  return older === "remain" || older === "unchecked";
}

/** Reads a page of replies, the newest or the one before `before`. */
export async function readThreadPage(
  queryClient: QueryClient,
  api: Api,
  channelId: string,
  rootId: string,
  before: string | undefined,
  supabase: ThreadActionsClient,
): Promise<void> {
  const query = repliesQuery(queryClient, channelId, rootId);
  const { hasMore } = await loadThreadReplies(
    queryClient,
    api,
    channelId,
    rootId,
    before,
    supabase,
  );
  if (query) olderReplies.set(query, hasMore ? "remain" : "none");
}

/** The thread's parent and the viewer's follow. */
export function threadParentRead(
  api: Api,
  channelId: string,
  rootId: string,
  supabase: ThreadActionsClient,
) {
  return {
    queryKey: chatThreadKey(channelId, rootId),
    queryFn: () => fetchThread(api, channelId, rootId, supabase),
    // Every open reads afresh: nothing feeds a closed thread's cache.
    staleTime: 0,
  };
}

/**
 * The thread's replies: the newest page into an empty cache, and into one that
 * holds some only the gap since the newest of them.
 */
export function threadRepliesRead(
  queryClient: QueryClient,
  api: Api,
  channelId: string,
  rootId: string,
  supabase: ThreadActionsClient,
) {
  const queryKey = chatThreadRepliesKey(channelId, rootId);
  const held = () => queryClient.getQueryData<ChannelCache>(queryKey);
  const readPage = (before?: string) =>
    readThreadPage(queryClient, api, channelId, rootId, before, supabase);
  return {
    queryKey,
    queryFn: async (): Promise<ChannelCache> => {
      if (!held()?.order.length) {
        await readPage();
        return held() ?? emptyCache();
      }
      const query = repliesQuery(queryClient, channelId, rootId);
      const known = query && olderReplies.get(query);
      const unsettled = !known || known === "unchecked";
      const failed = () => {
        if (query && unsettled) olderReplies.set(query, "unchecked");
      };
      await backfillThreadReplies(
        queryClient,
        api,
        channelId,
        rootId,
        supabase,
      ).catch((error: unknown) => {
        failed();
        throw error;
      });
      // Replies nobody paged to: older ones may remain. One read of them
      // settles it now, rather than offering "Load earlier replies" that may
      // load nothing (#4034).
      const oldest = oldestConfirmed(held());
      if (unsettled && oldest) {
        // A failed one still shows the held replies.
        await readPage(oldest.created_at).catch(failed);
      }
      return held() ?? emptyCache();
    },
    // A closed thread's cache missed whatever was posted meanwhile.
    staleTime: 0,
  };
}

/**
 * Starts both reads before the thread is on screen, which then joins them, or
 * reads only what came since when they are already in. They go while the access
 * check is out, their answers held until it passes. Never rejects: a failure is
 * each query's, which the thread shows.
 */
export function readThreadAhead(
  queryClient: QueryClient,
  api: Api,
  channelId: string,
  rootId: string,
  supabase: ThreadActionsClient,
): void {
  readAhead(rootId, () =>
    Promise.all([
      queryClient.prefetchQuery(
        threadRepliesRead(queryClient, api, channelId, rootId, supabase),
      ),
      queryClient.prefetchQuery(
        threadParentRead(api, channelId, rootId, supabase),
      ),
    ]),
  );
}
