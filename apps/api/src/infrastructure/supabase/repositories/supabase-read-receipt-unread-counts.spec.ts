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
});

describe('SupabaseReadReceiptRepository.markRead', () => {
  const receipt = {
    id: 'r1',
    channel_id: 'c1',
    user_id: 'user',
    last_read_at: '2026-12-01T11:00:00+00:00',
    hidden_at: null,
    updated_at: '2026-12-01T11:00:00+00:00',
  };
  const input = {
    channelId: 'c1',
    chapterId: 'chapter',
    userId: 'user',
    readAt: '2026-12-01T11:00:00.000Z',
    withPrevious: true,
  };
  const answering = (answer: { data: unknown; error: unknown }) => {
    const rpc = jest.fn(() => Promise.resolve(answer));
    return {
      rpc,
      repo: new SupabaseReadReceiptRepository({
        rpc,
      } as unknown as FrappSupabaseClient),
    };
  };

  it('makes one call and maps the receipt, the counts and what failed', async () => {
    const { rpc, repo } = answering({
      data: {
        receipt,
        previous: {
          channel_id: 'c1',
          unread_count: '3',
          mention_count: 1,
          last_read_at: '2026-12-01T10:00:00+00:00',
          first_unread_at: '2026-12-01T10:03:00+00:00',
        },
        previous_error: null,
        clear_error: 'lock timeout',
      },
      error: null,
    });

    await expect(repo.markRead(input)).resolves.toEqual({
      receipt,
      previous: {
        channel_id: 'c1',
        unread_count: 3,
        mention_count: 1,
        last_read_at: '2026-12-01T10:00:00+00:00',
        first_unread_at: '2026-12-01T10:03:00+00:00',
      },
      previousError: null,
      clearError: 'lock timeout',
    });
    expect(rpc.mock.calls).toEqual([
      [
        'mark_channel_read',
        {
          p_chapter_id: 'chapter',
          p_user_id: 'user',
          p_channel_id: 'c1',
          p_read_at: '2026-12-01T11:00:00.000Z',
          p_with_previous: true,
        },
      ],
    ]);
  });

  it('rejects when the call fails', async () => {
    const { repo } = answering({ data: null, error: { message: 'down' } });
    await expect(repo.markRead(input)).rejects.toThrow('down');
  });
});
