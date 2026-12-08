import { CreateKeyTakenError } from '#domain/repositories/create-key-taken.error';

import { createKeyCollision } from './create-key-collision';

describe('createKeyCollision (#3984)', () => {
  const onIndex = (index: string) => ({
    code: '23505',
    message: `duplicate key value violates unique constraint "${index}"`,
  });

  it("reads a hit on the table's own create index as a taken key", () => {
    const taken = createKeyCollision(
      onIndex('idx_tasks_create_dedupe'),
      'tasks',
      'ch-1',
      'key-1',
    );
    expect(taken).toBeInstanceOf(CreateKeyTakenError);
    expect(taken).toMatchObject({
      table: 'tasks',
      chapter_id: 'ch-1',
      client_message_id: 'key-1',
    });
  });

  it('leaves another unique key on the same table to its own handling', () => {
    expect(
      createKeyCollision(
        onIndex('service_entries_chapter_proof_path_key'),
        'service_entries',
        'ch-1',
        'key-1',
      ),
    ).toBeNull();
  });

  it('is nothing without a key, or for any other error', () => {
    expect(
      createKeyCollision(
        onIndex('idx_events_create_dedupe'),
        'events',
        'ch-1',
        null,
      ),
    ).toBeNull();
    expect(
      createKeyCollision(
        { code: '23503', message: 'idx_events_create_dedupe' },
        'events',
        'ch-1',
        'key-1',
      ),
    ).toBeNull();
  });
});
