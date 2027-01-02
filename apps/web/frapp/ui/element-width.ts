"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * How wide an element is drawn, kept as it resizes: the one ResizeObserver a
 * pane, a list or a header reads to fold at its own width rather than the
 * window's (the new tree's tokens name no container sizes, so a container
 * query can't). `null` until it has been measured, and where the browser has
 * no ResizeObserver (jsdom).
 *
 * `box` is what is measured: `border` for an element whose padding changes with
 * the width it reads, or the two chase each other every frame.
 *
 * `PaneHeader` folds by it, Recruitment's list drops columns by it and the
 * prospect's pane and the chat composer stack by it.
 */
export function useElementWidth<T extends HTMLElement>(
  box: "content" | "border" = "content",
) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  // Measured before the first paint, so nothing is drawn at a guess and then
  // folded.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    // No width is an element that isn't laid out, not a narrow one. A page out
    // of sight keeps the width it had, so it is drawn as it was from the first
    // frame it is back.
    const keep = (now: number) => {
      if (now > 0) setWidth(now);
    };
    const { paddingLeft, paddingRight } = getComputedStyle(node);
    keep(node.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight));
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      keep(
        (box === "border" && entry.borderBoxSize?.[0]?.inlineSize) ||
          entry.contentRect.width,
      );
    });
    observer.observe(node, { box: `${box}-box` });
    return () => observer.disconnect();
  }, [box]);
  return { ref, width };
}
