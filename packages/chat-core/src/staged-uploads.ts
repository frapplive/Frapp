import type { OutboxAttachment } from "./adapters";
import { nextUploadProgress } from "./attachments";
import { countsAsUnsaved } from "./unsaved-work";
import type {
  FailedUploadsNotice,
  RefusedUpload,
} from "./failed-uploads-notice";

/**
 * A photo, video or file waiting in the message box for the next send
 * (#8179). It goes up as soon as it is picked, so Send only waits for what is
 * still on its way: a message never leaves before what it carries.
 */
export type StagedUpload = {
  key: string;
  status: "uploading" | "ready" | "failed";
  /** How much has gone up, from 0 to 1: the ring over it. */
  progress: number;
  /** The claim a send carries, once the bucket has the file. */
  attachment: OutboxAttachment | null;
  /** Why it failed, in a sentence, while it is `failed`. */
  reason: string | null;
  /** It failed, and trying again can work; false when it was refused (#8544). */
  retryable: boolean;
};

/** How an upload ended; `cancelled` reads as failed. */
export type StagedUploadResult =
  | { status: "attached"; attachment: OutboxAttachment }
  | { status: "refused"; reason: string; retryable: boolean }
  | { status: "cancelled" };

type Run<Own> = {
  /**
   * Never rejects. Tells `onProgress` how much has gone up as it goes, and
   * `draw` what it learned of the file on the way (a video's poster).
   * `signal` aborts when the file is removed or everything is dropped, which
   * stops its link's wait (#8530) and its PUT.
   */
  upload: (
    onProgress: (sent: number) => void,
    signal: AbortSignal,
    draw: (now: Partial<Own>) => void,
  ) => Promise<StagedUploadResult>;
  /** Called if it is dropped before it is in. */
  cancel?: () => void;
};

/**
 * Something just picked: what the app itself keeps of it (its name, its
 * preview), with the upload that turns it into a claim.
 */
export type NewStagedUpload<Own> = Own & Run<Own>;

/** Hears which conversation's files changed; `null` when all were dropped. */
type Listener = (scope: string | null) => void;

type Job<Own> = Run<Own> & {
  scope: string;
  /** Stops the running attempt and gives its slot back: set once it starts. */
  stop?: () => void;
};

const FRESH = {
  status: "uploading",
  progress: 0,
  attachment: null,
  reason: null,
  retryable: false,
} as const;

export type StagedUploads<Own> = ReturnType<typeof stagedUploads<Own>>;

/**
 * What waits in the message box, per conversation, for as long as the app
 * runs: one store for web and the phone (#8742), which each make their own.
 * Held outside React because leaving a conversation unmounts its screen: its
 * files are still there on the way back, beside the draft, and an upload
 * still on its way lands where it was started (#8182).
 *
 * A file is held as its preview's address and, once in, its claim; its upload
 * is let go as soon as it is in.
 */
