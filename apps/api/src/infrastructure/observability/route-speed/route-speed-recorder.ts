import { httpStatusClass } from '@repo/observability';
import {
  SPEED_BUCKETS,
  speedBucket,
  toSparse,
  type SparseCounts,
} from './speed-buckets';

/**
 * #7512's recorder: every request the API answers, counted by route and
 * minute, exactly and without sampling, with where its time went. Only these
 * totals ever leave the API (`console-speed-sender.ts`): route templates,
 * counts, times, and the calling app and version. Never a member, an
 * address, a concrete path or a body.
 */

/** What one finished request tells the recorder. */
export interface RequestSample {
  /** When it finished, epoch ms. */
  at: number;
  /** `GET /v1/chapters/:chapterId/events`, or `GET (unmatched)`. */
  route: string;
  status: number;
  /** From the first middleware to the response's end. */
  totalMs: number;
  /** The event loop's delay at arrival (`event-loop-wait.ts`), on top of `totalMs`. */
  waitMs: number;
  /** Middleware and guards: sign-in and permission checks. */
  checksMs: number;
  /** After the checks, the wall time with a database, Auth or Storage call in flight. */
  dbMs: number;
  /** After the checks, the rest: our own code. */
  codeMs: number;
  dbCalls: number;
  authCalls: number;
  storageCalls: number;
  otherCalls: number;
  heldHits: number;
  heldMisses: number;
  /** `web`, `desktop`, `mobile`, or `other`. */
  app: string;
  /** The app's version or build, or `''` when it sent none. */
  version: string;
  /** A browser tab that was hidden when it called. */
  hidden: boolean;
}

/** One route's minute, as sent. */
export interface RouteMinute {
  route: string;
  /** Answers by status class: 2xx, 3xx, 4xx, 5xx (a status that is no HTTP status counts as 5xx). */
  calls: [number, number, number, number];
  /** Every answer's time in `speed-buckets.ts`' buckets. */
  counts: SparseCounts;
  totalMs: number;
  waitMs: number;
  checksMs: number;
  dbMs: number;
  codeMs: number;
  dbCalls: number;
  authCalls: number;
  storageCalls: number;
  otherCalls: number;
  heldHits: number;
  heldMisses: number;
}

/** Calls to one route from one app and version in a minute. */
export interface CallerMinute {
  route: string;
  app: string;
  version: string;
  calls: number;
  hidden: number;
}

export interface MinuteReport {
  /** The minute's start, ISO. */
  at: string;
  /** This instance started in this minute. */
  cold: boolean;
  routes: RouteMinute[];
  callers: CallerMinute[];
}

/** The most routes and callers kept in one minute; the rest are counted under `(other)`. */
export const MOST_ROUTES = 300;
export const MOST_CALLERS = 200;
const OTHER = '(other)';
export const MINUTE_MS = 60_000;

interface RouteTotals {
  calls: [number, number, number, number];
  counts: Uint32Array;
  totalMs: number;
  waitMs: number;
  checksMs: number;
  dbMs: number;
  codeMs: number;
  dbCalls: number;
  authCalls: number;
  storageCalls: number;
  otherCalls: number;
  heldHits: number;
  heldMisses: number;
}

interface Minute {
  routes: Map<string, RouteTotals>;
  callers: Map<string, CallerMinute>;
}

/** The `calls` slot an answer counts in; a 1xx (never a final answer here) counts with the 2xx. */
const SLOT: Record<string, number> = { '3xx': 1, '4xx': 2, '5xx': 3 };
const classOf = (status: number) => {
  const slot = httpStatusClass(status);
  return slot === undefined ? 3 : (SLOT[slot] ?? 0);
};

const round = (ms: number) => Math.round(ms * 10) / 10;

export class RouteSpeedRecorder {
  private readonly minutes = new Map<number, Minute>();

  constructor(private readonly bootedAt: number = Date.now()) {}

  record(sample: RequestSample): void {
    const start = Math.floor(sample.at / MINUTE_MS) * MINUTE_MS;
    let minute = this.minutes.get(start);
    if (!minute) {
      minute = { routes: new Map(), callers: new Map() };
      this.minutes.set(start, minute);
    }
    const routeKey =
      minute.routes.has(sample.route) || minute.routes.size < MOST_ROUTES
        ? sample.route
        : OTHER;
    let totals = minute.routes.get(routeKey);
    if (!totals) {
      totals = {
        calls: [0, 0, 0, 0],
        counts: new Uint32Array(SPEED_BUCKETS),
        totalMs: 0,
        waitMs: 0,
        checksMs: 0,
        dbMs: 0,
        codeMs: 0,
        dbCalls: 0,
        authCalls: 0,
        storageCalls: 0,
        otherCalls: 0,
        heldHits: 0,
        heldMisses: 0,
      };
      minute.routes.set(routeKey, totals);
    }
    totals.calls[classOf(sample.status)] += 1;
    totals.counts[speedBucket(sample.totalMs)] += 1;
    totals.totalMs += sample.totalMs;
    totals.waitMs += sample.waitMs;
    totals.checksMs += sample.checksMs;
    totals.dbMs += sample.dbMs;
    totals.codeMs += sample.codeMs;
    totals.dbCalls += sample.dbCalls;
    totals.authCalls += sample.authCalls;
    totals.storageCalls += sample.storageCalls;
    totals.otherCalls += sample.otherCalls;
    totals.heldHits += sample.heldHits;
    totals.heldMisses += sample.heldMisses;

    const callerKey = `${routeKey}\n${sample.app}\n${sample.version}`;
    let caller = minute.callers.get(callerKey);
    if (!caller) {
      const kept = minute.callers.size < MOST_CALLERS;
      const key = kept ? callerKey : `${OTHER}\n${OTHER}\n`;
      caller = minute.callers.get(key);
      if (!caller) {
        caller = kept
          ? {
              route: routeKey,
              app: sample.app,
              version: sample.version,
              calls: 0,
              hidden: 0,
            }
          : { route: OTHER, app: OTHER, version: '', calls: 0, hidden: 0 };
        minute.callers.set(key, caller);
      }
    }
    caller.calls += 1;
    if (sample.hidden) caller.hidden += 1;
  }

  /**
   * Takes every minute that ended at or before `now` out of the recorder, or
   * every minute held when `all` is set (the instance is stopping).
   */
  take(now: number, all = false): MinuteReport[] {
    const current = Math.floor(now / MINUTE_MS) * MINUTE_MS;
    const taken: MinuteReport[] = [];
    for (const [start, minute] of [...this.minutes].sort(
      (a, b) => a[0] - b[0],
    )) {
      if (!all && start >= current) continue;
      this.minutes.delete(start);
      taken.push({
        at: new Date(start).toISOString(),
        cold: this.bootedAt >= start && this.bootedAt < start + MINUTE_MS,
        routes: [...minute.routes].map(([route, t]) => ({
          route,
          calls: [...t.calls],
          counts: toSparse(t.counts),
          totalMs: round(t.totalMs),
          waitMs: round(t.waitMs),
          checksMs: round(t.checksMs),
          dbMs: round(t.dbMs),
          codeMs: round(t.codeMs),
          dbCalls: t.dbCalls,
          authCalls: t.authCalls,
          storageCalls: t.storageCalls,
          otherCalls: t.otherCalls,
          heldHits: t.heldHits,
          heldMisses: t.heldMisses,
        })),
        callers: [...minute.callers.values()].map((c) => ({ ...c })),
      });
    }
    return taken;
  }
}
