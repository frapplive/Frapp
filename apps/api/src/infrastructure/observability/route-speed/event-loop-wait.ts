import { monitorEventLoopDelay } from 'node:perf_hooks';

type LoopHistogram = ReturnType<typeof monitorEventLoopDelay>;

/**
 * How long a request that arrives now waits for the API's one CPU before
 * its first line runs (#7512): the event loop's delay over the last second.
 *
 * Node checks the loop every `RESOLUTION_MS`; a check that runs late was held
 * up by other work, and a request that arrived in that time waited too. The
 * figure is the last second's average lateness. It is an estimate for the
 * request, not a measurement of it, and it can't see a request Cloud Run held
 * before handing it to the container.
 */
export const RESOLUTION_MS = 10;
const WINDOW_MS = 1_000;

export class EventLoopWait {
  private histogram: LoopHistogram | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastMs = 0;

  start(): void {
    if (this.histogram) return;
    this.histogram = monitorEventLoopDelay({ resolution: RESOLUTION_MS });
    this.histogram.enable();
    this.timer = setInterval(() => this.roll(), WINDOW_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.histogram?.disable();
    this.histogram = null;
    this.timer = null;
  }

  /** The wait a request arriving now is given, in ms; 0 before `start`. */
  get currentMs(): number {
    return this.lastMs;
  }

  private roll(): void {
    const histogram = this.histogram;
    if (!histogram) return;
    // `mean` is NaN when no check ran in the window.
    const mean = histogram.mean / 1e6;
    this.lastMs = Number.isFinite(mean)
      ? Math.max(0, mean - RESOLUTION_MS)
      : this.lastMs;
    histogram.reset();
  }
}
