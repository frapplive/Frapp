import { ConflictError } from '#domain/errors/domain-error';

/**
 * Whether a row found under a create's idempotency key answers this request
 * (#3984; spec/behavior/chat/integrations.md § Slash command dispatch).
 *
 * A key matches only a row the same member made. The key is client-minted and
 * the index is chapter-wide, so a reused or guessed key can name another
 * member's row; answering with it would say "created" while writing nothing
 * the caller asked for. That is a 409, as `POST /v1/points/adjust` answers.
 * The member's own row answers the request whatever its other fields say: a
 * resend carries what was saved, and if the member changed something before
 * sending it again, the row already made stands, as it would have had the
 * first answer arrived.
 */
export function replayFor<T>(
  existing: T | null,
  madeBy: (row: T) => string | null | undefined,
  requester: string | null | undefined,
  what: 'task' | 'service entry' | 'event',
): T | null {
  if (!existing) return null;
  if (!requester || madeBy(existing) !== requester) {
    throw new ConflictError(
      `This idempotency key was already used for a different ${what}. Send a new client_message_id for a new ${what}.`,
    );
  }
  return existing;
}
