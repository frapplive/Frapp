import { useCallback, useEffect, useRef, useState } from "react";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import { toastLine } from "@repo/validation";
import { canTryAgain } from "./error-copy";
import { onDropAllKeptDrafts } from "./kept-drafts";
import { useMovePage, useStillHere } from "./still-here";

/** The two calls of a kit's toast that a failure line needs. */
export type FailureToasts = {
  errorToast: (message: {
    line: string;
    track?: string;
    retry?: () => void;
  }) => number;
  dismissToast: (id?: number) => boolean;
};

export type { ActionFailure };

/** `line`, with Try again when `error` is one that trying again can fix. */
export function actionFailure(error: unknown, line: string): ActionFailure {
  return { line, retry: canTryAgain(error) };
}

/**
 * How a failure is said once the form it was of has gone: the app's own error
 * toast. Nothing until an app's toasts load, which is before any form is
 * drawn.
 */
let late: FailureToasts | null = null;

export function sayLateFailuresWith(toasts: FailureToasts | null): void {
  late = toasts;
}

/** The last failure said late, by its toast, and what it was that isn't saved. */
let said: { track: string; what: unknown; toast: number } | null = null;

function takeDownLate(): void {
  if (said) late?.dismissToast(said.toast);
  said = null;
}

/**
 * Counts each sign-out, other account and other chapter. What was typed goes
 * with them, and Try again would send it to the chapter that is open now.
 */
let visit = 0;
onDropAllKeptDrafts(() => {
  visit += 1;
  takeDownLate();
});

/**
 * Why a form's save failed. A save goes on when its form has gone, so its
 * failure is the form's to say (`failure`, for `useFailureLine`) while it is
 * `here`, and is said under `track` wherever the member is once it isn't,
 * where Try again does `again`. In another chapter by then, it isn't said.
 *
 * `holds` is what the form saves: its kept draft, or that draft's name. A form
 * opened on what wasn't saved has a Save of its own, so it takes that toast
 * down, and no other form does.
 *
 * `movePage` runs what the save does to the window once it lands
 * (`useMovePage`).
 */
export function useSaveFailure<Failure extends ActionFailure = ActionFailure>(
  track: string,
  holds?: unknown,
) {
  const here = useStillHere();
  const movePage = useMovePage(here);
  const [openedIn] = useState(() => visit);
  const [failure, setFailure] = useState<Failure | null>(null);
  const takeDown = useCallback(() => {
    if (holds === undefined) return;
    if (said?.track === track && said.what === holds) takeDownLate();
  }, [track, holds]);
  useEffect(takeDown, [takeDown]);
  const clear = useCallback(() => {
    setFailure(null);
    takeDown();
  }, [takeDown]);
  return {
    failure,
    here,
    movePage,
    clear,
    /** `what` is what wasn't saved, where that isn't what the form opened on. */
    say: (next: Failure, again?: () => void, what: unknown = holds) => {
      if (here.current) setFailure(next);
      else if (late && openedIn === visit) {
        const toast = late.errorToast({
          line: next.line,
          track,
          retry: next.retry ? again : undefined,
        });
        said = { track, what, toast };
      }
    },
  };
}

/**
 * What went wrong with a form of one field: a server that refuses what was
 * typed says so beside the field (`error`), where it can be changed; anything
 * that trying again can fix is the action's own `failure`, for the toast.
 */
export function useFieldFailure() {
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  return {
    error,
    failure,
    /** What was typed can't be sent as it is. */
    refuse: setError,
    /** Why it failed: beside the field, or after `what` in the toast. */
    say: (cause: unknown, reason: string, what: string) => {
      if (canTryAgain(cause)) {
        setFailure({ line: toastLine(what, reason), retry: true });
      } else setError(reason);
    },
    clear: () => {
      setError(null);
      setFailure(null);
    },
  };
}

/**
 * How an app says what an action did, for a hook that says both: a quiet
 * toast once it is done, the error toast (#8544) when it `"failed"`.
 */
export type Tell = (
  line: string,
  outcome?: "failed",
  /** Does the same again, when trying again can fix it (`canTryAgain`). */
  again?: () => void,
) => void;

/** The same, as a whole notice: with at most one action, usually Undo. */
export type Notice = {
  line: string;
  failed?: boolean;
  /** On a failure trying again can fix (`canTryAgain`): does it again. */
  again?: () => void;
  action?: { label: string; onAction: () => void };
  /** Stays longer: its Undo is the way back from a real loss. */
  long?: boolean;
};

type SaysToast = (message: {
  line: string;
  /** What a screen reader hears in its place. */
  spoken?: string;
  track?: string;
  action?: Notice["action"];
  retry?: () => void;
  /** Stays until it is dismissed: missed, the outcome can't be pieced together. */
  lasting?: boolean;
  long?: boolean;
}) => unknown;

/**
 * An app's toasts (`@repo/ui`'s `toast`), for a hook that says what it did
 * itself: the plain one, and the two a failure line needs.
 */
export type SaysToasts = FailureToasts & { toast: SaysToast };

/** `Tell` and `Notice` said by an app's own toasts. */
export function tellWith({
  toast,
  errorToast,
}: {
  toast: SaysToast;
  errorToast: SaysToast;
}) {
  return {
    /** This app's `Tell`, recorded under `track`. */
    tellAs:
      (track: string): Tell =>
      (line, outcome, again) => {
        if (outcome === "failed") errorToast({ line, track, retry: again });
        else toast({ line, track });
      },
    /** The same for a whole notice, which may carry an Undo. */
    tellNoticeAs:
      (track: string) =>
      ({ failed, line, again, action, long }: Notice): void => {
        if (failed) errorToast({ line, track, retry: again });
        else toast({ line, track, action, long });
      },
  };
}

export type FailureLineOptions = {
  /** The name it is recorded under: its words are built at runtime. */
  track: string;
  /**
   * Does the same thing again, offered only for a failure that trying again
   * can fix (`actionFailure`), never for one given as words alone. It runs as
   * the screen stands when it is pressed.
   */
  retry?: () => void;
};

/**
 * Says what a screen's own state says failed, in an error toast (#8544),
 * where each screen once drew a red line in its layout. `failure` is what
 * failed and why, or `null` while nothing has.
 *
 * The toast comes down when the failure clears or the screen goes away, so a
 * Try again never runs for a form that has closed. A screen clears it
 * as it tries again; that is also what makes the same failure said twice be
 * heard twice.
 *
 * Shared by web's and the phone's `useFailureToast`, which pass their kit's
 * toast.
 */
export function useFailureLine(
  { errorToast, dismissToast }: FailureToasts,
  failure: ActionFailure | string | null | undefined,
  { track, retry }: FailureLineOptions,
): void {
  const again = useRef(retry);
  useEffect(() => {
    again.current = retry;
  });
  const line = typeof failure === "string" ? failure : failure?.line;
  const offersRetry =
    Boolean(retry) && typeof failure === "object" && failure?.retry === true;
  useEffect(() => {
    if (!line) return;
    const id = errorToast({
      line,
      track,
      retry: offersRetry ? () => again.current?.() : undefined,
    });
    return () => {
      dismissToast(id);
    };
  }, [line, track, offersRetry, errorToast, dismissToast]);
}
