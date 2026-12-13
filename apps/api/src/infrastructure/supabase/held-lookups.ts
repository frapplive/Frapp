import { awaitShared, noteHeldLookup } from '../observability/request-trips';

/**
 * How long a read request may reuse the caller's request context
 * (`get_request_context`: user row, chapter gate fields, membership, roles)
 * that an earlier read on this instance fetched (#7465, Paul's ask). Five
 * seconds covers one app open's burst of reads and a channel switch or two,
 * while a removal or a role change still reaches every read well inside the
 * time a member takes to notice. Writes never reuse it.
 */
export const REQUEST_CONTEXT_HOLD_MS = 5_000;

/**
 * Lookups kept for a short time after they start, keyed, and shared by
 * everyone who asks inside that time: `InFlightLookups`' join, held
 * past the call's end for up to `holdMs` (#7465).
 *
 * Only a good answer is kept. `keep` decides what counts, and a rejected
 * call or an answer it refuses is forgotten as soon as it settles, so the
 * next caller reads again rather than inheriting a failure.
 *
 * Each entry is tagged with a scope (the chapter), so a write that changes
 * what the answer holds drops every entry for that scope at once
 * ({@link forget}). That drop is this instance's alone: another instance
 * keeps its own entries until `holdMs` passes, which is why `holdMs`, not
 * the drop, is the bound to state.
 *
 * Answers are shared by reference, so callers copy what they keep.
 */
export class HeldLookups<T> {
  private readonly entries = new Map<
    string,
    { call: Promise<T>; startedAt: number; scope: string }
  >();
  private readonly holdMs: number;
  private readonly now: () => number;
  private readonly counted: boolean;

  /**
   * `counted`: each lookup is counted as a held hit or miss for the speed
   * recorder (#7512). Only the request context's lookups are, so the
   * console's hit rate is that one's alone.
   */
  constructor(
    private readonly keep: (answer: T) => boolean,
    options: { holdMs?: number; now?: () => number; counted?: boolean } = {},
  ) {
    this.holdMs = options.holdMs ?? REQUEST_CONTEXT_HOLD_MS;
    this.now = options.now ?? (() => performance.now());
    this.counted = options.counted ?? false;
  }

  run(key: string, scope: string, load: () => PromiseLike<T>): Promise<T> {
    const now = this.now();
    const existing = this.entries.get(key);
    if (existing && now - existing.startedAt <= this.holdMs) {
      if (this.counted) noteHeldLookup(true);
      // A request that joins another's read waits on it too: its wait is
      // database time in its own split, not its own code (#7512).
      return awaitShared(existing.call);
    }
    if (this.counted) noteHeldLookup(false);
    this.sweep(now);

    const entry = { startedAt: now, scope } as {
      call: Promise<T>;
      startedAt: number;
      scope: string;
    };
    const drop = () => {
      // A newer call, or a `forget`, may have replaced it; leave that alone.
      if (this.entries.get(key) === entry) this.entries.delete(key);
    };
    entry.call = Promise.resolve().then(load);
    entry.call.then((answer) => {
      if (!this.keep(answer)) drop();
    }, drop);
    this.entries.set(key, entry);
    return entry.call;
  }

  /**
   * Drops every entry for `scope`, or every entry when no scope is given
   * (a write that can't name its chapter). A call already in flight still
   * answers the callers that joined it; the next caller reads again.
   */
  forget(scope?: string): void {
    if (scope === undefined) {
      this.entries.clear();
      return;
    }
    for (const [key, entry] of this.entries) {
      if (entry.scope === scope) this.entries.delete(key);
    }
  }

  /** Drops entries past their hold, so the map holds only live ones. */
  private sweep(now: number): void {
    for (const [key, entry] of this.entries) {
      if (now - entry.startedAt > this.holdMs) this.entries.delete(key);
    }
  }

  /** How many entries are held; for tests. */
  get size(): number {
    return this.entries.size;
  }
}
