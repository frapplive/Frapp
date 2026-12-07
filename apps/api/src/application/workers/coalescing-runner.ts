/**
 * What one pass tells {@link CoalescingRunner} about going again: `again`
 * means work is left over, so go again with these options even if nobody
 * asked (merged with any asks that came in meanwhile).
 */
export interface PassOutcome<O> {
  again?: O;
}

/**
 * "One run at a time, and run again if asked while one is running", for a
 * worker whose sweep can be started by both a timer and a wake (#7101).
 *
 * A call while no run is going starts one and resolves when it ends. A call
 * while one is going doesn't run alongside it: it leaves its options with
 * the running call and returns at once (`false`), and the running call makes
 * one more pass when its current one ends. That pass is needed because the
 * current one may have read the database before the caller's work was
 * written. Callers that collide are merged, never dropped: every ask that
 * lands during a pass goes into the next pass's options through `merge`, so
 * one caller's option (the link preview sweep's reap, a later clock) can't
 * be lost to another's.
 *
 * Nothing asked for is lost when a run ends early either. A pass that throws
 * leaves its own options, and the asks that came in during it, for the next
 * run's first pass; so does a run that stops at `maxPasses` with a pass
 * still owed.
 *
 * The pass is the one handed in by the call that started the run; a call
 * that joins contributes only its options. In-process only: the database
 * claims are what keep separate replicas apart.
 */
export class CoalescingRunner<O> {
  private running = false;
  private asked: { options: O } | null = null;
  private readonly merge: (waiting: O, arrived: O) => O;
  private readonly maxPasses: number;

  constructor(config: {
    /** Folds `arrived` into the options already waiting for the next pass. */
    merge: (waiting: O, arrived: O) => O;
    /** Most passes one run makes, the first included. Unbounded by default. */
    maxPasses?: number;
  }) {
    this.merge = config.merge;
    this.maxPasses = config.maxPasses ?? Number.POSITIVE_INFINITY;
  }

  /**
   * Runs `pass` with `options`, then again while asks come in or a pass
   * returns `again`, up to `maxPasses`. Resolves `true` once this call's run
   * has ended, or `false` at once when it joined a run already going. A
   * pass's error rejects the call that started the run and ends the run.
   */
  async run(
    options: O,
    pass: (options: O) => Promise<PassOutcome<O> | void>,
  ): Promise<boolean> {
    if (this.running) {
      this.ask(options);
      return false;
    }
    this.running = true;
    let next: { options: O } | null = this.take(options);
    try {
      for (let n = 0; next && n < this.maxPasses; n++) {
        const current = next;
        next = null;
        try {
          const outcome = await pass(current.options);
          next = this.take(outcome?.again);
        } catch (error) {
          // Owed to the next run, with whatever was asked meanwhile.
          this.ask(current.options);
          throw error;
        }
      }
      // Stopped at the cap with a pass still owed: the next run makes it.
      if (next) this.ask(next.options);
    } finally {
      this.running = false;
    }
    return true;
  }

  /** Whether a run is going; for tests. */
  get busy(): boolean {
    return this.running;
  }

  private ask(options: O): void {
    this.asked = this.asked
      ? { options: this.merge(this.asked.options, options) }
      : { options };
  }

  /** The next pass's options: `own` merged with the asks, which it clears. */
  private take(own: O | undefined): { options: O } | null {
    const asked = this.asked;
    this.asked = null;
    if (own === undefined) return asked;
    return asked
      ? { options: this.merge(asked.options, own) }
      : { options: own };
  }
}

/** A `merge` for a clock option: the later of the two times. */
export function laterDate(waiting: Date, arrived: Date): Date {
  return arrived.getTime() > waiting.getTime() ? arrived : waiting;
}
