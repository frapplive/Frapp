import { SupabaseReadReceiptRepository } from './supabase-read-receipt.repository';
import type { FrappSupabaseClient } from '../database.types';

/**
 * `getUnreadCounts` maps `get_channel_unread_counts` rows to the counts every
 * client reads. `first_unread_at` (#6660) is what lets a thread land on its
 * "New messages" line without paging back through imported history, and
 * nothing else would notice if the mapping dropped it: the clients quietly
 * page again.
 *
 * Named apart from `supabase-read-receipt.repository.spec.ts` on purpose:
 * that name is the repository's tenant-scope spec in
 * `tenant-scope-coverage.spec.ts`, which must drive the shared harness, and
 * this one checks the mapping, not the tenant scope.
 */
function clientAnswering(rows: Record<string, unknown>[]): FrappSupabaseClient {
  const builder = {
    order: () => builder,
    range: (from: number, to: number) =>
      Promise.resolve({
        data: rows.slice(from, to + 1),
        error: null,
        count: rows.length,
      }),
  };
  return { rpc: jest.fn(() => builder) } as unknown as FrappSupabaseClient;
}

describe('SupabaseReadReceiptRepository.getUnreadCounts', () => {
  it('passes each channel’s cursor and first unread time through', async () => {
    const repo = new SupabaseReadReceiptRepository(
      clientAnswering([
        {
          channel_id: 'c1',
          unread_count: '2',
          mention_count: 0,
          last_read_at: '2026-12-01T10:00:00+00:00',
          first_unread_at: '2026-12-01T10:03:00.123456+00:00',
        },
        { channel_id: 'c2', unread_count: 0, mention_count: 0 },
      ]),
    );

    await expect(repo.getUnreadCounts('chapter', 'user')).resolves.toEqual([
      {
        channel_id: 'c1',
        unread_count: 2,
        mention_count: 0,
        last_read_at: '2026-12-01T10:00:00+00:00',
        first_unread_at: '2026-12-01T10:03:00.123456+00:00',
      },
      // A function from before the column: null, so the clients page as before.
      {
        channel_id: 'c2',
        unread_count: 0,
        mention_count: 0,
        last_read_at: null,
        first_unread_at: null,
      },
    ]);
  });

  it('asks for one channel, and answers null when there is none', async () => {
    const rpc = jest.fn(() =>
      Promise.resolve({
        data: [
          {
            channel_id: 'c1',
            unread_count: 3,
            mention_count: 1,
            last_read_at: '2026-12-01T10:00:00+00:00',
            first_unread_at: '2026-12-01T10:03:00+00:00',
          },
        ],
        error: null,
      }),
    );
    const repo = new SupabaseReadReceiptRepository({
      rpc,
    } as unknown as FrappSupabaseClient);

    await expect(repo.getUnreadCount('chapter', 'user', 'c1')).resolves.toEqual(
      {
        channel_id: 'c1',
        unread_count: 3,
        mention_count: 1,
        last_read_at: '2026-12-01T10:00:00+00:00',
        first_unread_at: '2026-12-01T10:03:00+00:00',
      },
    );
    expect(rpc).toHaveBeenCalledWith('get_channel_unread_counts', {
      p_chapter_id: 'chapter',
      p_user_id: 'user',
      p_channel_id: 'c1',
    });

    rpc.mockResolvedValueOnce({ data: [], error: null });
    await expect(repo.getUnreadCount('chapter', 'user', 'c9')).resolves.toBe(
      null,
    );
  });
});
