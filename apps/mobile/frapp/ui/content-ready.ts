import * as Sentry from "@sentry/react-native";
import { onlineManager } from "@tanstack/react-query";
import { NavigationContext } from "expo-router/react-navigation";
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";
import {
  MOVE_SPAN_OP,
  createContentGate,
  createMoveTimer,
  moveSpanAttributes,
  stallReport,
  type MoveRecord,
  type StallRecord,
} from "@repo/observability";

/**
 * Click to content on the phone (#7604, `spec/behavior/observability.md`
 * § Speed budget), the web's twin (`apps/web/frapp/ui/content-ready.ts`): a
 * touch starts the timer (`shell/move-timer.tsx`), the route's marker and
 * the shared skeleton (`useHoldContent`, in `Skeleton`) end it, and each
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

/** The next frame, or the next turn where there are no frames (tests). */
export function nextFrame(run: () => void): void {
  if (typeof requestAnimationFrame === "undefined") setTimeout(run, 0);
  else requestAnimationFrame(() => run());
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
 */
export function useContentReady(screen: string, of: string): void {
  useEffect(() => {
    gate.arm(screen, of);
  }, [screen, of]);
}

/**
 * Held by the shared skeleton while it shows on the focused screen (#7604):
 * a screen left mounted under another (a channel under its thread) never
 * holds the one on top. A layout effect, so a skeleton drawn in the same
 * commit as the route's marker holds before the marker arms.
 */
export function useHoldContent(): void {
  const focused = useFocusedOrAlone();
  useLayoutEffect(() => (focused ? gate.hold() : undefined), [focused]);
}

/** Focused, or drawn outside any navigator (the launch's still screen). */
function useFocusedOrAlone(): boolean {
  const navigation = useContext(NavigationContext);
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!navigation) return () => undefined;
      const offFocus = navigation.addListener("focus", onChange);
      const offBlur = navigation.addListener("blur", onChange);
      return () => {
        offFocus();
        offBlur();
      };
    },
    [navigation],
  );
  return useSyncExternalStore(
    subscribe,
    () => navigation?.isFocused() ?? true,
    () => true,
  );
}

/** `useHoldContent` for a loading shape that is not the shared `Skeleton`. */
export function HoldContent(): null {
  useHoldContent();
  return null;
}
