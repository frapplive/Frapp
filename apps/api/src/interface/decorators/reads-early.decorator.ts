import { SetMetadata } from '@nestjs/common';
import type { EarlyRead } from '../../infrastructure/supabase/early-reads';

export const READS_EARLY_KEY = 'reads_early';

/**
 * Fetches a handler's rows in one call that starts beside the session
 * check, instead of after it. `SupabaseAuthGuard` starts `read` once the
 * throttler has verified the token, as it starts `ChapterGuard`'s own lookups
 * (`prefetchChapterContext`), and the handler takes the rows up by running
 * inside `runWithEarlyReads`.
 *
 * On a write it is for the rows its access check judges and nothing else. The
 * write still waits for the session check, and its scope closes first.
 *
 * It answers no one sooner than the guards do. A refused request's rows are
 * dropped with it, and the handler still decides who may see what.
 */
export const ReadsEarly = (read: EarlyRead): MethodDecorator =>
  SetMetadata(READS_EARLY_KEY, read);
