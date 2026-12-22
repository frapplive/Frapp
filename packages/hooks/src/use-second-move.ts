import { useEffect, useRef } from "react";

/**
 * Calls `onSecondMove` on the second move to another screen after `shown`
 * appeared (#6898), for a toast that waits for its member on both apps. The
 * first move is usually the one it was shown with (delete, then back to the
 * list), which happens in the same render as the toast or just after: either
 * way it is counted from the screen drawn before the toast. One that follows
 * the member further is about somewhere they have left.
 *
 * `shown` is what is showing, by id; `null` while nothing waits.
 */
export function useSecondMove(
  shown: number | null,
  pathname: string | null,
  onSecondMove: (shown: number) => void,
): void {
  const lastPath = useRef(pathname);
  const watched = useRef<{
    id: number;
    path: string | null;
    moves: number;
  } | null>(null);
  useEffect(() => {
    const before = lastPath.current;
    lastPath.current = pathname;
    if (shown === null) {
      watched.current = null;
      return;
    }
    let watch = watched.current;
    if (watch?.id !== shown) {
      watch = { id: shown, path: before, moves: 0 };
      watched.current = watch;
    }
    if (pathname === watch.path) return;
    watch.path = pathname;
    watch.moves += 1;
    if (watch.moves >= 2) onSecondMove(shown);
  }, [shown, pathname, onSecondMove]);
}
