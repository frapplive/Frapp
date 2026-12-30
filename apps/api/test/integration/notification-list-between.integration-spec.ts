// The bell's second read, against real PostgREST.
//
// When rows about conversations between chapters are left out of a page, the
// page is read again without them. Which rows that read leaves out is one
// nested `or` filter over JSON paths and dates, which a fake client answers
// however it is told to, so it is checked here.
//
// Run: `npm run test:integration -w apps/api -- notification-list-between`
// (needs a local Supabase stack; skips cleanly without one).

import { randomUUID } from 'node:crypto';
import { SupabaseNotificationRepository } from '../../src/infrastructure/supabase/repositories/supabase-notification.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

describeIntegration('The bell without old words from other chapters', () => {
  let supabase: FrappSupabaseClient;
  let notifications: SupabaseNotificationRepository;

  const chapterId = randomUUID();
  const reader = randomUUID();
  const theo = randomUUID();
  const ana = randomUUID();
  const own = randomUUID();
  const presidents = randomUUID();
  const announcements = randomUUID();
  const lost = randomUUID();
  const waits = randomUUID();
  const answered = randomUUID();
  const SINCE = '2026-12-10T00:00:00.000Z';

  const seed = async (table: string, rows: object[]) => {
    const { error } = await supabase.from(table as never).insert(rows as never);
    if (error) throw new Error(`seed ${table}: ${error.message}`);
  };

  const row = (
    title: string,
    opens: string | { requestId: string },
    senderId: string,
    created_at: string,
    between = true,
  ) => ({
    chapter_id: chapterId,
    user_id: reader,
    title,
    body: title,
    created_at,
    data: {
      target: {
        screen: 'chat',
        ...(typeof opens === 'string' ? { channelId: opens } : opens),
      },
      senderId,
      ...(between ? { between: true } : {}),
    },
  });

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    notifications = new SupabaseNotificationRepository(supabase);
    await seed('users', [
      {
        id: reader,
        supabase_auth_id: randomUUID(),
        email: `${reader}@integration.test`,
        display_name: 'Reader',
      },
    ]);
    await seed('chapters', [
      { id: chapterId, name: 'Bell Chapter', university: 'Test U' },
    ]);
    await seed('notifications', [
      row('own chat', own, theo, '2026-12-01T00:00:00.000Z', false),
      row('no since', announcements, ana, '2026-12-01T00:00:01.000Z'),
      row('before since', presidents, ana, '2026-12-09T23:59:59.999Z'),
      row('at since', presidents, ana, SINCE),
      row('from someone blocked', presidents, theo, '2026-12-11T00:00:00.000Z'),
      row('job lost', lost, ana, '2026-12-12T00:00:00.000Z'),
      row('waits', { requestId: waits }, ana, '2026-12-13T00:00:00.000Z'),
      row('answered', { requestId: answered }, ana, '2026-12-14T00:00:00.000Z'),
    ]);
  });

  afterAll(async () => {
    await supabase.from('chapters').delete().eq('id', chapterId);
    await supabase.from('users').delete().eq('id', reader);
  });

  const titles = async (
    places: { channelId: string; since: string | null }[],
    withholdFrom: string[] = [],
    requests: string[] = [],
  ) =>
    (
      await notifications.findByUser(reader, chapterId, {
        limit: 10,
        between: { places, requests, withholdFrom },
      })
    ).map(({ title }) => title);

  it('keeps what each place reaches back to, and nothing from someone blocked', async () => {
    const places = [
      { channelId: presidents, since: SINCE },
      { channelId: announcements, since: null },
    ];

    await expect(titles(places, [theo])).resolves.toEqual([
      'at since',
      'no since',
      'own chat',
    ]);
    await expect(titles(places)).resolves.toContain('from someone blocked');
  });

  it('keeps only the chapter’s own for someone with no place left', async () => {
    await expect(titles([])).resolves.toEqual(['own chat']);
  });

  it('keeps a request that waits, for someone in no conversation too', async () => {
    await expect(titles([], [], [waits])).resolves.toEqual([
      'waits',
      'own chat',
    ]);
    await expect(
      titles([{ channelId: announcements, since: null }], [theo], [waits]),
    ).resolves.toEqual(['waits', 'no since', 'own chat']);
  });

  it('marks only the row of the request that was opened read', async () => {
    await notifications.markRequestRead(reader, chapterId, waits);
    const rows = await notifications.findByUser(reader, chapterId, {
      limit: 10,
    });
    expect(
      rows.filter(({ read_at }) => read_at).map(({ title }) => title),
    ).toEqual(['waits']);
  });
});
