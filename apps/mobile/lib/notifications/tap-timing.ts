import { useEffect, useRef } from "react";
import * as Sentry from "@sentry/react-native";
import {
  NOTIFICATION_OPEN_SPAN_OP,
  notificationOpenSpanAttributes,
  type NotificationOpenRecord,
} from "@repo/observability";
import {
  getRecorder,
  type NotificationPress,
  type PressedNotification,
} from "@repo/observability/identified-posthog";
import { JUMP_HELD_COPY } from "@repo/chat-core/jump";
import type { JumpLanding, JumpNotice } from "@repo/hooks/message-jump";

/**
 * Times a tapped chat notification until its message is drawn (#8982). The
 * recorder keeps its start and its end (`notification-open.ts` in
 * `@repo/observability`), and tells both its row and, through here, one Sentry
 * span. The push runtime starts it as the app is handed the tap, and the
 * conversation the tap opened ends it. It ends as `left` when neither happens:
 * another tap, the conversation closed, the app put away.
 */

/** A tap its conversation ends. The ids only tell taps apart; neither is sent. */
interface FollowedTap {
  id: string;
  messageId: string;
  heldBefore: boolean;
  press?: NotificationPress;
}

let followed: FollowedTap | null = null;

/** Starts timing a tap about one message, unless it is being timed already. */
export function startTapTiming(
  id: string,
  tell: () => PressedNotification,
  { messageId, inThread }: { messageId: string; inThread: boolean },
): NotificationPress | undefined {
  // The launch read and the listener can both hand over the same tap.
  if (followed && followed.id === id) return followed.press;
  const tap: FollowedTap = { id, messageId, heldBefore: false };
  tap.press = getRecorder()?.notificationPressed(() => {
    const pressed = tell();
    return {
      ...pressed,
      untilMessage: true,
      onEnd: (outcome, ms) => {
        if (followed === tap) followed = null;
        sendSpan({
          outcome,
          waitMs: Math.round(ms),
          heldBefore: tap.heldBefore,
          launchedApp: pressed.was === "closed",
          inThread,
        });
      },
    };
  });
  followed = tap;
  return tap.press;
}

function sendSpan(open: NotificationOpenRecord): void {
  const endedAt = Date.now();
  try {
    Sentry.startInactiveSpan({
      name: "open chat from notification",
      op: NOTIFICATION_OPEN_SPAN_OP,
      forceTransaction: true,
      startTime: (endedAt - open.waitMs) / 1000,
      attributes: notificationOpenSpanAttributes(open),
    }).end(endedAt / 1000);
  } catch {
    // Recording a wait never adds to it.
  }
}

/** Notes that the phone already held the message as its tap was let through. */
export function noteTapHeldBefore(messageId: string): void {
  if (followed?.messageId === messageId) followed.heldBefore = true;
}

/** The tap that opened this screen at `named`, kept once the route drops the name. */
function useOpenedBy(named: string | null) {
  const opened = useRef<FollowedTap | null>(null);
  useEffect(() => {
    if (named && followed?.messageId === named) opened.current = followed;
  }, [named]);
  return opened;
}

/** How long a message its jump was called off for may still take to be drawn. */
const STILL_COMING_MS = 10_000;

/**
 * Ends the timing with what the conversation did about the message its route
 * names. Waiting on the block list isn't an end: the message still opens once
 * the list is in. Nor is a jump called off by a send, another jump or Dismiss:
 * the message may still come, and is shown once it is drawn.
 */
export function useTapTiming(
  named: string | null,
  jump: {
    landing: JumpLanding | null;
    notice: JumpNotice | null;
    sought: string | null;
  },
  drawnIds: ReadonlySet<string>,
): void {
  const { notice, sought } = jump;
  const landed = jump.landing?.id ?? null;
  const stopped =
    notice !== null && !notice.seeking && notice.line !== JUMP_HELD_COPY;
  const opened = useOpenedBy(named);
  useEffect(() => {
    const tap = opened.current;
    if (!tap) return;
    const calledOff = sought !== tap.messageId;
    if (calledOff ? drawnIds.has(tap.messageId) : landed)
      tap.press?.ended("shown");
    else if (stopped && !calledOff) tap.press?.ended("unreachable");
  }, [opened, landed, stopped, sought, drawnIds]);
  useEffect(() => {
    const tap = opened.current;
    if (!tap || tap !== followed || sought === tap.messageId) return;
    const timer = setTimeout(() => tap.press?.ended("left"), STILL_COMING_MS);
    return () => clearTimeout(timer);
  }, [opened, sought]);
}

/**
 * Ends the timing as `left` when the screen the tap opened closes first,
 * whether or not its conversation ever drew. Only the tap it opened for: one
 * for the same message that replaced the screen is timed on.
 */
export function useTapLeft(named: string | null): void {
  const opened = useOpenedBy(named);
  // Nothing, once it has ended.
  useEffect(() => () => opened.current?.press?.ended("left"), [opened]);
}
