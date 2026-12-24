import { useEffect, useRef } from "react";
import * as Sentry from "@sentry/react-native";
import {
  NOTIFICATION_OPEN_SPAN_OP,
  notificationOpenSpanAttributes,
  type NotificationOpenOutcome,
} from "@repo/observability";
import { JUMP_HELD_COPY } from "@repo/chat-core/jump";
import type { JumpLanding, JumpNotice } from "@repo/hooks/message-jump";

/**
 * Times a tapped chat notification until its message is drawn, one Sentry
 * span per tap (`notification-open.ts` in `@repo/observability`, #8982). The
 * push runtime starts it as the app is handed the tap, the conversation the
 * tap opened ends it, and it ends as `left` when neither happens: another
 * tap, the conversation closed, the app put away.
 */

/** A tap being timed. The message only tells taps apart; it is never sent. */
interface TimedTap {
  messageId: string;
  /** When the app was handed the tap, by `Date.now()`. */
  tappedAt: number;
  heldBefore: boolean;
  launchedApp: boolean;
  /** The message is a reply inside a thread. */
  inThread: boolean;
}

let timing: TimedTap | null = null;

/** Starts timing a tap, unless its conversation is on screen already. */
export function startTapTiming(
  messageId: string,
  {
    launchedApp,
    inThread,
    onScreen = false,
  }: Pick<TimedTap, "launchedApp" | "inThread"> & { onScreen?: boolean },
): void {
  // The launch read and the listener can both hand over the same tap.
  if (timing?.messageId === messageId) return;
  endTapTiming("left");
  if (onScreen) return;
  timing = {
    messageId,
    tappedAt: Date.now(),
    heldBefore: false,
    launchedApp,
    inThread,
  };
}

/** Notes that the phone already held the message as its tap was let through. */
export function noteTapHeldBefore(messageId: string): void {
  if (timing?.messageId === messageId) timing.heldBefore = true;
}

/** Ends the timing under way; with `messageId`, only when it is that one's. */
export function endTapTiming(
  outcome: NotificationOpenOutcome,
  messageId?: string,
): void {
  const tap = timing;
  if (!tap || (messageId !== undefined && messageId !== tap.messageId)) return;
  timing = null;
  const endedAt = Date.now();
  try {
    Sentry.startInactiveSpan({
      name: "open chat from notification",
      op: NOTIFICATION_OPEN_SPAN_OP,
      forceTransaction: true,
      startTime: tap.tappedAt / 1000,
      attributes: notificationOpenSpanAttributes({
        outcome,
        waitMs: endedAt - tap.tappedAt,
        heldBefore: tap.heldBefore,
        launchedApp: tap.launchedApp,
        inThread: tap.inThread,
      }),
    }).end(endedAt / 1000);
  } catch {
    // Recording a wait never adds to it.
  }
}

/**
 * Ends the timing with what the conversation did about the message its route
 * names. Waiting on the block list isn't an end: the message still opens once
 * the list is in.
 */
export function useTapTiming(
  named: string | null,
  jump: { landing: JumpLanding | null; notice: JumpNotice | null },
): void {
  const landed = jump.landing?.id ?? null;
  const { notice } = jump;
  const stopped =
    notice !== null && !notice.seeking && notice.line !== JUMP_HELD_COPY;
  // Kept once the route has dropped it: the notice comes after that.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (named) opened.current = named;
  }, [named]);
  useEffect(() => {
    if (landed) endTapTiming("shown", landed);
  }, [landed]);
  useEffect(() => {
    if (stopped && opened.current) {
      endTapTiming("unreachable", opened.current);
    }
  }, [stopped]);
}

/**
 * Ends the timing as `left` when the screen the tap opened closes first,
 * whether or not its conversation ever drew. Only the tap it opened for: one
 * for the same message that replaced the screen is timed on.
 */
export function useTapLeft(named: string | null): void {
  const opened = useRef<TimedTap | null>(null);
  useEffect(() => {
    if (named && timing?.messageId === named) opened.current = timing;
  }, [named]);
  useEffect(() => {
    const tap = opened;
    return () => {
      if (tap.current && tap.current === timing) endTapTiming("left");
    };
  }, []);
}
