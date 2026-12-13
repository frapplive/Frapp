import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { NextFunction, Request, Response } from 'express';
import { CLIENT_BUILD_HEADER, CLIENT_HIDDEN_HEADER } from '@repo/validation';
import {
  callWallAt,
  currentTrips,
  runCountingTrips,
  tripAttributes,
  type RequestTrips,
} from '../../infrastructure/observability/request-trips';
import { routeSpeed } from '../../infrastructure/observability/route-speed/route-speed';
import type { RequestSample } from '../../infrastructure/observability/route-speed/route-speed-recorder';
import { requestAppSeen } from '../http/request-app';
import { getHeaderValue } from '../types/request-context.types';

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
 * paths are counted too, as Cloud Run counts them.
 */
export function requestTripsMiddleware(
  request: Request,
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
    if (trips && (root || log || recording)) {
      if (recording) {
        // A request whose caller went away first (a closed tab, a phone that
        // lost signal, Cloud Run's timeout) ends in `close` with no
        // `finish`; it is counted too, as 499, since Cloud Run counts it and
        // it is often the slowest.
        let recorded = false;
        const record = () => {
          if (recorded) return;
          recorded = true;
          routeSpeed.record(
            speedSample(request, response, trips, waitMs, performance.now()),
          );
        };
        response.once('finish', record);
        response.once('close', record);
      }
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

/**
 * The route a request matched, as its template (`GET /v1/events/:id`), never
 * its concrete path; one that matched no route is `(unmatched)`.
 */
export function routeTemplateOf(request: Request): string {
  const path: unknown = (request.route as { path?: unknown } | undefined)?.path;
  const template =
    typeof path === 'string' ? `${request.baseUrl ?? ''}${path}` : null;
  return `${request.method} ${template ?? '(unmatched)'}`;
}

/** What one finished request tells the speed recorder (#7512). */
export function speedSample(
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
  const build = getHeaderValue(request.headers, CLIENT_BUILD_HEADER);
  const version = !passed
    ? ''
    : (seen?.version ??
      (seen?.app === 'web' && build && WEB_BUILD.test(build) ? build : ''));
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
