import { SupabasePushTokenRepository } from './supabase-push-token.repository';

/**
 * The phone's notifications answer (`notifications_enabled`, #5617) on the
 * write paths: stored as sent, `false` included, and left alone when an
 * older build sends none.
 */
function client() {
  const writes: { op: 'insert' | 'update'; row: Record<string, unknown> }[] =
    [];
  const chain = {
    eq: () => chain,
    select: () => chain,
    single: async () => ({ data: { id: 'pt-1' }, error: null }),
    maybeSingle: async () => ({ data: { id: 'pt-1' }, error: null }),
  };
  const supabase = {
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        writes.push({ op: 'insert', row });
        return chain;
      },
      update: (row: Record<string, unknown>) => {
        writes.push({ op: 'update', row });
        return chain;
      },
    }),
  };
  return { supabase, writes };
}

/** What every register writes, from a build that says nothing. */
const SILENT = {
  last_registered_at: '2026-12-04T00:00:00.000Z',
  draws_chat_pushes: false,
  opens_shared_chats: false,
  opens_shared_direct: false,
  opens: [],
};

describe('SupabasePushTokenRepository notifications answer', () => {
  it('stores false on a re-register, and leaves the column out when the phone sent none', async () => {
    const { supabase, writes } = client();
    const repo = new SupabasePushTokenRepository(supabase as never);

    await repo.markRegistered('pt-1', 'u-1', {
      ...SILENT,
      notifications_enabled: false,
    });
    await repo.markRegistered('pt-1', 'u-1', SILENT);

    expect(writes[0].row).toEqual({ ...SILENT, notifications_enabled: false });
    expect(writes[1].row).not.toHaveProperty('notifications_enabled');
  });

  it('stores null on a new row when the phone sent no answer', async () => {
    const { supabase, writes } = client();
    const repo = new SupabasePushTokenRepository(supabase as never);

    await repo.create({ user_id: 'u-1', token: 'ExponentPushToken[x]' });

    expect(writes[0].row.notifications_enabled).toBeNull();
  });

  // #6035: whether the build draws chat pushes itself is always written, and
  // a register that doesn't say is a no, so a stale `true` can't survive.
  it('stores whether the build draws chat pushes, false when not said', async () => {
    const { supabase, writes } = client();
    const repo = new SupabasePushTokenRepository(supabase as never);

    await repo.create({ user_id: 'u-1', token: 'ExponentPushToken[x]' });
    await repo.create({
      user_id: 'u-1',
      token: 'ExponentPushToken[y]',
      draws_chat_pushes: true,
    });
    await repo.markRegistered('pt-1', 'u-1', {
      ...SILENT,
      draws_chat_pushes: true,
    });
    await repo.markRegistered('pt-1', 'u-1', SILENT);

    expect(writes.map((write) => write.row.draws_chat_pushes)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('stores the screens a build says it has, none when not said', async () => {
    const { supabase, writes } = client();
    const repo = new SupabasePushTokenRepository(supabase as never);

    await repo.create({ user_id: 'u-1', token: 'ExponentPushToken[x]' });
    await repo.create({
      user_id: 'u-1',
      token: 'ExponentPushToken[y]',
      opens: ['requests'],
    });
    await repo.markRegistered('pt-1', 'u-1', {
      ...SILENT,
      opens: ['requests'],
    });

    expect(writes.map((write) => write.row.opens)).toEqual([
      [],
      ['requests'],
      ['requests'],
    ]);
  });
});
