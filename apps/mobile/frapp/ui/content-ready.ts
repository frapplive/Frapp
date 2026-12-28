import * as Sentry from "@sentry/react-native";
import { onlineManager } from "@tanstack/react-query";
import { useEffect } from "react";
import {
  MOVE_SPAN_OP,
  createContentGate,
  createMoveTimer,
  moveSpanAttributes,
  stallReport,
  type MoveRecord,
  type StallRecord,
} from "@repo/observability";
import { setContentGate, setKeyPress } from "@repo/ui/phone/hold-content";

/**
 * Click to content on the phone (#7604, `spec/behavior/observability.md`
 * § Speed budget), the web's twin (`apps/web/frapp/ui/content-ready.ts`): a
 * touch starts the timer (`touch-timing.tsx`), the route's marker
 * (`shell/move-timer.tsx`) and the shared skeleton (`@repo/ui/phone/hold-content`, in `Skeleton`) end it, and each
 * finished move goes to Sentry as one `ui.move` span. A screen still
 * loading 5 s after a touch brought it up goes as one "Screen stalled on
 * loading" event (#8053), which is what an alert can read.
 *
 * Beside the screen's own `ScreenReady` (time to full display and the launch
 * logo), which it doesn't replace: that one times a route's first frame to
 * its content, this one a touch to it, with the reads on the way.
 */

let lastMoves: MoveRecord[] = [];

/** The moves sent so far in this run, for the render tests' read counts. */
export function movesSent(): readonly MoveRecord[] {
  return lastMoves;
}

/** Forget the moves sent (tests). */
export function forgetMovesSent(): void {
  lastMoves = [];
}

function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function send(move: MoveRecord): void {
  lastMoves = [...lastMoves.slice(-199), move];
  const end = Date.now() / 1000;
  const span = Sentry.startInactiveSpan({
    name: `move to ${move.to}`,
    op: MOVE_SPAN_OP,
    forceTransaction: true,
    startTime: end - move.contentMs / 1000,
    attributes: moveSpanAttributes(move),
  });
  span.end(end);
}

/** The one timer the new phone look runs. */
export const phoneMoveTimer = createMoveTimer({ now, onMove: send });

function nextFrame(run: () => void): void {
  requestAnimationFrame(() => run());
}

/** A stalled screen, told to Sentry (#8053). */
function stalled(stall: StallRecord): void {
  try {
    const { message, ...context } = stallReport(stall);
    Sentry.captureMessage(message, { level: "error", ...context });
  } catch {
    // Reporting a slow screen never breaks it.
  }
}

const gate = createContentGate(phoneMoveTimer, nextFrame, {
  now,
  later: (run, ms) => {
    const id = setTimeout(run, ms);
    return () => clearTimeout(id);
  },
  onStall: stalled,
  // A phone with no connection waits on every screen, and that wait is not
  // ours to report.
  skip: () => !onlineManager.isOnline(),
});

// What is loading holds it, wherever on the screen it is drawn.
setContentGate(() => gate.hold());
setKeyPress(() => phoneMoveTimer.press());

/** The app went to the background: nobody is waiting on a screen now. */
export function contentAway(): void {
  gate.away();
}

/**
 * The app is covered but still up (#8162): iOS's `inactive`, for Control
 * Center, the notification shade, the app switcher or a system sheet. The
 * wait under it is paused, not dropped, since a member often pulls the
 * shade because the screen is stuck.
 */
export function contentCovered(): void {
  gate.covered();
}

/** The app is active again: a paused wait resumes. */
export function contentUncovered(): void {
  gate.uncovered();
}

/**
 * The route's marker, mounted once over every new-look screen
 * (`shell/move-timer.tsx`): `screen` is a route name (`moveScreenFor`),
 * `of` what re-arms it (the route with its parameters), never sent.
 * `unmarked` is `of` without the marks a screen takes off its own route, which
 * re-arm nothing as they go.
 */
export function useContentReady(
  screen: string,
  of: string,
  unmarked = of,
): void {
  useEffect(() => {
    gate.arm(screen, of, unmarked);
  }, [screen, of, unmarked]);
}
