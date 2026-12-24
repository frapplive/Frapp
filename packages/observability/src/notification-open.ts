/**
 * How long a chat, or a thread in one, opened from a notification keeps its member waiting for the
 * message they tapped (#8982), as one span. Click to content (`move-timer.ts`)
 * can't say it: it starts at a touch inside the app, and it ends when no
 * skeleton shows, which on a chat kept from the last visit is before the new
 * message is there.
 */

/**
 * - `shown`: the message was drawn.
 * - `unreachable`: the chat said why it couldn't show it.
 * - `left`: the member moved on, or left the app, before either. A chat that
 *   isn't there anymore ends this way too.
 */
export type NotificationOpenOutcome = "shown" | "unreachable" | "left";

export interface NotificationOpenRecord {
  outcome: NotificationOpenOutcome;
  /** From the app being handed the tap. */
  waitMs: number;
  /** The phone already held the message when the tap was let through. */
  heldBefore: boolean;
  /** The tap started the app. */
  launchedApp: boolean;
  /** The message is a reply inside a thread (#9003). */
  inThread: boolean;
}

export const NOTIFICATION_OPEN_SPAN_OP = "ui.notification_open";

/** The span's attributes: no member, chapter, channel or message id. */
export function notificationOpenSpanAttributes(
  open: NotificationOpenRecord,
): Record<string, string | number | boolean> {
  return {
    "notification_open.outcome": open.outcome,
    "notification_open.wait_ms": open.waitMs,
    "notification_open.held_before": open.heldBefore,
    "notification_open.launched_app": open.launchedApp,
    "notification_open.in_thread": open.inThread,
  };
}
