/**
 * Auth-failure spike detection (#846): 20 failures from one origin within five
 * minutes. The exception filter decides which 401s count, and reports a trip
 * to Sentry, whose rule on `security_event: auth_failure_spike` emails the
 * owner (#863).
 *
 * The counter lives in memory, which limits it three ways:
 *
 *  1. **Per instance.** Two API instances each count half the failures, so it
 *     under-reports, never over-reports.
 *  2. **Lost on restart.** A deploy resets every window.
 *  3. **Evadable by origin churn.** The origin map is bounded (see
 *     `maxTrackedOrigins`), so an attacker who emits more distinct origins than
 *     the cap holds within one window evicts their own counter before it fills.
 *     An unbounded map would be the denial of service this exists to report, so
 *     that is the cost of counting in memory, not a bug. Pinned by a test.
 *
 * All three are acceptable for noticing a burst in progress, and none is for
 * anything that must be complete: do not grow this into an audit record.
 */

export interface AuthFailureSpikeOptions {
  /** Failures within the window that trip the alert. */
  threshold?: number;
  /** Sliding window width, milliseconds. */
  windowMs?: number;
  /** Silence after a trip, so one sustained attack emits once, not thousands. */
  cooldownMs?: number;
  /**
   * Hard cap on tracked origins. An attacker rotating origins would otherwise
   * grow this map without bound — the detector would become the denial of
   * service it exists to report.
   */
  maxTrackedOrigins?: number;
}

interface Hit {
  at: number;
  /** What the caller says this failure was (#3907): a 401 reason. */
  label: string;
}

interface OriginState {
  /** Failures inside the current window, ascending by `at`. */
  hits: Hit[];
  /** When the last alert fired, or 0. */
  alertedAt: number;
}

const DEFAULT_SPIKE_THRESHOLD = 20;
const DEFAULT_SPIKE_WINDOW_MS = 5 * 60_000;
const DEFAULT_SPIKE_COOLDOWN_MS = 15 * 60_000;
const DEFAULT_MAX_TRACKED_ORIGINS = 10_000;

export interface SpikeTrip {
  /** Failures counted in the window at the moment it tripped. */
  count: number;
  windowMs: number;
  threshold: number;
  /**
   * How many of `count` carried each label, so the report says which failure
   * tripped it (#3907). Callers keep the label set small and fixed: it is
   * stored per hit, and it is reported verbatim.
   */
  labels: Readonly<Record<string, number>>;
}

/**
 * The label a failure carries when the caller names no reason: for the filter,
 * a 401 the auth guard didn't raise. The one name for "no reason", which the
 * spec documents.
 */
const UNATTRIBUTED = 'other';

export class AuthFailureSpikeDetector {
  private readonly threshold: number;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly maxTrackedOrigins: number;
  private readonly origins = new Map<string, OriginState>();

  constructor(options: AuthFailureSpikeOptions = {}) {
    this.threshold = options.threshold ?? DEFAULT_SPIKE_THRESHOLD;
    this.windowMs = options.windowMs ?? DEFAULT_SPIKE_WINDOW_MS;
    this.cooldownMs = options.cooldownMs ?? DEFAULT_SPIKE_COOLDOWN_MS;
    this.maxTrackedOrigins =
      options.maxTrackedOrigins ?? DEFAULT_MAX_TRACKED_ORIGINS;
  }

  /**
   * Record one auth failure for `originKey`.
   *
   * Returns a {@link SpikeTrip} on the request that crosses the threshold, and
   * `null` otherwise — including for every failure during the cooldown that
   * follows a trip. Callers treat a non-null return as "emit the alert now".
   *
   * `now` is injected rather than read from the clock so the window arithmetic
   * is testable without timer mocking. `label` names the kind of failure; a
   * trip counts its window's hits per label.
   */
  record(
    originKey: string,
    now: number = Date.now(),
    label: string = UNATTRIBUTED,
  ): SpikeTrip | null {
    const state = this.origins.get(originKey) ?? { hits: [], alertedAt: 0 };

    const cutoff = now - this.windowMs;
    // Timestamps arrive ascending, so the survivors are always a suffix.
    const firstLive = state.hits.findIndex((hit) => hit.at > cutoff);
    state.hits = firstLive === -1 ? [] : state.hits.slice(firstLive);
    state.hits.push({ at: now, label });

    this.origins.delete(originKey);
    this.origins.set(originKey, state);
    this.evictIfNeeded(cutoff);

    if (state.hits.length < this.threshold) return null;
    if (state.alertedAt && now - state.alertedAt < this.cooldownMs) return null;

    state.alertedAt = now;
    // Start the next window clean: without this the window stays saturated for
    // its full width after a trip, and the cooldown would be the only thing
    // preventing a re-alert on the very next failure.
    const count = state.hits.length;
    const labels: Record<string, number> = {};
    for (const hit of state.hits) {
      labels[hit.label] = (labels[hit.label] ?? 0) + 1;
    }
    state.hits = [];
    return {
      count,
      windowMs: this.windowMs,
      threshold: this.threshold,
      labels,
    };
  }

  /** Tracked-origin count. Exposed for tests and diagnostics. */
  size(): number {
    return this.origins.size;
  }

  /**
   * Keep the map bounded. Drop origins with nothing left inside the window
   * first; if that is not enough, drop least-recently-touched entries — `Map`
   * iterates in insertion order and `record` re-inserts on every touch, so the
   * head of the iteration is the coldest.
   */
  private evictIfNeeded(cutoff: number): void {
    if (this.origins.size <= this.maxTrackedOrigins) return;

    for (const [key, state] of this.origins) {
      const newest = state.hits[state.hits.length - 1];
      if (newest === undefined || newest.at <= cutoff) {
        this.origins.delete(key);
      }
    }

    while (this.origins.size > this.maxTrackedOrigins) {
      const coldest = this.origins.keys().next();
      if (coldest.done) break;
      this.origins.delete(coldest.value);
    }
  }
}
