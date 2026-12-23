import { Logger } from '@nestjs/common';
import { reportCaughtFailure } from '../observability/report-caught-failure';
import type { FrappSupabaseClient } from './database.types';
import { readEarly } from './request-reads';

/** Who and what an early read is for, before the guards have judged either. */
export interface EarlyReadRequest {
  /** The `sub` of a token the throttler verified. */
  authUserId: string;
  chapterId: string;
  /** The route's own parameters, not yet validated. */
  params: Readonly<Record<string, unknown>>;
  /** Its query string, not yet validated either. */
  query: Readonly<Record<string, unknown>>;
}

/**
 * One call for the rows a read route's handler is about to ask for, answered
 * by shared-read key (`sharedReadKeys`).
 */
export type EarlyRead = (
  supabase: FrappSupabaseClient,
  request: EarlyReadRequest,
) => Promise<ReadonlyMap<string, unknown>>;

const logger = new Logger('EarlyReads');

/**
 * Starts `read` beside the session check (`readEarly`). A failed one costs
 * the request only time, because the handler then makes each read itself, so
 * it is reported rather than thrown: nothing else would say so.
 */
export function startEarlyRead(
  read: EarlyRead,
  supabase: FrappSupabaseClient,
  request: EarlyReadRequest,
): void {
  readEarly(async () => {
    try {
      return await read(supabase, request);
    } catch (error) {
      reportCaughtFailure(logger, {
        level: 'warning',
        site: 'early-read',
        message: 'An early read failed; the handler reads the rows itself',
        error,
      });
      return new Map();
    }
  });
}
