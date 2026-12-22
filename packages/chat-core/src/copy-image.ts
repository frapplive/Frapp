/**
 * What Copy Image does around the copy itself (#8634), the same on web and
 * the phone: which press wins, what a member is told and what is recorded.
 * Each app brings its own write: `apps/web/frapp/ui/copy-image.ts` and
 * `apps/mobile/frapp/ui/copy-image.ts`.
 */

/**
 * The step a picture's copy failed at: its file couldn't be read, it
 * couldn't be made into a picture, the clipboard said no, or something
 * copied after it came first.
 */
export type CopyImageStep = "download" | "convert" | "refused" | "replaced";

/** A write that failed, and where. */
export class CopyImageError extends Error {
  constructor(readonly step: CopyImageStep) {
    super(`copy image: ${step}`);
  }
}

let latest = 0;

/**
 * Takes the clipboard for one copy; the answer says whether it is still the
 * latest. A picture takes a while to arrive, and must not land over
 * something the member copied since, so every copy the apps make takes a
 * turn, words and links included.
 */
export function takeClipboard(): () => boolean {
  const turn = (latest += 1);
  return () => turn === latest;
}

/** How long a copy may take before it says it is on its way. */
export const COPYING_NOTICE_MS = 600;

export type ImageCopyOutcome = {
  /** It is taking a while: a menu closed on the press, and nothing shows. */
  copying: () => void;
  copied: () => void;
  failed: () => void;
  /** For `copied` in `UI_EVENTS`. */
  record: (result: { ok: boolean; why?: CopyImageStep }) => void;
};

let running: {
  key: string;
  isLatest: () => boolean;
  done: Promise<void>;
} | null = null;

/**
 * Runs one picture's copy. `write` is called at once, inside the press, and
 * throws a {@link CopyImageError}; it checks `isLatest` just before the
 * picture reaches the clipboard. Pressing the same picture (`key`) again
 * while it is on its way joins that copy. A copy something newer replaced
 * says nothing: the newer one has its own words. Never rejects.
 */
export function runImageCopy(
  key: string,
  write: (isLatest: () => boolean) => Promise<void>,
  { copying, copied, failed, record }: ImageCopyOutcome,
): Promise<void> {
  if (running?.key === key && running.isLatest()) return running.done;
  const isLatest = takeClipboard();
  const slow = setTimeout(() => {
    if (isLatest()) copying();
  }, COPYING_NOTICE_MS);
  const done = write(isLatest)
    .then(
      () => {
        record({ ok: true });
        copied();
      },
      (error: unknown) => {
        const why = error instanceof CopyImageError ? error.step : "refused";
        record({ ok: false, why });
        if (isLatest()) failed();
      },
    )
    .finally(() => {
      clearTimeout(slow);
      if (running?.done === done) running = null;
    });
  running = { key, isLatest, done };
  return done;
}
