import type { PostgrestError } from '@supabase/supabase-js';
import { HeldLookups } from './held-lookups';

/** `get_request_context`'s raw answer, as the RPC call resolves. */
export interface RequestContextCall {
  data: unknown;
  error: PostgrestError | null;
}

/**
 * The caller's request context, held per (auth user, chapter) for
 * `REQUEST_CONTEXT_HOLD_MS` and shared by this instance's read requests
 * (#7465). `ChapterGuard` reads through it for `GET` and `HEAD` only
 * (`sharesBurstLookups`); a request that may write calls
 * `get_request_context` itself, so a removal or a role change stops a write
 * at once. Only an answer without an error is held.
 */
export const requestContextLookups = new HeldLookups<RequestContextCall>(
  (answer) => !answer.error && answer.data != null,
  { counted: true },
);

/**
 * Drops the held request contexts for `chapterId` (every chapter's when it
 * is not known), after a write that changes what they hold: a membership
 * added, removed or given other roles, a role edited, reordered or deleted,
 * the chapter's subscription or modules changed, an account deleted. Reads
 * on this instance see the change at once; another instance within
 * `REQUEST_CONTEXT_HOLD_MS`.
 */
export function forgetRequestContext(chapterId?: string | null): void {
  requestContextLookups.forget(chapterId ?? undefined);
}
