import { COMPOSER_WORDS, toastLine } from "@repo/validation";

/**
 * How the composer says that photos or files in its box didn't upload
 * (Paul, 2026-12-21, #8544): in one error toast, never as a line over the
 * box.
 *
 * - One that can be tried again waits in the box with its own retry mark,
 *   and the toast counts those, with one Try again for all of them.
 * - One that was refused leaves the box, since the same file would be
 *   refused again; the toast says why.
 *
 * Only one toast shows at a time, so both are said in the same one. What it
 * said is dropped once the member closes it: the next failure says only
 * itself. When every waiting file is in or removed, its part goes by itself.
 *
 * Shared by the phone's and web's composers, which pass their own toast
 * calls.
 */
export type FailedUploadsToasts = {
  /** Shows the error toast; returns its id. */
  show: (line: string, retryAll?: () => void) => number;
  /** Takes that toast down; whether it was still showing. */
  dismiss: (id: number) => boolean;
};

/** A photo or file waiting in the box that didn't upload. */
export type FailedUpload = { key: string; photo: boolean };

/** One that was refused, and why, in a sentence. */
export type RefusedUpload = { name?: string; photo: boolean; why: string };

export type FailedUploadsNotice = {
  /** Called with everything that waits to be tried again, as it changes. */
  update: (failed: readonly FailedUpload[]) => void;
  refused: (upload: RefusedUpload) => void;
  /** The composer went away: its Try again would reach nothing. */
  close: () => void;
};

/** "A photo didn't upload", "2 files didn't upload" with a document among them. */
export function failedUploadsLine(
  uploads: readonly { photo: boolean }[],
): string {
  return uploads.every(({ photo }) => photo)
    ? COMPOSER_WORDS.photosFailed(uploads.length)
    : COMPOSER_WORDS.filesFailed(uploads.length);
}

/** Everything refused for one reason, said once. */
function refusedLines(refused: readonly RefusedUpload[]): string[] {
  const byReason = new Map<string, RefusedUpload[]>();
  for (const upload of refused) {
    byReason.set(upload.why, [...(byReason.get(upload.why) ?? []), upload]);
  }
  return [...byReason].map(([why, uploads]) => {
    const [first] = uploads;
    const what =
      uploads.length === 1 && first?.name
        ? COMPOSER_WORDS.uploadFailed(first.name)
        : failedUploadsLine(uploads);
    return toastLine(what, why);
  });
}

export function failedUploadsNotice(
  toasts: FailedUploadsToasts,
  retry: (key: string) => void,
): FailedUploadsNotice {
  let failed: readonly FailedUpload[] = [];
  let refused: RefusedUpload[] = [];
  /** The toast it last showed, which may have been closed since. */
  let id: number | null = null;
  /** Whether that toast counts the ones waiting to be tried again. */
  let counted = false;
  /** What waits by the end of a Try again, which retries them one by one. */
  let retrying: { left: readonly FailedUpload[] } | null = null;

  const retryAll = () => {
    const run = { left: failed };
    retrying = run;
    for (const { key } of failed) retry(key);
    retrying = null;
    update(run.left);
  };
  /** Takes the toast down; whether the member still had it. */
  const lift = () => {
    const showing = id !== null && toasts.dismiss(id);
    id = null;
    return showing;
  };
  const say = () => {
    const parts = refusedLines(refused);
    const counts = counted && failed.length > 0;
    if (counts) {
      parts.push(
        parts.length > 0
          ? COMPOSER_WORDS.moreFailed(failed.length)
          : failedUploadsLine(failed),
      );
    }
    if (parts.length === 0) return;
    id = toasts.show(parts.reduce(toastLine), counts ? retryAll : undefined);
  };

  const update = (next: readonly FailedUpload[]) => {
    if (retrying) {
      retrying.left = next;
      return;
    }
    const before = failed.length;
    failed = next;
    if (next.length === before) return;
    if (!lift()) {
      refused = [];
      counted = false;
    }
    if (next.length > before) counted = true;
    say();
  };

  return {
    update,
    refused: (upload) => {
      if (!lift()) {
        refused = [];
        counted = false;
      }
      refused = [...refused, upload];
      say();
    },
    close: () => {
      lift();
    },
  };
}
