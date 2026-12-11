"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

/**
 * Fetches pages ahead in full, so a move to one is drawn from what the
 * browser already holds instead of waiting on the web server (#7605).
 *
 * The new app's pages are served from `/x` by a cookie rewrite and are
 * dynamic, so a `router.push` to one not fetched ahead asks the server
 * first: 190 to 265 ms before anything changed on staging. A sidebar row is
 * a `<Link>` and fetched as it shows; a page opened from a menu or a button
 * isn't, so its door fetches it here when the menu opens or the page that
 * closes to it mounts. A full fetch (`kind: "full"`) carries the dynamic
 * page itself, not only its shell (proved on a build, #7605).
 */
export function usePrefetchPages(): (paths: readonly string[]) => void {
  const router = useRouter();
  return useCallback(
    (paths) => {
      for (const path of paths) router.prefetch(path, { kind: "full" });
    },
    [router],
  );
}
