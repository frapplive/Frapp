"use client";

import { useEffect, useRef } from "react";

/** Marks the history entry that stands in for the steps of this page. */
const STEP = "frappStep";

/**
 * Where the browser's Back leads: a step back, nowhere while there is no going
 * back, or null at the first step, where it leaves the page.
 */
export type BrowserBack = (() => void) | "stay" | null;

/**
 * The browser's own Back goes back a step, as the arrow does.
 *
 * One entry stands in for all the steps. It is put back after each Back that
 * finds another step before this one, and one left over from steps gone back
 * by the arrow is passed over.
 */
export function useBrowserBack(back: BrowserBack) {
  const latest = useRef(back);
  const ahead = useRef(false);

  useEffect(() => {
    ahead.current = window.history.state?.[STEP] === true;
    const moved = (event: PopStateEvent) => {
      const wasAhead = ahead.current;
      ahead.current = event.state?.[STEP] === true;
      // Forward onto the entry again, or off this page altogether.
      if (ahead.current || !wasAhead) return;
      const { current } = latest;
      if (current === "stay") ahead.current = stepAhead();
      else if (current) current();
      else window.history.back();
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);

  useEffect(() => {
    latest.current = back;
    if (back && !ahead.current) ahead.current = stepAhead();
  });
}

/** Puts up the entry a Back goes back from, the same page as this one's. */
function stepAhead() {
  window.history.pushState({ ...window.history.state, [STEP]: true }, "");
  return true;
}
