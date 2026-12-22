import { abortReason } from "@repo/api-sdk/abort";

/**
 * Reads that mount together ask together: every key asked for in the same
 * tick goes out in one request per `owner` (chunked at `max`), so a channel
 * that mentions fifteen tasks, or links fifteen events, sends one read and
 * not fifteen. Each reader still caches under its own key. The task chip
 * (`task-mentions.ts`) and the event and document pill (`record-mentions.ts`)
 * both read through it.
 *
 * A reader's `signal` (TanStack's) takes that reader out: its promise rejects
 * at once, and the shared request is aborted only once every reader waiting
 * on it has gone, so one unmounting pill never cancels the others' read. A
 * reader already gone by the time the batch runs is never counted, so a
 * chunk nobody waits on is not sent.
 */

interface Waiter<R> {
  resolve: (row: R | null) => void;
  reject: (error: unknown) => void;
  signal: AbortSignal | undefined;
}

interface Asked<T, R> {
  target: T;
  waiters: Waiter<R>[];
}

export function createTickBatcher<O extends object, T, R>(options: {
  /** The most one request names. */
  max: number;
  /** What a target is asked and answered by. */
  keyOf: (target: T) => string;
  /** One request for `targets`: each answer under its target's key. */
  read: (
    owner: O,
    targets: T[],
    signal: AbortSignal,
  ) => Promise<Map<string, R>>;
}): (
  owner: O,
  target: T,
  signal: AbortSignal | undefined,
) => Promise<R | null> {
  const pending = new Map<O, Map<string, Asked<T, R>>>();

  async function flush(owner: O): Promise<void> {
    const batch = pending.get(owner);
    pending.delete(owner);
    if (!batch) return;
    const keys = [...batch.keys()];
    for (let i = 0; i < keys.length; i += options.max) {
      const chunk = keys.slice(i, i + options.max);
      const controller = new AbortController();
      const waiters: Waiter<R>[] = [];
      for (const key of chunk) {
        for (const waiter of batch.get(key)?.waiters ?? []) {
          // Gone between asking and this tick: its `abort` already fired.
          if (waiter.signal?.aborted) waiter.reject(abortReason(waiter.signal));
          else waiters.push(waiter);
        }
      }
      if (waiters.length === 0) continue;
      let live = waiters.length;
      for (const waiter of waiters) {
        waiter.signal?.addEventListener(
          "abort",
          () => {
            waiter.reject(abortReason(waiter.signal));
            live -= 1;
            if (live === 0) controller.abort();
          },
          { once: true },
        );
      }
      try {
        const rows = await options.read(
          owner,
          chunk.map((key) => batch.get(key)!.target),
          controller.signal,
        );
        for (const key of chunk) {
          for (const waiter of batch.get(key)?.waiters ?? [])
            waiter.resolve(rows.get(key) ?? null);
        }
      } catch (error) {
        for (const waiter of waiters) waiter.reject(error);
      }
    }
  }

  return (owner, target, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(abortReason(signal));
        return;
      }
      let batch = pending.get(owner);
      if (!batch) {
        batch = new Map();
        pending.set(owner, batch);
        setTimeout(() => void flush(owner), 0);
      }
      const key = options.keyOf(target);
      const asked = batch.get(key) ?? { target, waiters: [] };
      asked.waiters.push({ resolve, reject, signal });
      batch.set(key, asked);
    });
}
