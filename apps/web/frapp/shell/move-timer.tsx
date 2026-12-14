"use client";

import { useEffect } from "react";
import { setApiReadListener } from "@repo/api-sdk";
import {
  isPageFetch,
  notePageFetch,
  setPageFetchFlush,
  webMoveTimer,
} from "../ui/content-ready";

/** A field that takes typed text, where Space and Enter don't move. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  return (
    target instanceof HTMLInputElement &&
    !["button", "checkbox", "radio", "submit", "reset"].includes(target.type)
  );
}

/**
 * Keys that can move: Enter and Space on a control (not typed into a
 * field), and a shortcut with a modifier other than Shift.
 */
export function isMovingKey(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  if (event.key !== "Enter" && event.key !== " ") return false;
  return !isTextEntry(event.target);
}

/**
 * Starts the click-to-content timer (#7604, `ui/content-ready.ts`), mounted
 * once in the new shell. Presses and moving keys are watched in the capture
 * phase and never stopped, and so are Back and Forward. The page answers a
 * press when its address changes or a skeleton shows (the content gate
 * says so). API reads are counted into the open move; page fetches are
 * heard by an observer and counted when the move ends.
 */
export function MoveTimerHost() {
  useEffect(() => {
    const pressed = () => webMoveTimer.press();
    const keyed = (event: KeyboardEvent) => {
      if (isMovingKey(event)) pressed();
    };
    document.addEventListener("pointerdown", pressed, { capture: true });
    document.addEventListener("keydown", keyed, { capture: true });
    window.addEventListener("popstate", pressed);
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
      fetches?.disconnect();
      setPageFetchFlush(null);
      offReads();
    };
  }, []);
  return null;
}
