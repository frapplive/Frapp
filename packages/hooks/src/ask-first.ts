import { useState } from "react";
import { errorCopy } from "./error-copy";

/**
 * The last target a dialog was opened on, kept while it closes, so its
 * title doesn't change as it fades out. Both apps' moderation forms use it
 * (`moderation-dialogs.tsx` on web, `moderation-sheets.tsx` on the phone).
 */
export function useHeld<T>(target: T | null): T | null {
  const [held, setHeld] = useState(target);
  if (target !== null && target !== held) setHeld(target);
  return target ?? held;
}

/**
 * One quick undo asked first (Lift timeout, Unmute, Unblock; #7529): the
 * write, then the dialog closes, then a toast says what happened or why it
 * didn't. Each app draws its own dialog around `pending` and `confirm`, and
 * says the line its own way (`say`, its toast with the title and why
 * joined).
 */
export function useAskFirst({
  run,
  done,
  failed,
  failedBody,
  onClose,
  say,
}: {
  run: () => Promise<unknown>;
  /** What the toast says once it went through. */
  done: string;
  /** The toast's title when it didn't. */
  failed: string;
  /** Why it didn't, where the words don't come from the error. */
  failedBody?: string;
  onClose: () => void;
  say: (title: string, why?: string) => void;
}) {
  const [pending, setPending] = useState(false);
  return {
    pending,
    /** Closes unless the write is out. */
    cancel: () => {
      if (!pending) onClose();
    },
    confirm: () => {
      setPending(true);
      run().then(
        () => {
          setPending(false);
          onClose();
          say(done);
        },
        (error: unknown) => {
          setPending(false);
          onClose();
          say(
            failed,
            failedBody ??
              errorCopy(error, failed, { serverWritesForMembers: true }),
          );
        },
      );
    },
  };
}
