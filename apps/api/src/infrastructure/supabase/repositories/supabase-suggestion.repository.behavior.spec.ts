import type { FrappSupabaseClient } from '../database.types';
import { SupabaseSuggestionRepository } from './supabase-suggestion.repository';

type Row = Record<string, unknown>;

/** The PostgREST chains the repository uses, over one in-memory table. */
function fakeClient(rows: Row[]) {
  const from = () => {
    let change: Row | 'delete' | null = null;
    let columns: string[] | null = null;
    const filters: ((row: Row) => boolean)[] = [];
    const run = () => {
      const hit = rows.filter((row) => filters.every((f) => f(row)));
      if (change === 'delete') {
        for (const row of hit) rows.splice(rows.indexOf(row), 1);
      } else if (change) {
        for (const row of hit) Object.assign(row, change);
      }
      // Only what was asked for, as PostgREST answers.
      return hit.map((row) =>
        columns
          ? Object.fromEntries(columns.map((name) => [name, row[name]]))
          : row,
      );
    };
    const chain = {
      select: (asked: string) => ((columns = asked.split(', ')), chain),
      order: () => chain,
      is: (column: string, value: unknown) => chain.eq(column, value),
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
  it('finds the row itself, merged or not, and nothing removed', async () => {
    const repo = new SupabaseSuggestionRepository(
      fakeClient([
        row('gone', { state: 'removed' }),
        row('double', { state: 'merged', merged_into_id: 'kept' }),
      ]),
    );
    expect((await repo.find('double'))?.id).toBe('double');
    expect(await repo.find('gone')).toBeNull();
    expect(await repo.find('never')).toBeNull();
  });

  it("edits the writer's own, and says no to anyone else or once it is merged", async () => {
    const rows = [row('one'), row('double', { state: 'merged' })];
    const repo = new SupabaseSuggestionRepository(fakeClient(rows));
    const words = { title: 'Changed', details: null };

    expect(await repo.edit('one', 'someone', words)).toBe(false);
    expect(await repo.edit('double', 'writer', words)).toBe(false);
    expect(rows[0].title).toBe('As it was');

    expect(await repo.edit('one', 'writer', words)).toBe(true);
    expect(rows[0].title).toBe('Changed');
  });

  it('claims the built notice once', async () => {
    const repo = new SupabaseSuggestionRepository(
      fakeClient([row('one', { built_told_at: null })]),
    );
    expect(await repo.claimBuiltNotice('one')).toBe(true);
    expect(await repo.claimBuiltNotice('one')).toBe(false);
  });

  it('reads a block back without who it is, whatever the row holds', async () => {
    const repo = new SupabaseSuggestionRepository(
      fakeClient([
        {
          id: 'block',
          blocker_user_id: 'me',
          blocked_user_id: 'them',
          chapter_id: 'theirs',
          created_at: '2026-12-22T16:12:00Z',
        },
      ]),
    );
    expect(await repo.findBlocks('me')).toEqual([
      { id: 'block', created_at: '2026-12-22T16:12:00Z' },
    ]);
  });

  it('takes the same report again as already made, and any other failure as one', async () => {
    const answering = (code: string) =>
      new SupabaseSuggestionRepository({
        from: () => ({
          insert: () => ({
            select: () => ({
              single: () =>
                Promise.resolve({ data: null, error: { code, message: '' } }),
            }),
          }),
        }),
      } as unknown as FrappSupabaseClient);
    const report = {} as Parameters<SupabaseSuggestionRepository['report']>[0];
    expect(await answering('23505').report(report)).toBeNull();
    await expect(answering('23514').report(report)).rejects.toThrow();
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
