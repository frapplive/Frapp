"use client";

import { useEffect, useRef, useState } from "react";

/**
 * How wide an element is drawn, kept as it resizes: the one ResizeObserver a
 * pane, a list or a header reads to fold at its own width rather than the
 * window's (the new tree's tokens name no container sizes, so a container
 * query can't). `null` until it has been measured, and where the browser has
 * no ResizeObserver (jsdom).
 *
 * `PaneHeader` folds by it, Recruitment's list drops columns by it and the
 * prospect's pane and the chat composer stack by it.
 */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}
