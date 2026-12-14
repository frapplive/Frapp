import * as Sentry from "@sentry/react-native";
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
  type MoveRecord,
} from "@repo/observability";

/**
 * Click to content on the phone (#7604, `spec/behavior/observability.md`
 * § Speed budget), the web's twin (`apps/web/frapp/ui/content-ready.ts`): a
 * touch starts the timer (`shell/move-timer.tsx`), the route's marker and
 * the shared skeleton (`useHoldContent`, in `Skeleton`) end it, and each
 * finished move goes to Sentry as one `ui.move` span.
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

const gate = createContentGate(phoneMoveTimer, nextFrame);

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
