import { useCallback, useEffect, useRef, useState } from "react";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { TOAST_RETRY_WORD } from "@repo/validation";

/**
 * What a toast is on both apps, and the rules both keep: which one shows,
 * when it comes down, and what is recorded. How it is drawn is each app's
 * `ui/toast.tsx`.
 */
export type ToastMessage = {
  /** What happened, in a few words. No full stop needed for one word. */
  line: string;
  /**
   * The name it is recorded under (#8313), when the line is built at runtime
   * (a member's name, a reason). Fixed wording needs none: the line is the
   * name (`press-name.ts`).
   */
  track?: string;
  /** The one action it offers, and what pressing it does. */
  action?: { label: string; track?: string; onAction: () => void };
  /**
   * An action that failed (#8544): the problem symbol, the line, Try again
   * where trying again can work, and an X. It stays until it is acted on or
   * closed, its caller takes it down (`useFailureToast`), or the second move
   * to another screen.
   */
  tone?: "error";
  /**
   * Stays until its Dismiss is pressed: for an outcome nobody could piece
   * together later ("Couldn't confirm the event was created"), which,
   * missed, gets the thing made twice.
   */
  lasting?: boolean;
};

export type ShownToast = ToastMessage & { id: number };

const toneOf = (message: ToastMessage) =>
  message.tone ?? (message.action ? "action" : "plain");

/**
 * The toasts of one app. One shows at a time and a new one replaces it,
 * except that an ordinary toast only covers an error: the error comes back
 * when the other leaves, since a failure stays until someone has answered it.
 */
export function createToastStore() {
  let ordinary: ShownToast | null = null;
  let error: ShownToast | null = null;
  let nextId = 1;
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of listeners) listener();
  };
  const current = () => ordinary ?? error;
  const find = (id: number) =>
    [ordinary, error].find((each) => each?.id === id) ?? null;
  const dismiss = (id?: number) => {
    if (id === undefined || ordinary?.id === id) ordinary = null;
    if (id === undefined || error?.id === id) error = null;
    changed();
  };
  return {
    current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Shows a toast, records it, and returns its id. */
    show(message: ToastMessage): number {
      captureUiEvent("toast-shown", {
        toast: message.track ?? message.line,
        tone: toneOf(message),
      });
      const shown = { ...message, id: nextId++ };
      if (message.tone === "error") {
        error = shown;
        ordinary = null;
      } else ordinary = shown;
      changed();
      return shown.id;
    },
    /**
     * Changes an error still up, its line or whether it offers its action,
     * without showing or recording it again.
     */
    revise(id: number, to: Pick<ToastMessage, "line" | "action">) {
      if (error?.id !== id) return;
      if (error.line === to.line && !error.action === !to.action) return;
      error = { ...error, line: to.line, action: to.action };
      changed();
    },
    /** Takes down one toast, or with no id every one. */
    dismiss,
    /** Its action or its X was pressed: recorded, and it comes down. */
    press(id: number, press: "action" | "dismiss") {
      const shown = find(id);
      if (!shown) return;
      captureUiEvent("toast-pressed", {
        toast: shown.track ?? shown.line,
        tone: toneOf(shown),
        press,
      });
      dismiss(id);
    },
  };
}

/**
 * Takes a toast that waits for an answer down on the second move to another
 * screen after it appeared (#6898), so its action never runs long after from
 * somewhere unrelated. The first is usually the move it was shown with
 * (delete, then back to the list), which happens in the same render as the
 * toast or just after: either way it is counted from the screen the toaster
 * last drew under before the toast.
 *
 * `waiting` is that toast's id, or null while none waits.
 */
export function useSecondMoveDismiss(
  waiting: number | null,
  path: string | null,
  dismiss: (id: number) => void,
): void {
  const lastPath = useRef(path);
  const watched = useRef<{
    id: number;
    path: string | null;
    moves: number;
  } | null>(null);
  useEffect(() => {
    const before = lastPath.current;
    lastPath.current = path;
    if (waiting === null) {
      watched.current = null;
      return;
    }
    let watch = watched.current;
    if (watch?.id !== waiting) {
      watch = { id: waiting, path: before, moves: 0 };
      watched.current = watch;
    }
    if (path === watch.path) return;
    watch.path = path;
    watch.moves += 1;
    if (watch.moves >= 2) dismiss(waiting);
  }, [waiting, path, dismiss]);
}

/** One app's toasts, for the pieces both apps say a failure with. */
export type ErrorToasts = Pick<
  ReturnType<typeof createToastStore>,
  "show" | "revise" | "dismiss"
>;

/** A failure, as an error toast says it. */
export type ToastedFailure = {
  line: string;
  /** The name it is recorded under: its line is built at runtime. */
  track: string;
  /**
   * Tries it again, where that can work now; without it there is no Try
   * again. It may come and go while the toast is up (the phone goes offline).
   */
  retry?: (() => void) | null;
};

/**
 * One failure's error toast: said once, revised in place as its words or its
 * Try again change, and taken down when it clears. Closed by the member, it
 * stays closed until it is said anew. Try again runs the newest `retry`.
 */
export function createFailureVoice(toasts: ErrorToasts) {
  let id: number | null = null;
  let latest: ToastedFailure | null = null;
  const messageOf = (failure: ToastedFailure): ToastMessage => ({
    tone: "error",
    line: failure.line,
    track: failure.track,
    ...(failure.retry
      ? {
          action: {
            label: TOAST_RETRY_WORD,
            track: "toast: try again",
            onAction: () => latest?.retry?.(),
          },
        }
      : {}),
  });
  const clear = () => {
    if (id !== null) toasts.dismiss(id);
    id = null;
    latest = null;
  };
  /** Says it, or keeps what was already said up to date. */
  const say = (failure: ToastedFailure) => {
    latest = failure;
    if (id === null) id = toasts.show(messageOf(failure));
    else toasts.revise(id, messageOf(failure));
  };
  /** Says it again, though the same failure was said and closed. */
  const sayAnew = (failure: ToastedFailure) => {
    clear();
    say(failure);
  };
  return { say, sayAnew, clear };
}

/**
 * Says a failure a screen holds while it lasts, and takes it down when it
 * clears or the screen goes. `key` is the failure's own object, so one tried
 * again that fails at once is new, and is said again.
 */
export function useFailureToast(
  toasts: ErrorToasts,
  failure: (ToastedFailure & { key: unknown }) | null,
): void {
  const [voice] = useState(() => createFailureVoice(toasts));
  const key = failure ? failure.key : null;
  useEffect(() => voice.clear, [voice, key]);
  useEffect(() => {
    if (failure) voice.say(failure);
  });
}

/**
 * Says how the last of something a screen sends went (a reply, a GIF, a new
 * conversation): a line where it failed, or `null` as it is tried again or
 * goes through, which takes the last failure down. It outlives the screen,
 * for a failure that lands after the member has left.
 */
export function useLastFailure(
  toasts: ErrorToasts,
  track: string,
): (line: string | null) => void {
  const [voice] = useState(() => createFailureVoice(toasts));
  return useCallback(
    (line) => (line ? voice.sayAnew({ line, track }) : voice.clear()),
    [voice, track],
  );
}
