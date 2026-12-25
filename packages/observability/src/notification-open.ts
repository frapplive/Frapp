// This package's types name no runtime; every one it runs on has these.
declare const setTimeout: (run: () => void, ms: number) => unknown;
declare const clearTimeout: (timer: unknown) => void;
declare const performance: { now(): number };

/**
 * A pressed notification, from the press to what it opened: one start and one
 * end, which the recorder tells as a `notification-opened` row and the phone,
 * for a chat's, as a span too (#8982).
 */

/**
 * - `shown`: the message was drawn.
 * - `unreachable`: the app said why it couldn't show it, as the chat does.
 * - `left`: the member moved on, or left the app, before either. A chat that
 *   isn't there anymore ends this way too.
 */
export type NotificationOpenOutcome = "shown" | "unreachable" | "left";

/** How a press ended. The last: another screen than it promised opened, or none. */
export type NotificationEnd = NotificationOpenOutcome | "wrong-screen";

/** A notification as it is pressed. */
export interface PressedNotification {
  /** Tells one press from another: the phone hears some twice. Never recorded. */
  id: string;
  /**
   * What it was sent as. `unknown` for one sent before notifications said, and
   * for a batch of different suggestions, which has no one category.
   */
  category: string;
  /** How the app was: not running, behind another one, or in front. */
  was: "closed" | "behind" | "open";
  /**
   * The screens that are what it promised, each with those under it (`event`
   * for `event/tab`). None: it names nothing it should have. Null: it promises
   * no screen, so none is the wrong one.
   */
  promises: readonly string[] | null;
  /** It is a quiet feature's, which its category or its screens may not say. */
  quiet?: boolean;
  /**
   * It is about one message. Its chat then says when that is drawn (`ended`):
   * a chat kept from the last visit has its content before the new message.
   */
  untilMessage?: boolean;
  /** Told how it ended and after how long: the phone's span of it. */
  onEnd?: (how: NotificationEnd, ms: number) => void;
}

/** What the app says of a press after it. */
export interface NotificationPress {
  /** The member was sent to its screen: the next to show its content is what it opened. */
  went: () => void;
  /** Nothing opens for it, so the screen in front is what they got. */
  stayed: () => void;
  /** Its chat drew the message, or said why it can't. Or it was let go. */
  ended: (how: NotificationOpenOutcome) => void;
}

/** An old address shows a screen on its way to another. */
const MOVES_ON_WITHIN_MS = 1_000;
/** A page can take seconds to come over a slow connection. After this, none does. */
const OPENS_WITHIN_MS = 10_000;

/**
 * What stands before the app, by the first word of its name. In a
 * notification's way it is no wrong screen: there is something to do first.
 */
const BEFORE_APP: ReadonlySet<string> = new Set([
  "sign-in",
  "terms",
  "join",
  "found",
  "welcome",
  "choose-chapter",
  "no-access",
]);
const isBeforeApp = (screen = ""): boolean =>
  BEFORE_APP.has(screen.split("/")[0] ?? "");

/**
 * Follows one press at a time. The recorder tells it which screen comes up and
 * shows its content, and `onEnd` hears once how each press ended.
 */
export function createNotificationWatch(
  onEnd: (
    pressed: PressedNotification,
    how: NotificationEnd,
    ms: number,
  ) => void,
) {
  let open: {
    pressed: PressedNotification;
    press: NotificationPress;
    since: number;
    /** When the member was sent to its screen. */
    wentAt?: number;
    /** Whether a screen came up since. */
    opened?: boolean;
    /** When one it doesn't promise showed its content, and may still move on. */
    wrongAt?: number;
    judging?: unknown;
  } | null = null;

  const end = (how: NotificationEnd, at = performance.now()): void => {
    if (!open) return;
    const { pressed, since, judging } = open;
    clearTimeout(judging);
    open = null;
    onEnd(pressed, how, at - since);
  };
  /** The member moved on, perhaps because it was the wrong screen. */
  const leave = (): void =>
    open?.wrongAt === undefined
      ? end("left")
      : end("wrong-screen", open.wrongAt);
  const promised = (screen: string | undefined): boolean =>
    !open?.pressed.promises ||
    open.pressed.promises.some(
      (each) => screen === each || screen?.startsWith(`${each}/`),
    );

  return {
    /** The one whose end isn't known yet. */
    followed: (): PressedNotification | undefined => open?.pressed,
    /** `screen` is the one in front, asked for when nothing opens. */
    pressed(
      pressed: PressedNotification,
      screen: () => string | undefined,
    ): NotificationPress {
      if (open?.pressed.id === pressed.id) return open.press;
      leave();
      /** Only while this is the press that is followed. */
      const mine =
        <A extends unknown[]>(step: (...args: A) => void) =>
        (...args: A) => {
          if (open?.press === press) step(...args);
        };
      const judge = () => end(promised(screen()) ? "shown" : "wrong-screen");
      const press: NotificationPress = {
        went: mine(() => {
          if (!open) return;
          if (isBeforeApp(screen())) return leave();
          open.wentAt = performance.now();
          // It may open nothing at all, and nobody would hear of that. A double
          // tap says so twice: a first timer let run would judge a later press.
          clearTimeout(open.judging);
          open.judging = setTimeout(judge, OPENS_WITHIN_MS);
        }),
        stayed: mine(judge),
        ended: mine((how) => (how === "left" ? leave() : end(how))),
      };
      open = { pressed, press, since: performance.now() };
      return press;
    },
    /**
     * A screen came up, `waitedMs` after a press inside the app, or 0 for none.
     * Answers with the notification that opened it, if one did.
     */
    screenOpened(
      screen: string,
      waitedMs: number,
    ): PressedNotification | undefined {
      if (open?.wentAt === undefined) return undefined;
      const byHand = waitedMs > 0 && performance.now() - waitedMs > open.wentAt;
      if (
        isBeforeApp(screen) ||
        (byHand && (open.wrongAt !== undefined || !promised(screen)))
      ) {
        leave();
        return undefined;
      }
      clearTimeout(open.judging);
      open.wrongAt = undefined;
      open.opened = true;
      return open.pressed;
    },
    /** And has its content. */
    screenShown(screen: string): void {
      if (!open?.opened) return;
      if (promised(screen)) {
        if (!open.pressed.untilMessage) end("shown");
        return;
      }
      clearTimeout(open.judging);
      open.wrongAt = performance.now();
      open.judging = setTimeout(leave, MOVES_ON_WITHIN_MS);
    },
    /** The app left the front. */
    left: leave,
    /** Another account signed in: it is not theirs to tell. */
    forget(): void {
      clearTimeout(open?.judging);
      open = null;
    },
  };
}

export interface NotificationOpenRecord {
  outcome: NotificationEnd;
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
    // Of the three words it has always had, the one for a message never reached.
    "notification_open.outcome":
      open.outcome === "wrong-screen" ? "unreachable" : open.outcome,
    "notification_open.wait_ms": open.waitMs,
    "notification_open.held_before": open.heldBefore,
    "notification_open.launched_app": open.launchedApp,
    "notification_open.in_thread": open.inThread,
  };
}
