"use client";

import { useEffect, useRef } from "react";

/** Marks the history entry that stands in for the steps of this page. */
const STEP = "frappStep";

/**
 * The browser's own Back goes back a step, as the arrow does: `back` is where
 * that leads, or null at the first step, where Back leaves the page.
 *
 * One entry stands in for all the steps. It is put back after each Back that
 * finds another step before this one, and one left over from steps gone back
 * by the arrow is passed over.
 */
export function useBrowserBack(back: (() => void) | null) {
  const latest = useRef(back);
  const ahead = useRef(false);

  useEffect(() => {
    ahead.current = window.history.state?.[STEP] === true;
    const moved = (event: PopStateEvent) => {
      const wasAhead = ahead.current;
      ahead.current = event.state?.[STEP] === true;
      // Forward onto the entry again, or off this page altogether.
      if (ahead.current || !wasAhead) return;
      if (latest.current) latest.current();
      else window.history.back();
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);

  useEffect(() => {
    latest.current = back;
    if (back && !ahead.current) {
      ahead.current = true;
      window.history.pushState({ [STEP]: true }, "");
    }
  });
}