export function stagedUploads<Own>({
  atOnce = Infinity,
  release,
}: {
  /**
   * How many go up at once in each conversation, not across them: uploads
   * stalled in one the member left can't hold up the one now open.
   */
  atOnce?: number;
  /** Lets go of what the app holds for a file that won't be back. */
  release?: (row: StagedUpload & Own) => void;
} = {}) {
  type Row = StagedUpload & Own;
  const NONE: Row[] = [];
  const waiting = new Map<string, Row[]>();
  /** The uploads not yet in: going up, waiting for a slot, or failed. */
  const jobs = new Map<string, Job<Own>>();
  /** Attempts waiting for a slot in their conversation, in the order picked. */
  const queue = new Map<string, (() => void)[]>();
  const running = new Map<string, number>();
  const listeners = new Set<Listener>();
  countsAsUnsaved(() => waiting.size > 0);
  let keySeq = 0;
  /** Bumped by a drop of everything, so a pick opened before it can't land after. */
  let era = 0;

  /** Tells every screen this conversation changed. */
  const emit = (scope: string | null): void => {
    for (const listener of [...listeners]) listener(scope);
  };
  const rowsIn = (scope: string | null): Row[] =>
    (scope && waiting.get(scope)) || NONE;
  const change = (scope: string, next: (rows: Row[]) => Row[]): void => {
    const rows = next(rowsIn(scope));
    if (rows.length === 0) waiting.delete(scope);
    else waiting.set(scope, rows);
    emit(scope);
  };
  const patch = (
    scope: string,
    key: string,
    now: Partial<StagedUpload> | Partial<Own>,
  ): void =>
    change(scope, (rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...now } : row)),
    );

  const pump = (scope: string): void => {
    const next = queue.get(scope) ?? [];
    while ((running.get(scope) ?? 0) < atOnce && next.length > 0) {
      next.shift()!();
    }
    if (next.length === 0) queue.delete(scope);
  };
  /** Takes one of the conversation's slots; the answer gives it back, once. */
  const takeSlot = (scope: string): (() => void) => {
    let held = true;
    running.set(scope, (running.get(scope) ?? 0) + 1);
    return () => {
      if (!held) return;
      held = false;
      const left = (running.get(scope) ?? 1) - 1;
      if (left > 0) running.set(scope, left);
      else running.delete(scope);
      pump(scope);
    };
  };

  /** Queues one attempt. A job replaced or dropped meanwhile is skipped. */
  const start = (key: string, job: Job<Own>): void => {
    jobs.set(key, job);
    const { scope } = job;
    const current = () => jobs.get(key) === job;
    const attempt = () => {
      if (!current()) return;
      const freeSlot = takeSlot(scope);
      const controller = new AbortController();
      job.stop = () => {
        controller.abort();
        freeSlot();
      };
      let shown = 0;
      void job
        .upload(
          (sent) => {
            if (!current()) return;
            const now = nextUploadProgress(shown, sent);
            if (now === null) return;
            shown = now;
            patch(scope, key, { progress: now });
          },
          controller.signal,
          (now) => {
            if (current()) patch(scope, key, now);
          },
        )
        .then((result) => {
          if (!current()) return;
          if (result.status === "attached") {
            jobs.delete(key);
            patch(scope, key, {
              status: "ready",
              progress: 1,
              attachment: result.attachment,
              reason: null,
              retryable: false,
            });
          } else {
            patch(scope, key, {
              status: "failed",
              reason: result.status === "refused" ? result.reason : null,
              retryable: result.status === "cancelled" || result.retryable,
            });
          }
        })
        .finally(freeSlot);
    };
    queue.set(scope, [...(queue.get(scope) ?? []), attempt]);
    pump(scope);
  };

  /**
   * Drops a job so a queued one never starts, and stops one on its way
   * (#8530, #8543). Its slot goes to the next at once: one that never answers
   * must not hold it for as long as the app runs.
   */
  const dropJob = (key: string): void => {
    const job = jobs.get(key);
    if (!job) return;
    jobs.delete(key);
    job.stop?.();
    job.cancel?.();
  };
  /** Lets go of files taken off their row that won't be put back. */
  const drop = (rows: readonly Row[]): void => {
    for (const row of rows) {
      dropJob(row.key);
      release?.(row);
    }
  };

  return {
    subscribe: (listener: Listener): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit,
    rowsIn,
    /** Everything waiting anywhere, of every conversation. */
    all: (): Row[] => [...waiting.values()].flat(),
    era: (): number => era,

    /**
     * Stages what was picked and starts it going up. `since` is the era the
     * composer drew under: a pick that lands after everything was dropped (its
     * member signed out while the library was still copying) is let go.
     */
    stage: (
      scope: string | null,
      picked: readonly NewStagedUpload<Own>[],
      since: number = era,
    ): void => {
      if (!scope || since !== era) {
        for (const each of picked) each.cancel?.();
        return;
      }
      if (picked.length === 0) return;
      const added = picked.map(({ upload, cancel, ...own }) => ({
        row: { ...own, ...FRESH, key: `staged-${++keySeq}` } as unknown as Row,
        run: { upload, cancel } as Run<Own>,
      }));
      change(scope, (now) => [...now, ...added.map(({ row }) => row)]);
      for (const { row, run } of added) start(row.key, { scope, ...run });
    },

    /** Takes files out of the message, wherever they wait, and stops them. */
    remove: (keys: readonly string[]): void => {
      for (const [scope, rows] of [...waiting]) {
        const gone = rows.filter(({ key }) => keys.includes(key));
        if (gone.length === 0) continue;
        drop(gone);
        change(scope, (now) => now.filter(({ key }) => !keys.includes(key)));
      }
    },

    /** Tries one that didn't upload again, wherever the member now is. */
    retry: (key: string): void => {
      const job = jobs.get(key);
      if (!job) return;
      const { scope, upload, cancel } = job;
      const row = rowsIn(scope).find((one) => one.key === key);
      if (row?.status !== "failed") return;
      patch(scope, key, FRESH);
      start(key, { scope, upload, cancel });
    },

    /**
     * Takes files off the row for a send that carries them, their previews
     * kept: `putBack` returns them, `drop` lets them go.
     */
    take: <Taken extends Row = Row>(
      scope: string | null,
      which?: (row: Row) => row is Taken,
    ): Taken[] => {
      const rows = rowsIn(scope);
      const taken = which ? rows.filter(which) : (rows as Taken[]);
      if (scope && taken.length > 0) {
        change(scope, () => (which ? rows.filter((row) => !which(row)) : []));
      }
      return taken;
    },
    /**
     * Puts back what a send took and couldn't queue, ahead of any picked
     * since. Not across a drop of everything: the member who sent them may be
     * gone.
     */
    putBack: (
      scope: string | null,
      taken: readonly Row[],
      since: number = era,
    ): void => {
      if (!scope || since !== era || taken.length === 0) return;
      change(scope, (rows) => [...taken, ...rows]);
    },
    drop,

    /** Lets go of everything waiting anywhere, and stops what is going up. */
    dropAll: (): void => {
      era += 1;
      const rows = [...waiting.values()].flat();
      waiting.clear();
      // First, so a slot freed below starts nothing.
      queue.clear();
      drop(rows);
      emit(null);
    },
  };
}

/** What of a file a notice names: whether it is a photo, and its name. */
export type StagedUploadNames<Own> = (
  row: StagedUpload & Own,
) => Pick<RefusedUpload, "photo" | "name">;

/**
 * Says what didn't upload among `rows`, once, through the app's notice
 * (#8544). One that can be tried again keeps its retry mark in its box. One
 * that was refused leaves its box, with why, since it would be refused the
 * same way.
 */
export function sayFailedUploads<Own>(
  uploads: Pick<StagedUploads<Own>, "remove">,
  rows: readonly (StagedUpload & Own)[],
  names: StagedUploadNames<Own>,
  notice: FailedUploadsNotice,
): void {
  const failed = rows.filter(({ status }) => status === "failed");
  const refused = failed.filter(({ retryable }) => !retryable);
  if (refused.length > 0) {
    // Off the row first, which is heard again without them.
    uploads.remove(refused.map(({ key }) => key));
    for (const row of refused) {
      notice.refused({ ...names(row), why: row.reason ?? "" });
    }
    return;
  }
  notice.update(
    failed.map((row) => ({ key: row.key, photo: names(row).photo })),
  );
}
