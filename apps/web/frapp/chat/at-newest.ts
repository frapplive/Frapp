import { useCallback, useMemo, useRef } from "react";

/** How near its end a list still counts as reading the newest. */
const AT_NEWEST_WITHIN = 80;

/** How much of a list is below what shows. */
const below = (node: HTMLElement) =>
  node.scrollHeight - node.scrollTop - node.clientHeight;

/**
 * Keeps a list of messages at its newest while the member is there, for the
 * conversation and the thread beside it: as a message lands, as the rows
 * change height (a photo loading, a reaction, the typing row opening), and
 * as the pane does (the composer growing).
 *
 * A scroll event that finds the list still where this put it was the list's
 * own, not the member's: rows that grew below it since (an Ask answer
 * streaming in) must not read as the member having left the end (#8076).
 *
 * The caller owns the scrolling element: it reads each scroll (`onScroll`),
 * pins the list when what it holds changes (`pin`, while `isThere()`), and
 * watches its size (`watch`).
 */
export function useAtNewest() {
  const there = useRef(true);
  // Where the list was last put when it followed the newest.
  const pinnedTop = useRef<number | null>(null);

  const pin = useCallback((node: HTMLElement) => {
    there.current = true;
    node.scrollTop = node.scrollHeight;
    pinnedTop.current = node.scrollTop;
  }, []);
  /** The next `pin` is due: the member sent something. */
  const come = useCallback(() => {
    there.current = true;
  }, []);
  /**
   * Something else placed the member: a jump, a link. Asked once they are
   * there, since a list already in that place sends no scroll to say so.
   */
  const placed = useCallback((node: HTMLElement) => {
    pinnedTop.current = null;
    there.current = below(node) < AT_NEWEST_WITHIN;
  }, []);
  const isThere = useCallback(() => there.current, []);

  const onScroll = useCallback(
    (node: HTMLElement) => {
      const own =
        there.current &&
        pinnedTop.current !== null &&
        Math.abs(node.scrollTop - pinnedTop.current) < 1;
      if (own) {
        // Still where this put it: what grew below since is followed.
        if (below(node) >= 1) pin(node);
        return;
      }
      placed(node);
    },
    [pin, placed],
  );

  /**
   * Follows the size of the list's one child and of the list itself, then
   * calls `after`. Gives back what stops it.
   */
  const watch = useCallback(
    (node: HTMLElement, after?: () => void) => {
      const rows = node.firstElementChild;
      if (!rows || typeof ResizeObserver === "undefined") return undefined;
      const observer = new ResizeObserver(() => {
        if (there.current) pin(node);
        after?.();
      });
      observer.observe(rows);
      observer.observe(node);
      return () => observer.disconnect();
    },
    [pin],
  );

  return useMemo(
    () => ({ pin, come, placed, isThere, onScroll, watch }),
    [pin, come, placed, isThere, onScroll, watch],
  );
}
