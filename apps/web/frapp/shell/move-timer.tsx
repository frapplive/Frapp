"use client";

import { useEffect } from "react";
import { setApiReadListener } from "@repo/api-sdk";
import {
  contentAway,
  isPageFetch,
  notePageFetch,
  setPageFetchFlush,
  webMoveTimer,
} from "../ui/content-ready";
import { isTextEntry } from "@repo/ui/web/text-entry";
import { useReloadNotes } from "../new-version/new-version";

/**
 * Keys that can move: Enter and Space on a control (not typed into a
 * field), Enter in one line of text, which sends it (a password, a page found
 * by its name), and a shortcut with a modifier other than Shift.
 */
export function isMovingKey(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  if (event.key !== "Enter" && event.key !== " ") return false;
  return (
    !isTextEntry(event.target) ||
    (event.key === "Enter" && event.target instanceof HTMLInputElement)
  );
}

/**
 * Starts the click-to-content timer (#7604, `ui/content-ready.ts`), mounted
 * once in the new shell. Presses and moving keys are watched in the capture
 * phase and never stopped, and so are Back and Forward. The page answers a
 * press when its address changes or a skeleton shows (the content gate
 * says so). API reads are counted into the open move; page fetches are
 * heard by an observer and counted when the move ends. When the tab is
 * hidden the open move ends there: a screen nobody is looking at is not a
 * wait, and a hidden tab's timers run late (#8053).
 */
export function MoveTimerHost() {
  useReloadNotes();
  useEffect(() => {
    const pressed = () => webMoveTimer.press();
    const keyed = (event: KeyboardEvent) => {
      if (isMovingKey(event)) pressed();
    };
    document.addEventListener("pointerdown", pressed, { capture: true });
    document.addEventListener("keydown", keyed, { capture: true });
    window.addEventListener("popstate", pressed);
    const hidden = () => {
      if (document.visibilityState === "hidden") contentAway();
    };
    document.addEventListener("visibilitychange", hidden);
    const hear = (entries: PerformanceEntryList) => {
      for (const entry of entries) {
        if (isPageFetch(entry)) notePageFetch(entry.startTime);
      }
    };
    let fetches: PerformanceObserver | null = null;
    if (typeof PerformanceObserver !== "undefined") {
      fetches = new PerformanceObserver((list) => hear(list.getEntries()));
      fetches.observe({ type: "resource" });
      const observer = fetches;
      setPageFetchFlush(() => hear(observer.takeRecords()));
    }
    const offReads = setApiReadListener(() => webMoveTimer.apiRead());
    return () => {
      document.removeEventListener("pointerdown", pressed, { capture: true });
      document.removeEventListener("keydown", keyed, { capture: true });
      window.removeEventListener("popstate", pressed);
      document.removeEventListener("visibilitychange", hidden);
      fetches?.disconnect();
      setPageFetchFlush(null);
      offReads();
    };
  }, []);
  return null;
}
