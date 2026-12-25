"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import {
  captureUiEvent,
  whenCaptureOpens,
} from "@repo/observability/identified-posthog";
import { STUCK_START_KEY, type StuckStart } from "./watch-start";

/**
 * Tells the page's own watch (`watchStart`) that the app runs, and reports a
 * start that got stuck, this one or the one before it. A stuck page has
 * nothing to report with, so it leaves a note for the start that works.
 *
 * Called by what draws the app, never by a layout above it: a layout can be
 * running while the app under it isn't. So a new root under `app/(frapp)/`
 * that is none of its callers' calls it too, or its page is reloaded as one
 * that never started. That goes for a page that draws an error, too.
 */
export function useStarted(): void {
  useEffect(() => {
    window.__frappStarted?.(reportStuckStart);
  }, []);
}

/** The note, once the start it tells of is over. */
function keptNote(): (StuckStart & { told?: boolean }) | null {
  try {
    const note = JSON.parse(
      window.localStorage.getItem(STUCK_START_KEY) ?? "null",
    ) as StuckStart | null;
    return note?.ended ? note : null;
  } catch {
    return null;
  }
}

function reportStuckStart(): void {
  const note = keptNote();
  if (!note) return;
  // A bad network is not ours to fix. A page that names a file the server
  // doesn't have, or that can't start with all of them, is.
  if (note.cause !== "unreachable" && !note.told) {
    Sentry.captureMessage(`Frapp didn't start (${note.cause})`, {
      level: "error",
      fingerprint: ["start-stuck", note.cause],
      tags: {
        "start.cause": note.cause,
        "start.itself": note.ended?.itself ? "yes" : "no",
      },
    });
    keep({ ...note, told: true });
  }
  // The note stays until the event can go: this early, and on a page with
  // nobody signed in, the chapter hasn't said yet that it may.
  whenCaptureOpens(() => {
    const now = keptNote();
    if (!now?.ended) return;
    keep(null);
    captureUiEvent("start-stuck", {
      cause: now.cause,
      reloads: now.reloads,
      itself: now.ended.itself,
      ms: now.ended.at - now.at,
    });
  });
}

function keep(note: object | null): void {
  try {
    if (note)
      window.localStorage.setItem(STUCK_START_KEY, JSON.stringify(note));
    else window.localStorage.removeItem(STUCK_START_KEY);
  } catch {
    // Reporting a bad start never breaks a good one.
  }
}
