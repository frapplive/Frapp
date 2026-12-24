import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { NextFunction, Request, Response } from 'express';
import {
  isQuietRequest,
  QUIET_VISIT,
  SLOW_READ_MS,
  UNRECORDED_ROUTES,
  updateOf,
  visitOf,
} from '@repo/observability';
import {
  CLIENT_BUILD_HEADER,
  CLIENT_HIDDEN_HEADER,
  CLIENT_UPDATE_HEADER,
  CLIENT_VISIT_HEADER,
  READ_METHODS,
} from '@repo/validation';
import type { AppSeen } from '#domain/entities';
import {
  callWallAt,
  currentTrips,
  runCountingTrips,
  tripAttributes,
  type RequestTrips,
} from '../../infrastructure/observability/request-trips';
import { routeSpeed } from '../../infrastructure/observability/route-speed/route-speed';
import type { RequestSample } from '../../infrastructure/observability/route-speed/route-speed-recorder';
import { neverFails, writeRow } from '../../infrastructure/observability/rows';
import { requestAppSeen } from '../http/request-app';
import {
  getHeaderValue,
  type RequestContext,
} from '../types/request-context.types';

const logger = new Logger('RequestTrips');

/**
 * Opens the request's trip count (`request-trips.ts`, #7606) before the Nest
 * pipeline, so the guards' calls are counted with the handler's, and puts the
 * totals on the request's Sentry span when the response finishes. With
 * `LOG_REQUEST_TRIPS=1` each request's totals are also logged, for measuring
 * a read on the local stack, where no span is sent.
 *
 * It is also where the speed recorder (#7512) hears of each request: it runs
 * first in `configureApp`, so CORS preflights, health checks and unmatched
 * paths are counted too, as Cloud Run counts them. For the same reason it
 * writes the request's row (`rows.ts`), so one a guard refused has a row too.
 */
export function requestTripsMiddleware(
  request: RequestContext,
  response: Response,
  next: NextFunction,
): void {
  const active = Sentry.getActiveSpan();
  const root = active ? Sentry.getRootSpan(active) : undefined;
  const log = process.env.LOG_REQUEST_TRIPS === '1';
  const recording = routeSpeed.recording;
  // Read before the request runs: the wait it is given is the loop's delay
  // as it arrived.
  const waitMs = recording ? routeSpeed.wait.currentMs : 0;
  runCountingTrips(() => {
    // Read inside the run, so the listener holds this request's own store.
    const trips = currentTrips();
    if (trips) {
      trips.row.about = () => ({
        userId: request.appUser?.id,
        chapterId: request.chapterId,
        quiet: isQuiet(request),
      });
      // A request whose caller went away first (a closed tab, a phone that
      // lost signal, Cloud Run's timeout) ends in `close` with no `finish`;
      // it is counted too, as 499, since Cloud Run counts it and it is often
      // the slowest.
      const ended = () => {
        if (trips.row.written) return;
        trips.row.written = true;
        const endedAt = performance.now();
        if (recording) {
          routeSpeed.record(
            speedSample(request, response, trips, waitMs, endedAt),
          );
        }
        neverFails(() => writeRequestRow(request, response, trips, endedAt));
      };
      response.once('finish', ended);
      response.once('close', ended);
      response.once('finish', () => {
        if (!root && !log) return;
        const attributes = tripAttributes(trips);
        root?.setAttributes(attributes);
        if (log) {
          logger.log(
            JSON.stringify({
              method: request.method,
              path: request.originalUrl.split('?')[0],
              status: response.statusCode,
              ...attributes,
              calls: trips.calls,
            }),
          );
        }
      });
    }
    next();
  });
}

/** A web build as `CLIENT_BUILD_HEADER` carries it: a short commit hash. */
const WEB_BUILD = /^[0-9a-f]{7,12}$/;

/** The matched route's template (`/v1/events/:id`), or null for none. */
export function routePathOf(request: Request): string | null {
  const path: unknown = (request.route as { path?: unknown } | undefined)?.path;
  return typeof path === 'string' ? `${request.baseUrl ?? ''}${path}` : null;
}

/**
 * Whether nothing recorded about a request may say who sent it: a quiet
 * feature's, or any other the app sent from a quiet screen.
 */
