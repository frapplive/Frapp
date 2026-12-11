import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { NextFunction, Request, Response } from 'express';
import {
  currentTrips,
  runCountingTrips,
  tripAttributes,
} from '../../infrastructure/observability/request-trips';

const logger = new Logger('RequestTrips');

/**
 * Opens the request's trip count (`request-trips.ts`, #7606) before the Nest
 * pipeline, so the guards' calls are counted with the handler's, and puts the
 * totals on the request's Sentry span when the response finishes. With
 * `LOG_REQUEST_TRIPS=1` each request's totals are also logged, for measuring
 * a read on the local stack, where no span is sent.
 */
export function requestTripsMiddleware(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const active = Sentry.getActiveSpan();
  const root = active ? Sentry.getRootSpan(active) : undefined;
  const log = process.env.LOG_REQUEST_TRIPS === '1';
  runCountingTrips(() => {
    // Read inside the run, so the listener holds this request's own store.
    const trips = currentTrips();
    if (trips && (root || log)) {
      response.once('finish', () => {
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
