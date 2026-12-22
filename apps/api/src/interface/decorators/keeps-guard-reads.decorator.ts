import { SetMetadata } from '@nestjs/common';

export const KEEPS_GUARD_READS_KEY = 'keeps_guard_reads';

/**
 * Lets a write's handler reuse the membership and roles its own guards read
 * for this same request, instead of asking the database for them again.
 * `RequestReadsInterceptor` leaves a marked handler's store unsealed.
 *
 * Every write still makes its own check: its guards read both rows afresh,
 * never from another request (`sharesBurstLookups`), so a member removed a
 * moment earlier is refused as before. What the mark changes is that the
 * channel check a few milliseconds later judges the rows the guards just
 * judged, not a second copy.
 *
 * Only for a busy handler that never changes a membership or a role: one that
 * did would read back the row as it was before its own write. The marked
 * routes are spelled out in `keeps-guard-reads.decorator.spec.ts`.
 */
export const KeepsGuardReads = (): MethodDecorator =>
  SetMetadata(KEEPS_GUARD_READS_KEY, true);
