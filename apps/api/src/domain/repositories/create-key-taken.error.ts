/**
 * A create carried an idempotency key (`client_message_id`) that a row in the
 * same chapter already holds (#3984). Thrown by a repository whose insert hit
 * the table's `*_create_dedupe` index, so a service can answer with that row
 * instead of a 500, the same seam `PointTransactionDuplicateError` gives the
 * points ledger. Two creates with one key that both missed the service's
 * lookup meet here; the loser reads the winner's row.
 */
export class CreateKeyTakenError extends Error {
  constructor(
    public readonly table: 'tasks' | 'service_entries' | 'events',
    public readonly chapter_id: string,
    public readonly client_message_id: string,
  ) {
    super(`Duplicate ${table} insert (client_message_id collision)`);
    this.name = 'CreateKeyTakenError';
  }
}

/** The index behind each table's key, as `20261207142226` names it. */
export const CREATE_DEDUPE_INDEX = {
  tasks: 'idx_tasks_create_dedupe',
  service_entries: 'idx_service_entries_create_dedupe',
  events: 'idx_events_create_dedupe',
} as const;
