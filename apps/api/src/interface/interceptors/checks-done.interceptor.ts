import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { markChecksDone } from '../../infrastructure/observability/request-trips';

/**
 * Marks where a request's checks end and its handler's side begins, for the
 * speed recorder's time split (#7512): everything before this (middleware,
 * the throttler, sign-in and permission guards, and their database calls) is
 * Checks; everything after it is the handler's database calls and our own
 * code. Interceptors run after every guard, and this is registered first in
 * `configureApp`, so it is the earliest moment past them.
 */
@Injectable()
export class ChecksDoneInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    markChecksDone();
    return next.handle();
  }
}
