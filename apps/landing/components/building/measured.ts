"use client";

import { useEffect, useState } from "react";

/** The pages' phone layout, where everything sits closer together. */
export const NARROW = "(max-width: 899px)";
/** Whether the page is in that layout now. */
export const isNarrow = () =>
  typeof window.matchMedia === "function" && window.matchMedia(NARROW).matches;

/**
 * What `measure` reads off an element on the page, read again whenever its size
 * changes, or that of a part marked `data-pipe`, and once the font is in.
 * `before` stands until the first reading, and a `null` reading keeps the last
 * one. `measure` has to be the same function on every render.
 */
export function useMeasured<E extends Element, T>(
  ref: React.RefObject<E | null>,
  measure: (el: E) => T | null,
  before: T,
): T {
  const [measured, setMeasured] = useState(before);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("ResizeObserver" in window)) return;
    const read = () => {
      const next = measure(el);
      if (next !== null) setMeasured(next);
    };
    const observer = new ResizeObserver(read);
    observer.observe(el);
    el.querySelectorAll("[data-pipe]").forEach((end) => observer.observe(end));
    document.fonts?.ready.then(read);
    return () => observer.disconnect();
  }, [ref, measure]);
  return measured;
}
