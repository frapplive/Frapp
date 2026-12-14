"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect, useLayoutEffect } from "react";
import {
  MOVE_SPAN_OP,
  createContentGate,
  createMoveTimer,
  isMoveScreenName,
  moveSpanAttributes,
  type MoveRecord,
} from "@repo/observability";

/**
 * Click to content on web (#7604, `spec/behavior/observability.md` § Speed
 * budget). One timer for the new look: a press starts it
 * (`shell/move-timer.tsx`), the screen's marker (`useContentReady`) and the
 * shared skeleton (`useHoldContent`, in `Skeleton`) end it. Each finished
 * move goes to Sentry as one `ui.move` span, and to `window.__frappMoves`
 * for the request-budget walk (`tests/visual/request-budget.spec.ts`), so CI and
 * staging count the same thing.
 */

/** The last moves kept for the budget walk, newest last. Names only. */
const KEPT_MOVES = 200;

declare global {
  interface Window {
    __frappMoves?: MoveRecord[];
    /** The screen whose content last showed, for the walk to start from. */
    __frappScreen?: string;
  }
}

function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function send(move: MoveRecord): void {
  if (typeof window === "undefined") return;
  const kept = (window.__frappMoves ??= []);
  kept.push(move);
  if (kept.length > KEPT_MOVES) kept.splice(0, kept.length - KEPT_MOVES);
  // Seconds since the epoch, as the SDK takes them. A no-op where Sentry
  // was never set up (tests, CI).
  const end = (performance.timeOrigin + now()) / 1000;
  const span = Sentry.startInactiveSpan({
    name: `move to ${move.to}`,
    op: MOVE_SPAN_OP,
    forceTransaction: true,
    startTime: end - move.contentMs / 1000,
    attributes: moveSpanAttributes(move),
  });
  span.end(end);
}

/** A server component payload (`?_rsc=`): a page the server was asked for. */
export function isPageFetch(entry: PerformanceEntry): boolean {
  try {
    return new URL(entry.name).searchParams.has("_rsc");
  } catch {
    return false;
  }
}

/**
 * The page fetches a move waited on, from the browser's own record. A
 * document load needs no count: it starts the page, and this timer, over.
 */
function pageRequestsDuring(start: number, end: number): number {
  if (typeof performance === "undefined") return 0;
  return performance
    .getEntriesByType("resource")
    .filter(
      (entry) =>
        entry.startTime >= start && entry.startTime < end && isPageFetch(entry),
    ).length;
}

/** The one timer the new web look runs. */
export const webMoveTimer = createMoveTimer({
  now,
  onMove: send,
  pageRequestsDuring,
});

const gate = createContentGate(
  {
    content(screen, options) {
      webMoveTimer.content(screen, options);
      if (typeof window !== "undefined") window.__frappScreen = screen;
    },
  },
  (run) =>
  typeof requestAnimationFrame === "undefined"
    ? setTimeout(run, 0)
    : requestAnimationFrame(() => run()),
);

/**
 * The marker every new-look screen carries (#7604): `screen` is its name, a
 * route template (`settings/members`, `chat/channel`), never an id or a name.
 * Its content is there once no skeleton shows (`useHoldContent`), so an
 * error or an empty state counts as there. `of` is the address it shows (the
 * page with its parameters): a new one re-arms it when the same screen shows
 * something else without remounting (another channel). It is never sent.
 */
export function useContentReady(screen: string, of: string): void {
  if (process.env.NODE_ENV !== "production" && !isMoveScreenName(screen)) {
    throw new Error(`useContentReady: "${screen}" is not a screen name`);
  }
  useEffect(() => {
    gate.arm(screen, of);
  }, [screen, of]);
}

/**
 * Held by the shared skeleton while it shows (#7604): a screen's content is
 * not there while any skeleton is. A layout effect, so a skeleton drawn in
 * the same commit as its screen's marker holds before the marker arms.
 */
export function useHoldContent(showing = true): void {
  useLayoutEffect(() => (showing ? gate.hold() : undefined), [showing]);
}

/**
 * `useHoldContent` for a loading shape that is not the shared `Skeleton`
 * (a file's page, a card's placeholder row): drawn beside it while it shows.
 */
export function HoldContent(): null {
  useHoldContent();
  return null;
}
