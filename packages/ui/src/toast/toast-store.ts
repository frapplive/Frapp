import { useSyncExternalStore } from "react";
import { sayLateFailuresWith, tellWith } from "@repo/hooks/use-failure-line";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { timing } from "@repo/theme/tokens";
import { ERROR_CARD_WORDS, TOAST_UNDO_WORD } from "@repo/validation";

/**
 * A toast: one solid floating line, for something that has just left the
 * screen ("Deleted", "Moved to Minutes"), with at most one action, usually
 * Undo. Web's stands at the foot of the window. The phone's comes down from
 * the top, since its foot is where the keyboard, the composer and the bar are
 * (Paul, 2026-12-15, #8045).
 *
 * It is never the only sign of a success the screen itself could show, and
 * never a stack: a new one replaces the one showing. It leaves by itself after
 * five seconds.
 *
 * Something the member did that failed is an error toast (`errorToast`, Paul,
 * 2026-12-21, #8544): the problem symbol in the bad color, one line saying
 * what failed and why, Try again only where trying again can work. It stays
 * until it is acted on or closed, or until the failure clears and its caller
 * takes it down (`dismissToast(id)`), and comes down on the second move to
 * another page. A thing still on screen that failed (a photo, a message) keeps
 * its own mark too. A page that couldn't load keeps its error card, and a
 * field check stays beside its field.
 */
export type ToastMessage = {
  /** What happened, in a few words. No full stop needed for one word. */
  line: string;
  /**
   * What a screen reader hears in place of the line, when more happened than
   * the line says: where a moved channel landed. For a toast with an action;
   * web reads any other out as it is drawn.
   */
  spoken?: string;
  /**
   * The name it is recorded under when it shows (#8313), when the line is
   * built at runtime (a member's name, a reason). Fixed wording needs none:
   * the line is the name (`press-name`).
   */
  track?: string;
  /** The one action it offers, and what pressing it does. */
  action?: { label: string; track?: string; onAction: () => void };
  /**
   * Stays until its Dismiss is pressed: for an outcome nobody could piece
   * together later ("Couldn't confirm the event was created"), which, missed,
   * gets the thing made twice.
   */
  lasting?: boolean;
  /**
   * Stays fifteen seconds, with a Dismiss: its Undo is the way back from a
   * real loss, such as a meeting's deleted minutes.
   */
  long?: boolean;
  /**
   * The phone: said on a screen before the app, and still news in the app
   * that opens over it, whose own `Toaster` goes on showing it.
   */
  intoApp?: boolean;
  /** Something the member did failed: see `errorToast`. */
  tone?: "error";
};

export type ShownToast = ToastMessage & { id: number };

let current: ShownToast | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

/** How long Ctrl+Z still reaches the newest Undo, on web. */
export const UNDO_KEY_MS = timing.undoKey;

/** The newest Undo offered, while Ctrl+Z may still run it. */
let lastUndo: { id: number; at: number; run: () => void } | null = null;

function publish(next: ShownToast | null) {
  current = next;
  for (const listener of listeners) listener();
}

/**
 * Shows a toast from anywhere in the new tree. Returns its id, for taking
 * down that one toast once what it says is over (`dismissToast`).
 */
export function toast(message: ToastMessage): number {
  captureUiEvent("toast-shown", {
    toast: message.track ?? message.line,
    tone: message.tone ?? (message.action ? "action" : "plain"),
  });
  const id = nextId++;
  const action = message.action;
  if (action?.label === TOAST_UNDO_WORD) {
    // Pressed or keyed, an Undo runs once.
    const once = () => {
      if (lastUndo?.id === id) lastUndo = null;
      action.onAction();
    };
    lastUndo = { id, at: Date.now(), run: once };
    publish({ ...message, id, action: { ...action, onAction: once } });
    return id;
  }
  // A newer toast says something else happened since: Ctrl+Z no longer
  // reaches back past it to an Undo no longer on screen.
  lastUndo = null;
  publish({ ...message, id });
  return id;
}

/**
 * Says that something the member did failed: one line, what then why
 * (`toastLine`), with Try again when `retry` is given, which only a failure
 * that trying again can fix should be. Returns its id, so the caller can
 * take it down once the failure clears by itself.
 */
export function errorToast(message: {
  line: string;
  track?: string;
  retry?: () => void;
  /** Stays through any number of moves: it holds words kept nowhere else. */
  lasting?: boolean;
  intoApp?: boolean;
}): number {
  return toast({
    line: message.line,
    track: message.track,
    tone: "error",
    lasting: message.lasting,
    intoApp: message.intoApp,
    action: message.retry
      ? {
          label: ERROR_CARD_WORDS.retry,
          track: `${message.track ?? message.line}: try again`,
          onAction: message.retry,
        }
      : undefined,
  });
}

/**
 * How a shared hook says that something is done or that it failed
 * (`tellWith`): a plain toast, or the error toast.
 */
export const { tellAs, tellNoticeAs } = tellWith({ toast, errorToast });

/**
 * Takes the showing toast down (a test, or the thing it was about is back).
 * With an id, only that toast: one that has since been replaced stays.
 * Whether it took one down.
 */
export function dismissToast(id?: number): boolean {
  if (id !== undefined && current?.id !== id) return false;
  publish(null);
  return true;
}

/**
 * Runs the newest Undo, if one was offered in the last `UNDO_KEY_MS` and
 * hasn't run. Whether it ran: the key's default is left alone when not.
 */
export function runLastUndo(now: number = Date.now()): boolean {
  const undo = lastUndo;
  if (!undo || now - undo.at > UNDO_KEY_MS) return false;
  lastUndo = null;
  // Its toast, if it still shows, is about something now taken back.
  if (current?.id === undo.id) publish(null);
  undo.run();
  return true;
}

/** Forgets the Undo Ctrl+Z would run (a test's clean slate). */
export function forgetLastUndo(): void {
  lastUndo = null;
}

/**
 * Takes down the error toast said under `track` (its line, when it has none),
 * if that is what shows: the member does the same thing again, or it has gone
 * through with nothing to say, so what failed is over.
 */
export function clearFailure(track: string): void {
  if (current?.tone !== "error") return;
  if ((current.track ?? current.line) === track) publish(null);
}

// A save that fails once its form has gone is said by these.
sayLateFailuresWith({ errorToast, clearFailure });

/** The screens before the app go away: only what was said for the app stays. */
export function keepForApp(): void {
  publish(current?.intoApp ? { ...current, intoApp: false } : null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The one that shows, for the `Toaster` that draws it. */
export const useShownToast = (): ShownToast | null =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
