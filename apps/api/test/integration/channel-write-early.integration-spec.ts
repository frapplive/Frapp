// Sending and marking read, with the channel looked up beside the session
// check (#8720).
//
// Both routes fetch the channel before their caller is checked, then judge it
// by the rules they always had. This sends real requests at a real stack and
// holds each refusal to what it was, with nothing written by a refused one.
//
// Run: `npm run test:integration -w apps/api -- channel-write-early` (needs a
// local Supabase stack; skips cleanly without one).

// The app validates these at import. Nothing here reaches Stripe.
process.env.STRIPE_SECRET_KEY ||= 'sk_test_dummy';
process.env.STRIPE_WEBHOOK_SECRET ||= 'whsec_test_dummy';

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import {
  closeApp,
  createServiceRoleClient,
  describeIntegration,
  type Person,
  seedRows,
  signUp,
} from './stack';
import { listenForTests } from '../helpers/listen-app';

describeIntegration('Channel writes from their early read', () => {
  let app: INestApplication;
  let supabase: FrappSupabaseClient;
  let member: Person;
  let outsider: Person;

  const chapterId = randomUUID();
  const otherChapterId = randomUUID();
  const role = randomUUID();
  const officerRole = randomUUID();
  const open = randomUUID();
  const officersOnly = randomUUID();
  const announcements = randomUUID();
  const elsewhere = randomUUID();

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    [member, outsider] = await Promise.all([
      signUp(supabase, 'Member'),
      signUp(supabase, 'Outsider'),
    ]);
    const seed = (table: string, rows: object[]) =>
      seedRows(supabase, table, rows);
    await seed(
      'chapters',
      [chapterId, otherChapterId].map((id) => ({
        id,
        name: `write-${id.slice(0, 8)}`,
        university: 'Integration Test University',
        subscription_status: 'active',
      })),
    );
    await seed('roles', [
      {
        id: role,
        chapter_id: chapterId,
        name: 'Brother',
        permissions: ['members:view'],
      },
      {
        id: officerRole,
        chapter_id: chapterId,
        name: 'President',
        permissions: ['*'],
      },
    ]);
    await seed('members', [
      { user_id: member.id, chapter_id: chapterId, role_ids: [role] },
      { user_id: outsider.id, chapter_id: otherChapterId, role_ids: [] },
    ]);
    const channel = (id: string, name: string, extra: object = {}) => ({
      id,
      chapter_id: chapterId,
      name,
      type: 'PUBLIC',
      ...extra,
    });
    await seed('chat_channels', [
      channel(open, 'general'),
      channel(officersOnly, 'officers', {
        type: 'ROLE_GATED',
        who_can_see: [`role:${officerRole}`],
      }),
      channel(announcements, 'announcements', { is_read_only: true }),
      channel(elsewhere, 'general', { chapter_id: otherChapterId }),
    ]);

    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication({ rawBody: true, logger: false });
    configureApp(app);
    await listenForTests(app);
  });

  afterAll(async () => {
    await closeApp(app);
    if (!supabase) return;
    await supabase
      .from('chapters')
      .delete()
      .in('id', [chapterId, otherChapterId]);
    for (const person of [member, outsider]) {
      if (!person) continue;
      await supabase.from('users').delete().eq('id', person.id);
      await supabase.auth.admin.deleteUser(person.authId);
    }
  });

  const post = async (person: Person, path: string, body: object = {}) =>
    (
      await request(app.getHttpServer())
        .post(`/v1/channels/${path}`)
        .set('Authorization', `Bearer ${person.token}`)
        .set('x-chapter-id', chapterId)
        .send(body)
    ).status;
  const send = (person: Person, channelId: string) =>
    post(person, `${channelId}/messages`, {
      content: 'hello',
      client_message_id: randomUUID(),
    });
  const markRead = (person: Person, channelId: string) =>
    post(person, `${channelId}/read`);
  const written = async (channelId: string) => {
    const [messages, receipts] = await Promise.all([
      supabase.from('chat_messages').select('id').eq('channel_id', channelId),
      supabase
        .from('channel_read_receipts')
        .select('user_id')
        .eq('channel_id', channelId),
    ]);
    if (messages.error) throw new Error(messages.error.message);
    if (receipts.error) throw new Error(receipts.error.message);
    return [messages.data.length, receipts.data.length];
  };

  it('lets a member send to and read a channel they are in', async () => {
    expect(await send(member, open)).toBe(201);
    expect(await markRead(member, open)).toBe(201);
    expect((await written(open))[0]).toBe(1);
  });

  it.each([
    ['another chapter’s channel', elsewhere, 404, 404],
    ['a channel that isn’t there', randomUUID(), 404, 404],
    ['a channel their roles leave out', officersOnly, 403, 403],
    ['a read-only channel, which they may still read', announcements, 403, 201],
  ])('answers for %s', async (_name, channelId, sent, marked) => {
    expect(await send(member, channelId)).toBe(sent);
    expect((await written(channelId))[0]).toBe(0);
    expect(await markRead(member, channelId)).toBe(marked);
    if (marked !== 201) expect(await written(channelId)).toEqual([0, 0]);
  });

  it('refuses someone outside the chapter', async () => {
    expect(await send(outsider, open)).toBe(403);
    expect(await markRead(outsider, open)).toBe(403);
  });
});
