import { useCallback, useMemo, useRef } from "react";
import { firstBelow } from "./rows-in-view";

/** How near its end a list still counts as reading the newest. */
const AT_NEWEST_WITHIN = 80;

/** How much of a list is below what shows. */
const below = (node: HTMLElement) =>
  node.scrollHeight - node.scrollTop - node.clientHeight;

/** The row at the top of what shows, and how much of it is above the top. */
interface TopRow {
  row: Element;
  above: number;
}

function topRowOf(node: HTMLElement): TopRow | null {
  const { top } = node.getBoundingClientRect();
  const rows = node.firstElementChild?.children ?? [];
  const row = rows[firstBelow(rows, top)];
  const box = row?.getBoundingClientRect();
  return row && box && box.height > 0
    ? { row, above: (top - box.top) / box.height }
    : null;
}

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
 * Every row wraps again when the pane changes width, and the browser moves the
 * list as it does. That is no one's scroll either, and it can be heard before
 * the size is: a list at its newest stays there, and one scrolled up keeps the
 * message at its top.
 *
 * The caller owns the scrolling element: it reads each scroll (`onScroll`),
 * pins the list when what it holds changes (`pin`, while `isThere()`), and
 * watches its size (`watch`).
 */
export function useAtNewest() {
  const there = useRef(true);
  // Where the list was last put when it followed the newest.
  const pinnedTop = useRef<number | null>(null);
  // The width the rows were last laid out at, and where a member who has
  // scrolled up is among them.
  const width = useRef(0);
  const topRow = useRef<TopRow | null>(null);

  const pin = useCallback((node: HTMLElement) => {
    there.current = true;
    width.current = node.clientWidth;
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
    width.current = node.clientWidth;
    topRow.current = there.current ? null : topRowOf(node);
  }, []);
  const isThere = useCallback(() => there.current, []);

  /**
   * Puts the list back where it was once its width has changed, and says
   * whether it had. A pane out of sight has no width to go by.
   */
  const rewrapped = useCallback(
    (node: HTMLElement) => {
      if (!node.clientWidth || node.clientWidth === width.current) return false;
      width.current = node.clientWidth;
      const was = topRow.current;
      if (there.current) pin(node);
      else if (was?.row.isConnected) {
        const box = was.row.getBoundingClientRect();
        node.scrollTop +=
          box.top + was.above * box.height - node.getBoundingClientRect().top;
      }
      return true;
    },
    [pin],
  );

  const onScroll = useCallback(
    (node: HTMLElement) => {
      if (rewrapped(node)) return;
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
    [pin, placed, rewrapped],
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
        if (!rewrapped(node)) {
          if (there.current) pin(node);
          // Out of sight it has no rows to read: what it last knew stands.
          else topRow.current = topRowOf(node) ?? topRow.current;
        }
        after?.();
      });
      observer.observe(rows);
      observer.observe(node);
      return () => observer.disconnect();
    },
    [pin, rewrapped],
  );

  return useMemo(
    () => ({ pin, come, placed, isThere, onScroll, watch }),
    [pin, come, placed, isThere, onScroll, watch],
  );
}
