"use client";

import { useEffect } from "react";
import { setApiReadListener } from "@repo/api-sdk";
import { webMoveTimer } from "../ui/content-ready";

/** A page fetch: a document, or a server component payload (`?_rsc=`). */
export function isPageRequest(entry: PerformanceEntry): boolean {
  if (entry.entryType === "navigation") return true;
  if (entry.entryType !== "resource") return false;
  try {
    return new URL(entry.name).searchParams.has("_rsc");
  } catch {
    return false;
  }
}

/** Keys that can move: Enter and Space on a control, or a shortcut. */
export function isMovingKey(event: KeyboardEvent): boolean {
  return (
    event.key === "Enter" ||
    event.key === " " ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey
  );
}

/**
 * Starts the click-to-content timer (#7604, `ui/content-ready.ts`), mounted
 * once in the new shell. Presses and moving keys are watched in the capture
 * phase and never stopped, and so are Back and Forward. The page's first
 * change after one (a node added or removed anywhere: the new page, a
 * skeleton, a pane) is the frame that answered it. Page fetches and API
 * reads are counted into the open move.
 */
export function MoveTimerHost() {
  useEffect(() => {
    let watching = false;
    const changes = new MutationObserver(() => {
      if (!watching) return;
      watching = false;
      // The frame that shows the change.
      requestAnimationFrame(() => webMoveTimer.responded());
    });
    changes.observe(document.body, { childList: true, subtree: true });
    const pressed = () => {
      webMoveTimer.press();
      watching = true;
    };
    const keyed = (event: KeyboardEvent) => {
      if (isMovingKey(event)) pressed();
    };
    document.addEventListener("pointerdown", pressed, { capture: true });
    document.addEventListener("keydown", keyed, { capture: true });
    window.addEventListener("popstate", pressed);
    let pages: PerformanceObserver | null = null;
    if (typeof PerformanceObserver !== "undefined") {
      pages = new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          if (isPageRequest(entry)) webMoveTimer.pageRequest();
      });
      try {
        pages.observe({ entryTypes: ["resource", "navigation"] });
      } catch {
        pages = null;
      }
    }
    const offReads = setApiReadListener(() => webMoveTimer.apiRead());
    return () => {
      changes.disconnect();
      document.removeEventListener("pointerdown", pressed, { capture: true });
      document.removeEventListener("keydown", keyed, { capture: true });
      window.removeEventListener("popstate", pressed);
      pages?.disconnect();
      offReads();
    };
  }, []);
  return null;
}
