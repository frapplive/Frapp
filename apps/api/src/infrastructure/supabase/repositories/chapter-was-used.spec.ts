import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { chapterWasUsed } from './chapter-was-used';

// The guard on `deleteUnopened` (#8873). What counts as a sign is the
// database's (`scripts/pglite/tiers/council-chapter-invites.mjs`).
describe('chapterWasUsed', () => {
  const client = (answer: { data: boolean | null; error: unknown }) => {
    const rpc = jest.fn().mockResolvedValue(answer);
    return { rpc, supabase: { rpc } as unknown as FrappSupabaseClient };
  };

  it.each([true, false])('answers %s as the database does', async (used) => {
    const { rpc, supabase } = client({ data: used, error: null });
    await expect(chapterWasUsed(supabase, 'ch-1')).resolves.toBe(used);
    expect(rpc).toHaveBeenCalledWith('chapter_was_used', {
      p_chapter_id: 'ch-1',
    });
  });

  it('never says not when it could not be read', async () => {
    const { supabase } = client({
      data: null,
      error: { message: 'pool down' },
    });
    await expect(chapterWasUsed(supabase, 'ch-1')).rejects.toBeInstanceOf(
      SupabaseQueryError,
    );
  });
});
