import { type RefCallback, useCallback, useState } from "react";

/** The width a chart is drawn at before its box is measured, and where nothing can measure it (jsdom). */
export const FIRST_WIDTH = 640;

/**
 * The width of a box in whole pixels, kept current as it resizes. A kit chart
 * draws at this width with a fixed height, so it never scales with its card:
 * a 13px number stays 13px on a 1,900px screen. Pass the returned ref to the
 * box; before it is measured, and with no ResizeObserver, the width is
 * FIRST_WIDTH.
 */
export function useWidth<T extends Element>(): [RefCallback<T>, number] {
  const [width, setWidth] = useState(FIRST_WIDTH);
  const ref = useCallback<RefCallback<T>>((node) => {
    if (!node || typeof ResizeObserver === "undefined") return;
    const take = (measured: number) => {
      const whole = Math.round(measured);
      if (whole > 0) setWidth(whole);
    };
    take(node.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) take(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