export function isQuiet(request: Request): boolean {
  return (
    request.headers?.[CLIENT_VISIT_HEADER] === QUIET_VISIT ||
    isQuietRequest(routePathOf(request) ?? '', request.body)
  );
}

/**
 * The route a request matched, as its template (`GET /v1/events/:id`), never
 * its concrete path; one that matched no route is `(unmatched)`.
 */
export function routeTemplateOf(request: Request): string {
  return `${request.method} ${routePathOf(request) ?? '(unmatched)'}`;
}

/**
 * One row per write, and per read that failed, was slow or has something to
 * say. A path no route matched (a preflight, a scanner) leaves none, but a
 * body refused before any route was looked for does, naming none.
 */
function writeRequestRow(
  request: RequestContext,
  response: Response,
  trips: Readonly<RequestTrips>,
  endedAt: number,
): void {
  const { row } = trips;
  const path = routePathOf(request);
  if (path === null ? !row.unread : UNRECORDED_ROUTES.has(path)) return;
  const status = response.statusCode;
  const outcome = !response.writableFinished
    ? 'abandoned'
    : status >= 500
      ? 'failed'
      : status >= 400
        ? 'refused'
        : 'ok';
  const ms = Math.round(endedAt - trips.openedAt);
  if (
    READ_METHODS.has(request.method) &&
    outcome === 'ok' &&
    ms <= SLOW_READ_MS &&
    !row.code &&
    Object.keys(row.facts).length === 0
  ) {
    return;
  }
  const seen = requestAppSeen(request);
  const route = path?.replace(/:(\w+)/g, '{$1}') ?? '(unread)';
  writeRow(
    {
      kind: 'request',
      name: `${request.method} ${route}`,
      outcome,
      code:
        row.unread ?? row.code ?? (status >= 400 ? String(status) : undefined),
      ms,
      app: seen?.app,
      platform: seen?.platform ?? undefined,
      version: versionOf(request, seen),
      update_id: updateOf(request.headers[CLIENT_UPDATE_HEADER]),
      visit: visitOf(request.headers[CLIENT_VISIT_HEADER]),
      request_id: request.requestId,
      sentry_id: row.sentryId,
      facts: row.facts,
    },
    row.about?.() ?? {},
  );
}

/** The app's version, or the web's build. */
function versionOf(request: Request, seen: AppSeen | null): string | undefined {
  if (seen?.version) return seen.version;
  if (seen?.app !== 'web') return undefined;
  const build = getHeaderValue(request.headers, CLIENT_BUILD_HEADER);
  return build && WEB_BUILD.test(build) ? build : undefined;
}

/** What one finished request tells the speed recorder (#7512). */
function speedSample(
  request: Request,
  response: Response,
  trips: Readonly<RequestTrips>,
  waitMs: number,
  endedAt: number,
): RequestSample {
  const totalMs = Math.max(0, endedAt - trips.openedAt);
  const checksEnd = Math.min(endedAt, trips.checksDoneAt ?? endedAt);
  const checksMs = Math.max(0, checksEnd - trips.openedAt);
  const handlerMs = Math.max(0, endedAt - checksEnd);
  const dbMs = Math.min(handlerMs, callWallAt(trips, endedAt).handler);
  const seen = requestAppSeen(request);
  // Versions and the hidden mark are the caller's own words, so only a
  // request that passed its checks (a signed-in member's, on a matched
  // route) may add a version to the minute's callers; anyone could
  // otherwise fill them with made-up ones (#7512).
  const passed = trips.checksDoneAt !== undefined;
  const version = (passed && versionOf(request, seen)) || '';
  return {
    at: Date.now(),
    route: routeTemplateOf(request),
    status: response.writableFinished ? response.statusCode : 499,
    totalMs,
    waitMs,
    checksMs,
    dbMs,
    codeMs: handlerMs - dbMs,
    dbCalls: trips.db,
    authCalls: trips.auth,
    storageCalls: trips.storage,
    otherCalls: trips.other,
    heldHits: trips.heldHits,
    heldMisses: trips.heldMisses,
    app: seen?.app ?? 'other',
    version,
    hidden:
      passed && getHeaderValue(request.headers, CLIENT_HIDDEN_HEADER) === '1',
  };
}
