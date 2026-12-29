"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { useKeptMemory } from "@repo/hooks/kept-view";

/** Which way a box scrolls: its place, how much it holds and how much shows. */
const AXES = {
  down: ["scrollTop", "scrollHeight", "clientHeight"],
  across: ["scrollLeft", "scrollWidth", "clientWidth"],
} as const;

/** What a member does to scroll: any of it ends a restore still under way. */
const HANDS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Keeps where `box` was scrolled under `name`, and puts it back there when a
 * list of that name is drawn again (#8644). The rows may still be loading,
 * so it holds the place as they arrive, until they reach it, the member
 * scrolls, or something else moves the list (a held row scrolled to).
 * Another name in the same box (Schedule, then Month) opens at its own place.
 *
 * `name` left out keeps nothing. `axis` is `across` for a board of columns.
 * `fresh` is a link to what is at its start: it opens there, wherever it was
 * left.
 */
export function useKeptScroll(
  box: RefObject<HTMLElement | null>,
  name: string | undefined,
  axis: keyof typeof AXES = "down",
  fresh = false,
): void {
  const { read, write } = useKeptMemory();
  const shown = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const node = box.current;
    const switched = shown.current !== undefined && shown.current !== name;
    shown.current = name;
    if (!node || name === undefined) return;
    const [at, whole, shows] = AXES[axis];
    const key = `scroll:${axis}:${name}`;
    if (fresh) write(key, 0);
    const target = read<number>(key) ?? (switched ? 0 : node[at]);
    let placed: number | null = null;
    let restoring = true;
    // Rows that arrive make the box taller; a box drawn again after being
    // hidden changes its own size.
    const rows = new MutationObserver(place);
    const size = new ResizeObserver(place);
    function settle() {
      restoring = false;
      rows.disconnect();
      size.disconnect();
    }
    /** Moved since it was placed, and not by its rows getting shorter. */
    function moved(box: HTMLElement) {
      if (placed === null) return false;
      const end = box[whole] - box[shows];
      return (
        box[at] > placed + 1 || (box[at] < placed - 1 && box[at] < end - 1)
      );
    }
    function place() {
      if (!node || !restoring) return;
      if (moved(node)) {
        settle();
        return;
      }
      node[at] = target;
      placed = node[at];
      if (placed >= target - 1) settle();
    }
    function onScroll() {
      // A hidden box reads 0, which is not where it was left.
      if (!node || node[shows] === 0) return;
      if (restoring && !moved(node)) return;
      if (restoring) settle();
      write(key, node[at]);
    }
    rows.observe(node, { childList: true, subtree: true });
    size.observe(node);
    place();
    node.addEventListener("scroll", onScroll, { passive: true });
    for (const hand of HANDS) {
      node.addEventListener(hand, settle, { passive: true });
    }
    return () => {
      settle();
      node.removeEventListener("scroll", onScroll);
      for (const hand of HANDS) node.removeEventListener(hand, settle);
    };
  }, [box, name, axis, fresh, read, write]);
}
