import { useEffect, useRef, useState } from "react";
import {
  uploadsFailure,
  type ActionFailure,
  type FailureReason,
} from "./action-failure";
import {
  createFailureVoice,
  useFailureToast,
  type ErrorToasts,
} from "./toast-store";

/** The photos or files waiting in one message box, as their toast needs them. */
export type WaitingUploads = {
  failed: readonly FailureReason[];
  /** Whether any is still going up. */
  uploading: boolean;
  noun: "photo" | "file";
  /** Tries every one that can be tried again. */
  retry: () => void;
};

/**
 * Says the uploads of one message box that failed, in one error toast (#8544):
 * once the last of a pick has landed or failed, never once each, and again
 * on a press on the grey Send they hold. An upload starting takes the last
 * word down, and its own result is said when it settles.
 */
export function createUploadsVoice(toasts: ErrorToasts) {
  const voice = createFailureVoice(toasts);
  let now: WaitingUploads | null = null;
  let state = "";
  const failure = () => {
    if (!now || now.failed.length === 0) return null;
    const { line, retry } = uploadsFailure(now.failed, now.noun);
    return {
      line,
      track: "composer: uploads failed",
      retry: retry ? () => now?.retry() : null,
    };
  };
  return {
    /** The uploads as they are now: called on every change of them. */
    sync(uploads: WaitingUploads) {
      const wasUploading = now?.uploading === true;
      const before = state;
      now = uploads;
      state = JSON.stringify([uploads.uploading, uploads.noun, uploads.failed]);
      // A ring filling is no news, and takes down nothing a press just said.
      if (state === before) return;
      const said = uploads.uploading ? null : failure();
      if (!said) voice.clear();
      else if (wasUploading) voice.sayAnew(said);
      else voice.say(said);
    },
    again() {
      const said = failure();
      if (said) voice.sayAnew(said);
    },
    stop() {
      now = null;
      state = "";
      voice.clear();
    },
  };
}

/** `createUploadsVoice` for a box whose uploads go with its screen (the phone's). */
export function useUploadsVoice(
  toasts: ErrorToasts,
  uploads: WaitingUploads,
): () => void {
  const [voice] = useState(() => createUploadsVoice(toasts));
  useEffect(() => voice.sync(uploads));
  useEffect(() => voice.stop, [voice]);
  return voice.again;
}

/**
 * Why the card, the forward or the edit waiting in a message box didn't go
 * (#8544), on both apps. It is about the one that was sent (`waiting`, its
 * key), so another in its place starts clean; one given up or left behind
 * while it was on its way is still said, with nothing here to try again.
 */
export function useWaitingFailure(
  toasts: ErrorToasts,
  waiting: string | null,
): {
  failed: (ActionFailure & { of: string }) | null;
  report: (of: string, failure: ActionFailure) => void;
  clear: () => void;
} {
  const [failed, setFailed] = useState<(ActionFailure & { of: string }) | null>(
    null,
  );
  if (failed && failed.of !== waiting) setFailed(null);
  const here = useRef<{ waiting: string | null } | null>(null);
  useEffect(() => {
    here.current = { waiting };
    return () => {
      here.current = null;
    };
  }, [waiting]);
  return {
    failed,
    report: (of, failure) => {
      if (here.current?.waiting === of) setFailed({ ...failure, of });
      else {
        toasts.show({
          tone: "error",
          line: failure.line,
          track: "composer: not sent",
        });
      }
    },
    clear: () => setFailed(null),
  };
}

/**
 * The toasts of what a message box couldn't send. Try again is a press on
 * Send as it stands, so words written since go too, and it is offered only
 * while Send would go (`ready`): never offline, where it would do nothing.
 */
export function useSendFailureToasts(
  toasts: ErrorToasts,
  {
    failed,
    queued = null,
    send,
    ready,
    message,
  }: {
    failed: ActionFailure | null;
    /** A message the outbox refused, back in the box (the phone's). */
    queued?: ActionFailure | null;
    send: () => void;
    ready: boolean;
    /** Send would send the message, not an edit, a forward or a card. */
    message: boolean;
  },
): void {
  useFailureToast(
    toasts,
    queued && {
      key: queued,
      line: queued.line,
      track: "composer: not queued",
      retry: queued.retry && ready && message ? send : null,
    },
  );
  useFailureToast(
    toasts,
    failed && {
      key: failed,
      line: failed.line,
      track: "composer: not sent",
      retry: failed.retry && ready ? send : null,
    },
  );
}
