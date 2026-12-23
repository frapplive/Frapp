import type { FrappSupabaseClient } from '../database.types';
import { SupabaseSuggestionRepository } from './supabase-suggestion.repository';

type Row = Record<string, unknown>;

/** The PostgREST chains the repository uses, over one in-memory table. */
function fakeClient(rows: Row[]) {
  const from = () => {
    let change: Row | 'delete' | null = null;
    const filters: ((row: Row) => boolean)[] = [];
    const run = () => {
      const hit = rows.filter((row) => filters.every((f) => f(row)));
      if (change === 'delete') {
        for (const row of hit) rows.splice(rows.indexOf(row), 1);
      } else if (change) {
        for (const row of hit) Object.assign(row, change);
      }
      return hit;
    };
    const chain = {
      select: () => chain,
      update: (values: Row) => ((change = values), chain),
      delete: () => ((change = 'delete'), chain),
      eq: (column: string, value: unknown) => (
        filters.push((row) => row[column] === value),
        chain
      ),
      neq: (column: string, value: unknown) => (
        filters.push((row) => row[column] !== value),
        chain
      ),
      maybeSingle: () =>
        Promise.resolve({ data: run()[0] ?? null, error: null }),
      then: (done: (answer: { data: Row[]; error: null }) => unknown) =>
        Promise.resolve({ data: run(), error: null }).then(done),
    };
    return chain;
  };
  return { from } as unknown as FrappSupabaseClient;
}

const row = (id: string, over: Row = {}): Row => ({
  id,
  author_id: 'writer',
  state: 'open',
  merged_into_id: null,
  title: 'As it was',
  ...over,
});

describe('SupabaseSuggestionRepository', () => {
  it('finds the one a merged suggestion went into', async () => {
    const repo = new SupabaseSuggestionRepository(
      fakeClient([
        row('kept'),
        row('double', { state: 'merged', merged_into_id: 'kept' }),
      ]),
    );
    expect((await repo.find('double'))?.id).toBe('kept');
  });

  it('finds nothing removed, or merged into one that was', async () => {
    const repo = new SupabaseSuggestionRepository(
      fakeClient([
        row('gone', { state: 'removed' }),
        row('double', { state: 'merged', merged_into_id: 'gone' }),
      ]),
    );
    expect(await repo.find('gone')).toBeNull();
    expect(await repo.find('double')).toBeNull();
    expect(await repo.find('never')).toBeNull();
  });

  it("edits and deletes the writer's own, and says no to anyone else", async () => {
    const rows = [row('one')];
    const repo = new SupabaseSuggestionRepository(fakeClient(rows));
    const words = { title: 'Changed', details: null };

    expect(await repo.edit('one', 'someone', words)).toBe(false);
    expect(await repo.delete('one', 'someone')).toBe(false);
    expect(rows[0].title).toBe('As it was');

    expect(await repo.edit('one', 'writer', words)).toBe(true);
    expect(rows[0].title).toBe('Changed');
    expect(await repo.delete('one', 'writer')).toBe(true);
    expect(rows).toEqual([]);
  });

  it('never gives a merged one a state again', async () => {
    const rows = [row('double', { state: 'merged', merged_into_id: 'kept' })];
    await new SupabaseSuggestionRepository(fakeClient(rows)).setState(
      'double',
      'removed',
    );
    expect(rows[0].state).toBe('merged');
  });

  it("lifts only the caller's own block", async () => {
    const rows: Row[] = [{ id: 'block', blocker_user_id: 'me' }];
    const repo = new SupabaseSuggestionRepository(fakeClient(rows));
    await repo.unblock('block', 'someone');
    expect(rows).toHaveLength(1);
    await repo.unblock('block', 'me');
    expect(rows).toEqual([]);
  });
});
