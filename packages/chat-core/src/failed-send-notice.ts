import { toastLine } from "@repo/validation";
import { classifyChatError } from "./chat-client";

/**
 * How the composer says that a card, a forward or an edit didn't go (#8544):
 * once, in an error toast, with Try again only while it would still send the
 * same thing. Try again presses Send, so once something else waits in the
 * box, or the composer is gone, the button would act on the wrong message.
 *
 * Shared by the phone's and web's composers, which pass their own toast
 * calls. What a failure is about is the composer's target key
 * (`composerTargetKey`).
 */
export type FailedSendToasts = {
  /** Shows the error toast; returns its id. */
  show: (line: string, track: string, retry?: () => void) => number;
  /** Takes that toast down; whether it was still showing. */
  dismiss: (id: number) => boolean;
};

export type FailedSend = {
  /** The target key as Send was pressed. */
  of: string;
  line: string;
  track: string;
  /** Whether sending the same thing again can work. */
  retry: boolean;
};

export type FailedSendNotice = {
  fail: (failure: FailedSend) => void;
  /** What waits now: a failure about anything else comes down. */
  waiting: (key: string) => void;
  /** Sent again, or given up. */
  clear: () => void;
  /** The composer went away. */
  close: () => void;
};

export function failedSendNotice(
  toasts: FailedSendToasts,
  resend: () => void,
): FailedSendNotice {
  let now = "";
  let open = true;
  let showing: number | null = null;
  const clear = () => {
    if (showing !== null) toasts.dismiss(showing);
    showing = null;
  };
  return {
    fail: ({ of, line, track, retry }) => {
      // It still failed, so it is said, but there is nothing to press.
      if (!open || of !== now) {
        toasts.show(line, track);
        return;
      }
      showing = toasts.show(line, track, retry ? resend : undefined);
    },
    waiting: (key) => {
      if (key === now) return;
      now = key;
      clear();
    },
    clear,
    close: () => {
      open = false;
      clear();
    },
  };
}

/** What failed and why, and whether doing the same again can work. */
export type ActionFailure = { line: string; retry: boolean };

/**
 * Why an edit or a forward didn't go, from the error it rejected with, in
 * the words every chat write's failure is read in (`classifyChatError`).
 */
export function composerSendFailure(
  title: string,
  error: unknown,
): ActionFailure {
  return {
    line: toastLine(title, classifyChatError(error).message),
    retry: canSendAgain(error),
  };
}

/**
 * Whether what was refused could go through as it is: a lost answer, a busy
 * server, or a throttle once its minute is up; never a refusal the API meant
 * (#8279). A refusal with no cause was decided before anything went out
 * (signed out), so it would be refused again.
 */
export function canSendAgain(error: unknown): boolean {
  if (error === undefined) return false;
  const { terminal, status } = classifyChatError(error);
  return !terminal || status === 429;
}
