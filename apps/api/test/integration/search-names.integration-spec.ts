// People and event search against a real PostgREST (#9019).
//
// What the two functions match is held by
// `scripts/pglite/tiers/event-and-member-search.mjs`. This holds what only the
// real stack can: PostgREST lets the member function's rows embed `users`
// through the named key, and returns both lists in the functions' own order,
// with every column search asks for.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one).

import { randomUUID } from 'node:crypto';
import { SupabaseSearchRepository } from '../../src/infrastructure/supabase/repositories/supabase-search.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

describeIntegration('people and event search against live PostgREST', () => {
  let supabase: FrappSupabaseClient;
  let repo: SupabaseSearchRepository;

  const chapterId = randomUUID();
  const people = ['Beth Willard', 'Will Young', 'Will Adams'].map((name) => ({
    id: randomUUID(),
    name,
  }));
  const HOUR = 60 * 60 * 1000;

  const assertOk = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    repo = new SupabaseSearchRepository(supabase);
    assertOk(
      'chapters',
      (
        await supabase.from('chapters').insert({
          id: chapterId,
          name: `search-${chapterId.slice(0, 8)}`,
          university: 'Integration Test University',
        } as never)
      ).error,
    );
    assertOk(
      'users',
      (
        await supabase.from('users').insert(
          people.map(({ id, name }) => ({
            id,
            supabase_auth_id: randomUUID(),
            email: `${id}@example.test`,
            display_name: name,
          })) as never,
        )
      ).error,
    );
    assertOk(
      'members',
      (
        await supabase.from('members').insert(
          people.map(({ id }) => ({
            user_id: id,
            chapter_id: chapterId,
            role_ids: [],
          })) as never,
        )
      ).error,
    );
    const event = (name: string, hoursAhead: number) => ({
      chapter_id: chapterId,
      name,
      start_time: new Date(Date.now() + hoursAhead * HOUR).toISOString(),
      end_time: new Date(Date.now() + (hoursAhead + 1) * HOUR).toISOString(),
    });
    assertOk(
      'events',
      (
        await supabase
          .from('events')
          .insert([
            event('Highway Cleanup (last)', -48),
            event('Highway Cleanup (later)', 48),
            event('Highway Cleanup (next)', 24),
            event('Rush - Round 1', 72),
            event('Rush - Round 2', 96),
          ] as never)
      ).error,
    );
  });

  afterAll(async () => {
    if (!supabase) return;
    await supabase.from('events').delete().eq('chapter_id', chapterId);
    await supabase.from('members').delete().eq('chapter_id', chapterId);
    await supabase
      .from('users')
      .delete()
      .in(
        'id',
        people.map(({ id }) => id),
      );
    await supabase.from('chapters').delete().eq('id', chapterId);
  });

  it('finds people by the start of a name, best first, with their address', async () => {
    const hits = await repo.searchMembers(chapterId, 'wil', 10);

    expect(hits.map((hit) => hit.display_name)).toEqual([
      'Will Adams',
      'Will Young',
      'Beth Willard',
    ]);
    expect(hits[0]).toMatchObject({
      chapter_id: chapterId,
      user_id: people[2].id,
      email: `${people[2].id}@example.test`,
    });
  });

  it('finds events by the start of a name, what is next first', async () => {
    const hits = await repo.searchEvents(chapterId, 'hig', 10);

    expect(hits.map((hit) => hit.name)).toEqual([
      'Highway Cleanup (next)',
      'Highway Cleanup (later)',
      'Highway Cleanup (last)',
    ]);
    expect(hits[0]).not.toHaveProperty('search_vector');
  });

  it('reads on from an offset, in the same order', async () => {
    const hits = await repo.searchEvents(chapterId, 'hig', 10, 1);

    expect(hits.map((hit) => hit.name)).toEqual([
      'Highway Cleanup (later)',
      'Highway Cleanup (last)',
    ]);
  });

  it.each(['Rush - Round 1', 'rush - round 1 -'])(
    'finds one event by its own name, dash and all: %s',
    async (query) => {
      const hits = await repo.searchEvents(chapterId, query, 10);

      expect(hits.map((hit) => hit.name)).toEqual(['Rush - Round 1']);
    },
  );

  it.each([
    '---',
    '!!! ???',
    'a & b | c',
    "'; drop table users;--",
    '"',
    '%%%',
  ])('answers %s with nothing, not an error', async (query) => {
    await expect(repo.searchEvents(chapterId, query, 10)).resolves.toEqual([]);
    await expect(repo.searchMembers(chapterId, query, 10)).resolves.toEqual([]);
  });
});
