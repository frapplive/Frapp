import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { chapterWasUsed } from './chapter-was-used';

// The guard on `deleteUnopened` (#8873): each sign alone has to keep a real
// chapter from being deleted, since any of the others can be missing from it.
describe('chapterWasUsed', () => {
  type Answer = { data: unknown[] | null; error: unknown };
  function client(answers: Record<string, Answer>) {
    const from = jest.fn((table: string) => {
      const query: Record<string, jest.Mock> = {};
      query.select = jest.fn(() => query);
      query.eq = jest.fn(() => query);
      query.limit = jest.fn(() =>
        Promise.resolve(answers[table] ?? { data: [], error: null }),
      );
      return query;
    });
    return { from } as unknown as FrappSupabaseClient;
  }
  const one: Answer = { data: [{ id: 'x' }], error: null };

  it.each(['members', 'chapter_activation_milestones', 'chat_messages'])(
    'says so on a row in %s alone',
    async (table) => {
      await expect(
        chapterWasUsed(client({ [table]: one }), 'ch-1'),
      ).resolves.toBe(true);
    },
  );

  it('says not for a chapter with none of them', async () => {
    await expect(chapterWasUsed(client({}), 'ch-1')).resolves.toBe(false);
  });

  it.each(['members', 'chapter_activation_milestones', 'chat_messages'])(
    'never says not when %s could not be read',
    async (table) => {
      const failed: Answer = { data: null, error: { message: 'pool down' } };
      await expect(
        chapterWasUsed(client({ [table]: failed }), 'ch-1'),
      ).rejects.toBeInstanceOf(SupabaseQueryError);
    },
  );
});
