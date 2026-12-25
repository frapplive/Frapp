"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { STUCK_START_KEY, type StuckStart } from "./watch-start";

/**
 * Tells the page's own watch (`watchStart`) that the app runs, and reports a
 * start that got stuck before this one. A stuck page has nothing to report
 * with, so it leaves a note for the next start that works.
 *
 * Called by what draws the app, never by a layout above it: a layout can be
 * running while the app under it isn't. So a new root under
 * `app/(frapp)/` that is none of its callers' calls it too, or its page is
 * reloaded as one that never started.
 */
export function useStarted(): void {
  useEffect(() => {
    window.__frappStarted?.(reportStuckStart);
  }, []);
}

function reportStuckStart(): void {
  try {
    const kept = window.localStorage.getItem(STUCK_START_KEY);
    if (!kept) return;
    window.localStorage.removeItem(STUCK_START_KEY);
    const { at, cause, reloads, reloaded } = JSON.parse(kept) as StuckStart;
    captureUiEvent("start-stuck", {
      cause,
      reloads,
      itself: reloaded,
      ms: Date.now() - at,
    });
    // A bad network is not ours to fix. A page that names a file the server
    // doesn't have, or that can't start with all of them, is.
    if (cause !== "unreachable") {
      Sentry.captureMessage(`Frapp didn't start (${cause})`, {
        level: "error",
        fingerprint: ["start-stuck", cause],
        tags: { "start.cause": cause, "start.itself": reloaded ? "yes" : "no" },
      });
    }
  } catch {
    // Reporting a bad start never breaks a good one.
  }
}
