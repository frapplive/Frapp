import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useKeptMemory } from "@repo/hooks/kept-view";
import { usePaneFrame } from "../ui/pane-frame";
import { firstBelow } from "./rows-in-view";

/** How near its end a list still counts as reading the newest. */
const AT_NEWEST_WITHIN = 80;

/**
 * Whether a list is on screen. One under another pane is laid out at no size:
 * it reads as being at its end, and holds no place to keep.
 */
const isShown = (node: HTMLElement) => node.clientHeight > 0;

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

/** What says which message a row is. */
const MESSAGE = "data-message-id";

/**
 * Where a list was left: the message at the top of what showed, and how much
 * of its row was above it, less than none while something else was over it (a
 * day's line). By the message and not by pixels, since others arrive
 * meanwhile. `null` at the newest.
 */
type LeftAt = { id: string; above: number } | null;

const messageIn = (row: Element | null) =>
  row &&
  (row.matches(`[${MESSAGE}]`) ? row : row.querySelector(`[${MESSAGE}]`));

/** The place a list is at now, by the first message from its top row down. */
function leftAt(node: HTMLElement, top: TopRow | null): LeftAt {
  let row = top?.row ?? null;
  while (row && !messageIn(row)) row = row.nextElementSibling;
  const id = messageIn(row)?.getAttribute(MESSAGE);
  const box = row?.getBoundingClientRect();
  return id && box && box.height > 0
    ? { id, above: (node.getBoundingClientRect().top - box.top) / box.height }
    : null;
}

/** The row of the message a list was left at, once it is drawn. */
function rowLeftAt(node: HTMLElement, { id, above }: NonNullable<LeftAt>) {
  const message = node.querySelector(`[${MESSAGE}="${CSS.escape(id)}"]`);
  const rows = node.firstElementChild;
  let row = message;
  while (row && row.parentElement !== rows) row = row.parentElement;
  return row && { row, above };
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
 * message at its top. So does one that was under another pane, which the
 * browser can move as it is shown again at the width it had.
 *
 * Under several things opened over it, or once another page has its place, the
 * list isn't drawn at all. Come back to, it is where it was left, by `name`;
 * opened any other way it is at its newest.
 *
 * The caller owns the scrolling element: it reads each scroll (`onScroll`),
 * places the list when what it holds changes (`settle`), and watches its size
 * (`watch`).
 */
export function useAtNewest(name: string) {
  const { read, write } = useKeptMemory();
  const key = `messages-at:${name}`;
  const frame = usePaneFrame();
  // Where it goes back to: read as it is first drawn, since being drawn at its
  // newest is a place too. `undefined` when it wasn't come back to.
  const [left] = useState(() =>
    frame?.cameBack() ? read<LeftAt>(key) : undefined,
  );
  const returned = left !== undefined;
  // Until its message is drawn, or the member or a jump has moved the list.
  const due = useRef(left ?? null);
  // In a ref, so what is given back below is the same on every draw.
  const onKept = useRef<(at: LeftAt) => void>(() => undefined);
  useLayoutEffect(() => {
    onKept.current = (at) => write(key, at);
  }, [write, key]);
  const there = useRef(true);
  // Where the list was last put when it followed the newest.
  const pinnedTop = useRef<number | null>(null);
  // The width the rows were last laid out at, none while it is out of sight,
  // and where a member who has scrolled up is among them.
  const width = useRef(0);
  const topRow = useRef<TopRow | null>(null);

  /** Keeps where the list is, for when it is drawn afresh. */
  const keep = useCallback((node: HTMLElement) => {
    if (due.current || !isShown(node)) return;
    onKept.current(there.current ? null : leftAt(node, topRow.current));
  }, []);

  const pin = useCallback((node: HTMLElement) => {
    there.current = true;
    width.current = node.clientWidth;
    node.scrollTop = node.scrollHeight;
    pinnedTop.current = node.scrollTop;
  }, []);
  /** The next `pin` is due: the member sent something. */
  const come = useCallback(() => {
    there.current = true;
    due.current = null;
  }, []);
  /**
   * Something else placed the member: a jump, a link. Asked once they are
   * there, since a list already in that place sends no scroll to say so.
   */
  const placed = useCallback((node: HTMLElement) => {
    pinnedTop.current = null;
    due.current = null;
    there.current = below(node) < AT_NEWEST_WITHIN;
    width.current = node.clientWidth;
    topRow.current = there.current ? null : topRowOf(node);
  }, []);
  const isThere = useCallback(() => there.current, []);

  /**
   * Puts the list back where it was once its width has changed, or it is
   * shown again, and says whether it had.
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
      if (!isShown(node) || rewrapped(node)) return;
      const own =
        there.current &&
        pinnedTop.current !== null &&
        Math.abs(node.scrollTop - pinnedTop.current) < 1;
      if (own) {
        // Still where this put it: what grew below since is followed.
        if (below(node) >= 1) pin(node);
      } else {
        placed(node);
      }
      keep(node);
    },
    [pin, placed, rewrapped, keep],
  );

  /**
   * Places the list once it is drawn and as rows come: where it was left, when
   * that is drawn, and at its newest while the member is there.
   */
  const settle = useCallback(
    (node: HTMLElement) => {
      const row = due.current && rowLeftAt(node, due.current);
      if (row) {
        due.current = null;
        there.current = false;
        topRow.current = row;
        // None yet: out of sight, it is placed as it is shown.
        width.current = 0;
        rewrapped(node);
      } else if (there.current) {
        pin(node);
      }
      keep(node);
    },
    [pin, rewrapped, keep],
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
        // Out of sight, what it last knew stands.
        if (!isShown(node)) width.current = 0;
        else if (!rewrapped(node)) {
          if (there.current) pin(node);
          else topRow.current = topRowOf(node);
          keep(node);
        }
        after?.();
      });
      observer.observe(rows);
      observer.observe(node);
      return () => observer.disconnect();
    },
    [pin, rewrapped, keep],
  );

  return useMemo(
    () => ({ pin, come, placed, isThere, settle, onScroll, watch, returned }),
    [pin, come, placed, isThere, settle, onScroll, watch, returned],
  );
}
