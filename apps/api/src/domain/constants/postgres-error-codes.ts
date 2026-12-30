/**
 * Postgres `unique_violation` (SQLSTATE 23505), as surfaced by PostgREST on the
 * `code` field of a failed insert or update.
 *
 * Owned here rather than beside any one table's repository because the code is
 * a property of Postgres, not of a feature: a unique index on `chat_messages`
 * and one on `chapter_custom_fields` raise the same value, and a caller that
 * re-declares it locally is asserting the same fact twice. Every site that
 * needs the code imports it from this module.
 */
export const PG_UNIQUE_VIOLATION = '23505';

/**
 * Postgres `foreign_key_violation` (SQLSTATE 23503): an insert or update named
 * a parent row that does not exist, typically one deleted a moment earlier.
 */
export const PG_FOREIGN_KEY_VIOLATION = '23503';

/**
 * Postgres `check_violation` (SQLSTATE 23514): a check constraint, or a
 * function that raises it on purpose (`reorder_role_tiers` for a stale order).
 */
export const PG_CHECK_VIOLATION = '23514';

/**
 * `no_data_found`. Postgres raises it for a strict `select into` that matched
 * nothing; `assign_member_pledge_classes` raises it on purpose when a listed
 * member is not in the chapter (#3939).
 */
export const PG_NO_DATA_FOUND = 'P0002';

/** `invalid_parameter_value`: a function refused an argument it was given. */
export const PG_INVALID_PARAMETER_VALUE = '22023';

/**
 * Frapp's own SQLSTATE for the daily chapter-start ceiling: the `chapters`
 * trigger raises it for an account past the ceiling, counted under a lock
 * (`20261117172019_daily_limits_counted_under_lock.sql`). The API answers it
 * 429.
 */
export const PG_CHAPTER_START_LIMIT = 'FR429';

/**
 * `insufficient_privilege` (SQLSTATE 42501): a function refused the caller on
 * purpose, as `release_open_task` refuses anyone but the task's assignee.
 */
export const PG_INSUFFICIENT_PRIVILEGE = '42501';

/**
 * Frapp's own SQLSTATE for a write refused because what it was built on
 * changed: a task up for grabs that is no longer open, or a claimed task past
 * giving back (`claim_open_task`, `release_open_task` in
 * `20261118043407_task_audiences_and_open_tasks.sql`), and a fraternal order
 * list read before someone else changed the class (`set_fraternal_order`,
 * `20261210234930_fraternal_order.sql`). The API answers 409.
 */
export const PG_OPEN_TASK_CONFLICT = 'FR409';

/**
 * Frapp's own SQLSTATEs for a message between two chapters, from the trigger
 * `chat_messages_first_texts`: nobody is there to read it, it isn't plain text
 * before the other person has written, or it is one text too many before then.
 */
export const PG_SHARED_CLOSED = 'FR404';
export const PG_SHARED_TEXT_ONLY = 'FR001';
export const PG_SHARED_WAIT = 'FR002';

/**
 * Whether an unknown throwable is a Postgres unique violation.
 *
 * Use this where the caught value is untyped — a rejected repository promise,
 * or a `catch` binding. Where the error has already been narrowed to a shape
 * with a `code` field, compare against {@link PG_UNIQUE_VIOLATION} directly
 * rather than widening it back to `unknown` to call this.
 */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === PG_UNIQUE_VIOLATION
  );
}

/**
 * Whether an unknown throwable is a unique violation of the index or
 * constraint named `constraint`. Postgres names it in the message
 * (`duplicate key value violates unique constraint "<name>"`), which
 * `SupabaseQueryError` keeps. For a write that can trip more than one unique
 * index, such as a chapter create and the seed that follows it, where only
 * one of them means something the caller answers.
 */
export function isUniqueViolationOf(
  error: unknown,
  constraint: string,
): boolean {
  if (!isUniqueViolation(error)) return false;
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && message.includes(`"${constraint}"`);
}

/**
 * Whether an unknown throwable is a Postgres foreign-key violation. The same
 * shape and the same guidance as {@link isUniqueViolation}.
 */
export function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === PG_FOREIGN_KEY_VIOLATION
  );
}
