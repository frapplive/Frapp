import { useEffect, useRef } from "react";
import { captureUiEvent } from "@repo/observability/identified-posthog";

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
   * closed, its caller takes it down (`useErrorToast`), or the second move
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
    /** Changes the words of a toast still up, without showing it again. */
    reword(id: number, line: string) {
      if (error?.id === id && error.line !== line) error = { ...error, line };
      else if (ordinary?.id === id && ordinary.line !== line) {
        ordinary = { ...ordinary, line };
      } else return;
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

/** A failure a screen holds, said in an error toast while it lasts. */
export type ToastedFailure = {
  /**
   * Changes when it is a new failure to say; the same one is said once. The
   * failure's own object does, so one tried again that fails at once is new.
   */
  key: unknown;
  line: string;
  /** The name it is recorded under: its line is built at runtime. */
  track: string;
  /** Tries it again, where that can work. */
  retry?: (() => void) | null;
};

/**
 * Says a failure in one error toast while it lasts: shown as it appears,
 * reworded in place as its line changes, and taken down when it clears or
 * its screen goes. One the member closed isn't said again until its `key`
 * changes. Try again runs the newest `retry`, so it sends what is on screen
 * now. Each app's `useErrorToast` is this over its own store.
 */
export function useFailureToast(
  store: Pick<
    ReturnType<typeof createToastStore>,
    "show" | "reword" | "dismiss"
  >,
  retryWord: string,
  failure: ToastedFailure | null,
): void {
  const latest = useRef(failure);
  const id = useRef<number | null>(null);
  useEffect(() => {
    latest.current = failure;
  });
  const key = failure ? failure.key : null;
  const line = failure?.line ?? "";
  useEffect(() => {
    const said = latest.current;
    if (key === null || !said) return;
    const shown = store.show({
      tone: "error",
      line: said.line,
      track: said.track,
      ...(said.retry
        ? {
            action: {
              label: retryWord,
              track: "toast: try again",
              onAction: () => latest.current?.retry?.(),
            },
          }
        : {}),
    });
    id.current = shown;
    return () => {
      id.current = null;
      store.dismiss(shown);
    };
  }, [store, retryWord, key]);
  useEffect(() => {
    if (id.current !== null) store.reword(id.current, line);
  }, [store, line]);
}
