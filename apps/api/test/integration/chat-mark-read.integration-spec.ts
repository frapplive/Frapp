// Marking a channel read, against the real SQL functions (#8695).
//
// `mark_channel_read` stamps the receipt, clears the notifications the read
// covers and, when asked, answers with the counts it replaced, in one call.
// What a mock can't show is all in the SQL: which rows clear, that the counts
// are the ones from before the stamp, and that a failure in either other part
// leaves the receipt standing.
//
// Run: `npm run test:integration -w apps/api -- chat-mark-read` (needs a local
// Supabase stack; skips cleanly without one). CI runs it in the advisory
// `api-integration-tests` job (docs/guides/testing.md §6a).

import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { SupabaseNotificationRepository } from '../../src/infrastructure/supabase/repositories/supabase-notification.repository';
import { SupabaseReadReceiptRepository } from '../../src/infrastructure/supabase/repositories/supabase-read-receipt.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

/** The local stack's database, as `supabase status` prints it. */
const LOCAL_DATABASE_URL =
  process.env.SUPABASE_DB_URL ??
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

describeIntegration('Marking a channel read against live PostgREST', () => {
  let supabase: FrappSupabaseClient;
  let receipts: SupabaseReadReceiptRepository;
  let notifications: SupabaseNotificationRepository;

  const chapterId = randomUUID();
  const otherChapterId = randomUUID();
  const reader = randomUUID();
  const sender = randomUUID();
  const channelId = randomUUID();
  const otherChannelId = randomUUID();
  const threadId = randomUUID();

  const at = (seconds: number) =>
    new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString();
  const READ_AT = at(60);

  const seed = async (table: string, rows: object[]) => {
    const { error } = await supabase.from(table as never).insert(rows as never);
    if (error) throw new Error(`seed ${table}: ${error.message}`);
  };

  const chat = (channel: string, thread?: string) => ({
    target: {
      screen: 'chat',
      channelId: channel,
      ...(thread ? { threadRootId: thread } : {}),
    },
  });

  /** One notification for each way a row can be in or out of a read. */
  const seedNotifications = async () => {
    const row = (title: string, extra: object) => ({
      chapter_id: chapterId,
      user_id: reader,
      title,
      body: 'hi',
      data: chat(channelId),
      created_at: at(10),
      read_at: null,
      ...extra,
    });
    await supabase
      .from('notifications')
      .delete()
      .in('chapter_id', [chapterId, otherChapterId]);
    await seed('notifications', [
      row('covered', {}),
      row('at the instant', { created_at: READ_AT }),
      row('newer', { created_at: at(61) }),
      row('already read', { read_at: at(5) }),
      row('other channel', { data: chat(otherChannelId) }),
      row('thread', { data: chat(channelId, threadId) }),
      row('not chat', {
        data: { target: { screen: 'chat_reports', channelId } },
      }),
      row('no target', { data: {} }),
      row('other member', { user_id: sender }),
      row('other chapter', { chapter_id: otherChapterId }),
    ]);
  };

  /** The titles of the rows this read cleared. */
  const cleared = async () => {
    const { data, error } = await supabase
      .from('notifications')
      .select('title, read_at')
      .in('chapter_id', [chapterId, otherChapterId]);
    if (error) throw new Error(error.message);
    return data
      .filter(
        (row) => row.read_at && Date.parse(row.read_at) === Date.parse(READ_AT),
      )
      .map((row) => row.title)
      .sort();
  };

  const markRead = (withPrevious: boolean, channel = channelId) =>
    receipts.markRead({
      channelId: channel,
      chapterId,
      userId: reader,
      readAt: READ_AT,
      withPrevious,
    });

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    receipts = new SupabaseReadReceiptRepository(supabase);
    notifications = new SupabaseNotificationRepository(supabase);
    await seed(
      'chapters',
      [chapterId, otherChapterId].map((id) => ({
        id,
        name: `mark-read-${id.slice(0, 8)}`,
        university: 'Integration Test University',
      })),
    );
    await seed(
      'users',
      [reader, sender].map((id) => ({
        id,
        supabase_auth_id: randomUUID(),
        email: `mark-read-${id}@example.test`,
        display_name: 'Reader',
      })),
    );
    await seed(
      'chat_channels',
      [channelId, otherChannelId].map((id) => ({
        id,
        chapter_id: chapterId,
        name: `c-${id.slice(0, 8)}`,
        type: 'PUBLIC',
      })),
    );
    await seed(
      'chat_messages',
      [1, 2, 3].map((n) => ({
        channel_id: channelId,
        sender_id: sender,
        content: `message ${n}`,
        type: 'TEXT',
        created_at: at(n),
      })),
    );
  });

  beforeEach(async () => {
    await supabase.from('channel_read_receipts').delete().eq('user_id', reader);
    await seedNotifications();
  });

  afterAll(async () => {
    if (!supabase) return;
    await supabase
      .from('chapters')
      .delete()
      .in('id', [chapterId, otherChapterId]);
    await supabase.from('users').delete().in('id', [reader, sender]);
  });

  it('stamps the receipt and clears exactly the rows the read covers', async () => {
    const result = await markRead(false);

    expect(result).toEqual({
      receipt: expect.objectContaining({
        channel_id: channelId,
        user_id: reader,
        hidden_at: null,
      }),
      previous: null,
      previousError: null,
      clearError: null,
    });
    expect(Date.parse(result.receipt.last_read_at)).toBe(Date.parse(READ_AT));
    await expect(cleared()).resolves.toEqual(['at the instant', 'covered']);
  });

  it('answers with the counts from before the stamp, then with none left', async () => {
    const first = await markRead(true);
    expect(first.previousError).toBeNull();
    expect(first.previous).toMatchObject({
      channel_id: channelId,
      unread_count: 3,
      last_read_at: null,
    });
    expect(Date.parse(first.previous!.first_unread_at!)).toBe(
      Date.parse(at(1)),
    );

    const second = await markRead(true);
    expect(second.previous).toMatchObject({
      unread_count: 0,
      first_unread_at: null,
    });
    expect(Date.parse(second.previous!.last_read_at!)).toBe(
      Date.parse(READ_AT),
    );
    // One receipt per member and channel, moved rather than added.
    expect(second.receipt.id).toBe(first.receipt.id);
  });

  it('returns a receipt in the shape a plain read of the row gives', async () => {
    const { receipt } = await markRead(false);
    const { data } = await supabase
      .from('channel_read_receipts')
      .select()
      .eq('id', receipt.id)
      .single();
    expect(receipt).toEqual(data);
  });

  it('clears nothing when the receipt fails', async () => {
    await expect(markRead(false, randomUUID())).rejects.toThrow(/foreign key/);
    await expect(cleared()).resolves.toEqual([]);
  });

  // Each broken in a transaction that is rolled back, so nothing else sees it.
  it.each([
    [
      'clear_error',
      `create or replace function public.clear_chat_channel_notifications(
         p_chapter_id uuid, p_user_id uuid, p_channel_id uuid,
         p_read_through timestamptz, p_thread_root_id uuid default null
       ) returns void language plpgsql as $$
       begin raise exception 'broken for this test'; end $$`,
    ],
    [
      'previous_error',
      `create or replace function public.get_channel_unread_counts(
         p_chapter_id uuid, p_user_id uuid, p_channel_id uuid default null
       ) returns table (
         channel_id uuid, unread_count bigint, mention_count bigint,
         last_read_at timestamptz, first_unread_at timestamptz
       ) language plpgsql as $$
       begin raise exception 'broken for this test'; end $$`,
    ],
  ])('keeps the receipt and names the failure in %s', async (key, breakIt) => {
    const admin = new Client({ connectionString: LOCAL_DATABASE_URL });
    await admin.connect();
    try {
      await admin.query('begin');
      await admin.query(breakIt);
      const { rows } = await admin.query<{
        answer: Record<string, unknown>;
      }>('select mark_channel_read($1, $2, $3, $4, true) as answer', [
        chapterId,
        reader,
        channelId,
        READ_AT,
      ]);
      expect(rows[0].answer).toMatchObject({
        receipt: { channel_id: channelId, user_id: reader },
        previous_error: null,
        clear_error: null,
        [key]: 'broken for this test',
      });
      const kept = await admin.query(
        'select 1 from channel_read_receipts where channel_id = $1 and user_id = $2',
        [channelId, reader],
      );
      expect(kept.rowCount).toBe(1);
    } finally {
      await admin.query('rollback');
      await admin.end();
    }
  });

  it('keeps the receipt when the clear runs into the statement timeout', async () => {
    const admin = new Client({ connectionString: LOCAL_DATABASE_URL });
    await admin.connect();
    try {
      await admin.query('begin');
      await admin.query(`create or replace function
        public.clear_chat_channel_notifications(
          p_chapter_id uuid, p_user_id uuid, p_channel_id uuid,
          p_read_through timestamptz, p_thread_root_id uuid default null
        ) returns void language sql as 'select pg_sleep(5)'`);
      await admin.query("set local statement_timeout = '300ms'");
      const { rows } = await admin.query<{
        answer: Record<string, unknown>;
      }>('select mark_channel_read($1, $2, $3, $4) as answer', [
        chapterId,
        reader,
        channelId,
        READ_AT,
      ]);
      expect(rows[0].answer).toMatchObject({
        receipt: { channel_id: channelId, user_id: reader },
        clear_error: expect.stringContaining('statement timeout'),
      });
    } finally {
      await admin.query('rollback');
      await admin.end();
    }
  });

  it('a thread read clears that thread’s rows only', async () => {
    await notifications.markChatChannelRead(
      reader,
      chapterId,
      channelId,
      READ_AT,
      threadId,
    );
    await expect(cleared()).resolves.toEqual(['thread']);
  });
});
