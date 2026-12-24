"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect, useLayoutEffect } from "react";
import {
  MOVE_SPAN_OP,
  createContentGate,
  createMoveTimer,
  isMoveScreenName,
  moveSpanAttributes,
  stallReport,
  type MoveRecord,
  type StallRecord,
} from "@repo/observability";

/**
 * Click to content on web (#7604, `spec/behavior/observability.md` § Speed
 * budget). One timer for the new look: a press starts it
 * (`shell/move-timer.tsx`), the screen's marker (`useContentReady`) and the
 * shared skeleton (`useHoldContent`, in `Skeleton`) end it. Each finished
 * move goes to Sentry as one `ui.move` span, and to `window.__frappMoves`
 * for the request-budget walk (`tests/visual/request-budget.spec.ts`), so CI and
 * staging count the same thing. A screen still loading 5 s after a press
 * brought it up goes as one "Screen stalled on loading" event (#8053), which
 * is what an alert can read.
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
 * When each recent page fetch started, kept by `MoveTimerHost`'s observer.
 * Kept here, not read back from `performance.getEntriesByType`: the
 * browser's buffer stops recording once full in a long session, where an
 * observer still hears every entry. The last 50 are plenty for one move.
 */
const pageFetchStarts: number[] = [];
let flushPageFetches: (() => void) | null = null;

/** Called by the host's observer for each page fetch it hears of. */
export function notePageFetch(startTime: number): void {
  pageFetchStarts.push(startTime);
  if (pageFetchStarts.length > 50) pageFetchStarts.shift();
}

/** The host's way to hand over entries its observer hasn't delivered yet. */
export function setPageFetchFlush(flush: (() => void) | null): void {
  flushPageFetches = flush;
}

/**
 * The page fetches a move waited on. A document load needs no count: it
 * starts the page, and this timer, over.
 */
function pageRequestsDuring(start: number, end: number): number {
  flushPageFetches?.();
  return pageFetchStarts.filter((at) => at >= start && at < end).length;
}

/** The one timer the new web look runs. */
export const webMoveTimer = createMoveTimer({
  now,
  onMove: send,
  pageRequestsDuring,
});

/**
 * A stalled screen, told to Sentry (#8053). A no-op where Sentry was never
 * set up (tests, CI).
 */
function stalled(stall: StallRecord): void {
  try {
    const { message, ...context } = stallReport(stall);
    Sentry.captureMessage(message, { level: "error", ...context });
  } catch {
    // Reporting a slow screen never breaks it.
  }
}

const gate = createContentGate(
  {
    ...webMoveTimer,
    content(screen, options) {
      webMoveTimer.content(screen, options);
      if (typeof window !== "undefined") window.__frappScreen = screen;
    },
  },
  (run) =>
    typeof requestAnimationFrame === "undefined"
      ? setTimeout(run, 0)
      : requestAnimationFrame(() => run()),
  {
    now,
    later: (run, ms) => {
      const id = setTimeout(run, ms);
      return () => clearTimeout(id);
    },
    onStall: stalled,
    // A browser with no connection waits on every screen, and that wait is
    // not ours to report.
    skip: () => typeof navigator !== "undefined" && navigator.onLine === false,
  },
);

/** The tab was hidden: nobody is waiting on a screen now. */
export function contentAway(): void {
  gate.away();
}

/**
 * The marker every new-look screen carries (#7604): `screen` is its name, a
 * route template (`settings/members`, `chat/channel`), never an id or a name.
 * Its content is there once no skeleton shows (`useHoldContent`), so an
 * error or an empty state counts as there. `of` is the address it shows (the
 * page with its parameters): a new one re-arms it when the same screen shows
 * something else without remounting (another channel). It is never sent.
 * `unmarked` is `of` without the marks a page takes off its own address, which
 * re-arm nothing as they go.
 */
export function useContentReady(
  screen: string,
  of: string,
  unmarked = of,
): void {
  if (process.env.NODE_ENV !== "production" && !isMoveScreenName(screen)) {
    throw new Error(`useContentReady: "${screen}" is not a screen name`);
  }
  useEffect(() => {
    gate.arm(screen, of, unmarked);
  }, [screen, of, unmarked]);
}

/** How many skeletons show now. */
let skeletons = 0;

/** Whether what is on screen is still a skeleton, in any part of it. */
export const contentIsLoading = (): boolean => skeletons > 0;

/**
 * Held by the shared skeleton while it shows (#7604): a screen's content is
 * not there while any skeleton is. A layout effect, so a skeleton drawn in
 * the same commit as its screen's marker holds before the marker arms.
 */
export function useHoldContent(showing = true): void {
  useLayoutEffect(() => {
    if (!showing) return;
    const release = gate.hold();
    skeletons += 1;
    return () => {
      skeletons -= 1;
      release();
    };
  }, [showing]);
}

/**
 * `useHoldContent` for a loading shape that is not the shared `Skeleton`
 * (a file's page, a card's placeholder row): drawn beside it while it shows.
 */
export function HoldContent(): null {
  useHoldContent();
  return null;
}
