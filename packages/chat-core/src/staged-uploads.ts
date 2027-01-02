import type { NetworkState, OutboxAttachment } from "./adapters";
import { nextUploadProgress } from "./attachments";
import { countsAsUnsaved } from "./unsaved-work";
import { wentOffline, whenOnline } from "./when-online";
import type {
  FailedUploadsNotice,
  RefusedUpload,
} from "./failed-uploads-notice";

/**
 * A photo, video or file waiting in the message box for the next send
 * (#8179), or in a message already sent that waits for it (#9543). It goes up
 * as soon as it is picked, and a message never leaves before what it carries.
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
export type NewStagedUpload<Own> = Own &
  Run<Own> & {
    /**
     * How it ended already, for a file brought back after a restart: it waits
     * as that, and goes up only on a Try again.
     */
    ended?: StagedUploadResult;
  };

/** Hears which conversation's files changed; `null` when all were dropped. */
type Listener = (scope: string | null) => void;

type Job<Own> = Run<Own> & {
  /** Where its row waits: its box, and then the message it was sent in. */
  scope: string;
  /** The conversation it was picked in, whose slots it takes throughout. */
  lane: string;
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

/** What an upload's end makes of its row. */
function endedAs(result: StagedUploadResult): Omit<StagedUpload, "key"> {
  if (result.status === "attached") {
    return {
      status: "ready",
      progress: 1,
      attachment: result.attachment,
      reason: null,
      retryable: false,
    };
  }
  return {
    ...FRESH,
    status: "failed",
    reason: result.status === "refused" ? result.reason : null,
    retryable: result.status === "cancelled" || result.retryable,
  };
}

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
  net,
  release,
}: {
  /**
   * How many go up at once in each conversation, not across them: uploads
   * stalled in one the member left can't hold up the one now open.
   */
  atOnce?: number;
  /**
   * With it, an upload waits for the connection, and one that lost it goes
   * again by itself. Without, either one fails.
   */
  net?: NetworkState;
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

  let held = false;
  /** Starts every conversation's uploads once the device is online again. */
  const startWhenOnline = (from: NetworkState): void => {
    if (held) return;
    held = true;
    void whenOnline(from).then(() => {
      held = false;
      for (const lane of [...queue.keys()]) pump(lane);
    });
  };
  const pump = (lane: string): void => {
    const next = queue.get(lane) ?? [];
    if (next.length > 0 && net?.isOffline()) {
      startWhenOnline(net);
      return;
    }
    while ((running.get(lane) ?? 0) < atOnce && next.length > 0) {
      next.shift()!();
    }
    if (next.length === 0) queue.delete(lane);
  };
  /** Takes one of the conversation's slots; the answer gives it back, once. */
  const takeSlot = (lane: string): (() => void) => {
    let taken = true;
    running.set(lane, (running.get(lane) ?? 0) + 1);
    return () => {
      if (!taken) return;
      taken = false;
      const left = (running.get(lane) ?? 1) - 1;
      if (left > 0) running.set(lane, left);
      else running.delete(lane);
      pump(lane);
    };
  };

  /** Queues one attempt. A job replaced or dropped meanwhile is skipped. */
  const start = (key: string, job: Job<Own>): void => {
    jobs.set(key, job);
    const { lane } = job;
    const current = () => jobs.get(key) === job;
    const attempt = () => {
      if (!current()) return;
      const freeSlot = takeSlot(lane);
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
            patch(job.scope, key, { progress: now });
          },
          controller.signal,
          (now) => {
            if (current()) patch(job.scope, key, now);
          },
        )
        .then(async (result) => {
          if (!current()) return;
          const row = endedAs(result);
          if (row.retryable && net && (await wentOffline(net))) {
            if (current()) again(key, job);
            return;
          }
          if (!current()) return;
          if (row.attachment) jobs.delete(key);
          patch(job.scope, key, row);
        })
        .finally(freeSlot);
    };
    queue.set(lane, [...(queue.get(lane) ?? []), attempt]);
    pump(lane);
  };
  /** Starts one over, as a job of its own: what the last one answers is late. */
  const again = (
    key: string,
    { scope, lane, upload, cancel }: Job<Own>,
  ): void => {
    patch(scope, key, FRESH);
    start(key, { scope, lane, upload, cancel });
  };
  /** Tries one that didn't upload again, wherever the member now is. */
  const retry = (key: string): void => {
    const job = jobs.get(key);
    const row = job && rowsIn(job.scope).find((one) => one.key === key);
    if (job && row?.status === "failed") again(key, job);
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
    /** Everything waiting anywhere, of every scope, or of those `of` keeps. */
    all: (of: (scope: string) => boolean = () => true): Row[] =>
      [...waiting].flatMap(([scope, rows]) => (of(scope) ? rows : [])),
    era: (): number => era,

    /**
     * Stages what was picked and starts it going up. `since` is the era the
     * composer drew under: a pick that lands after everything was dropped (its
     * member signed out while the library was still copying) is let go. Answers
     * the keys of what it took, in order.
     */
    stage: (
      scope: string | null,
      picked: readonly NewStagedUpload<Own>[],
      since: number = era,
      /** The conversation it is in, when it waits in a message already sent. */
      lane: string = scope ?? "",
    ): string[] => {
      if (!scope || since !== era) {
        for (const each of picked) each.cancel?.();
        return [];
      }
      if (picked.length === 0) return [];
      const added = picked.map(({ upload, cancel, ended, ...own }) => ({
        row: {
          ...own,
          ...(ended ? endedAs(ended) : FRESH),
          key: `staged-${++keySeq}`,
        } as unknown as Row,
        job: { upload, cancel, scope, lane } as Job<Own>,
      }));
      change(scope, (now) => [...now, ...added.map(({ row }) => row)]);
      for (const { row, job } of added) {
        if (row.status === "uploading") start(row.key, job);
        else if (row.status === "failed") jobs.set(row.key, job);
      }
      return added.map(({ row }) => row.key);
    },

    /** Adds what draws a file, once it is known, wherever the file is now. */
    draw: (key: string, now: Partial<Own>): void => {
      for (const [scope, rows] of waiting) {
        if (rows.some((row) => row.key === key)) return patch(scope, key, now);
      }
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

    retry,

    /**
     * Moves everything waiting in one place to another, ahead of what is
     * there, its uploads still going (#9543): a send takes its files along,
     * and a send that couldn't be kept gives them back. One that failed and
     * may go up on another try starts over.
     */
    move: (from: string, to: string): void => {
      const rows = rowsIn(from);
      if (rows.length === 0) return;
      for (const { key } of rows) {
        const job = jobs.get(key);
        if (job) job.scope = to;
      }
      waiting.set(to, [...rows, ...rowsIn(to)]);
      waiting.delete(from);
      emit(from);
      emit(to);
      for (const { key, retryable } of rows) if (retryable) retry(key);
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
