import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import {
  CREATE_DEDUPE_INDEX,
  CreateKeyTakenError,
} from '#domain/repositories/create-key-taken.error';

import type { PostgrestErrorRecord } from './supabase-query-error';

/**
 * The `CreateKeyTakenError` a failed insert stands for, or `null` (#3984).
 * Only a unique violation on the table's own `*_create_dedupe` index counts,
 * named in the message as Postgres writes it, so another unique key on the
 * same table (a service entry's proof path) keeps its own handling.
 */
export function createKeyCollision(
  error: PostgrestErrorRecord,
  table: keyof typeof CREATE_DEDUPE_INDEX,
  chapterId: string | null | undefined,
  key: string | null | undefined,
): CreateKeyTakenError | null {
  if (error.code !== PG_UNIQUE_VIOLATION || !chapterId || !key) return null;
  if (!(error.message ?? '').includes(CREATE_DEDUPE_INDEX[table])) return null;
  return new CreateKeyTakenError(table, chapterId, key);
}
