"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/** What holds the focus now, or `null` when nothing does. */
function focused(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body
    ? active
    : null;
}

/**
 * Gives the focus back to what opened a pane when the pane closes with it, as
 * a dialog does, so someone on a keyboard carries on from the row or the
 * button they pressed (#8888). A close that leaves the focus somewhere (a form
 * it opened, the next row) leaves it there.
 *
 * A page's own pane is opened from the sidebar, and closing it is leaving the
 * page: only a `beside` pane goes back to something outside the page.
 */
export function useFocusBack(
  pane: RefObject<HTMLElement | null>,
  beside: boolean,
): void {
  // As the pane is first drawn, before a field in it takes the focus.
  const [opener] = useState(focused);
  useLayoutEffect(() => {
    const drawn = pane.current;
    return () => {
      if (!opener || drawn?.contains(opener)) return;
      // Once the pane is gone and what it covered shows again.
      queueMicrotask(() => {
        if (focused() || !opener.isConnected) return;
        if (!beside && !opener.closest("main")) return;
        opener.focus({ preventScroll: true });
      });
    };
  }, [opener, pane, beside]);
}
