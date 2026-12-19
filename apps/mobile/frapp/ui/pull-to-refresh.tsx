import { cancelUnloadedReads } from "@repo/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl, type RefreshControlProps } from "react-native";
import { color } from "../theme";

/**
 * A pull on a screen: every read showing right now, fetched again (#8305).
 *
 * "Showing" is TanStack's active queries: those with an enabled observer
 * mounted. That is the screen in front plus any tab still mounted behind it,
 * a few extra reads on something a member does by hand, and in exchange no
 * screen has to list its reads (the legacy pull made nine screens do that,
 * and a read added later was silently left out). A disabled query is never
 * fetched, so a hook's own `enabled` gate (an active chapter, the viewer's
 * id) holds for the pull too.
 *
 * A pull replaces a fetch already in flight rather than joining it: the pull
 * is the member saying the screen looks stuck, and a joined fetch on a dead
 * socket would hold the spinner until the API client's read timeout ends it.
 * `cancelRefetch` alone replaces only a fetch for a read that already has
 * data, and a first load that hangs, or whose retry is parked until the app
 * is focused and online again, is the stuck screen a pull is for, so those
 * are cancelled first (`cancelUnloadedReads`).
 */
export function useRefreshShowing(): () => Promise<unknown> {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await cancelUnloadedReads(queryClient, ["fetching", "paused"]);
    return queryClient.refetchQueries(
      { type: "active" },
      { cancelRefetch: true, throwOnError: false },
    );
  }, [queryClient]);
}

/**
 * The spinner tracks the member's pull, not the queries' `isFetching`: a
 * focus or reconnect refetch running underneath never puts it up on its
 * own, and it stays up until every read the pull sent has settled. A read
 * that fails shows its own error state; the pull only waits on it.
 */
export function usePull(refresh: () => Promise<unknown>): {
  refreshing: boolean;
  onRefresh: () => void;
} {
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void refresh()
      .catch(() => undefined)
      .finally(() => {
        if (mounted.current) setRefreshing(false);
      });
  }, [refresh]);
  return { refreshing, onRefresh };
}

/**
 * The pull-to-refresh control `Screen` hands its scroll view, in the house
 * colours on both platforms: iOS draws its spinner in `tintColor`, Android a
 * disc in `progressBackgroundColor` with an arrow in `colors`.
 *
 * The rest of its props go through to `RefreshControl`, and that matters: on
 * Android the scroll view clones this element with the list itself as its
 * children and a style, so a wrapper that dropped them would draw an empty
 * screen.
 */
export function PullToRefresh(
  props: Omit<RefreshControlProps, "refreshing" | "onRefresh">,
) {
  const { refreshing, onRefresh } = usePull(useRefreshShowing());
  return (
    <RefreshControl
      tintColor={color.textMuted}
      colors={[color.textMuted]}
      progressBackgroundColor={color.pane}
      {...props}
      refreshing={refreshing}
      onRefresh={onRefresh}
    />
  );
}
