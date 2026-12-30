// How many calls a busy route may make (#8695).
//
// Each call to the database is a round trip the member waits for, about 57 ms
// on production, and a needless one is invisible in review: the answer is the
// same, only later. This boots the real app against a real stack, makes each
// request as a signed-in member, and holds it to a number.
//
// A number may go down freely. Raising one means a busy route got slower for
// everyone, so say why in the pull request that does it.
//
// Run: `npm run test:integration -w apps/api -- request-trip-limits` (needs a
// local Supabase stack; skips cleanly without one). CI runs it on every API change
// (docs/guides/testing.md §6a).

// The app validates these at import. Nothing here reaches Stripe.
process.env.STRIPE_SECRET_KEY ||= 'sk_test_dummy';
process.env.STRIPE_WEBHOOK_SECRET ||= 'whsec_test_dummy';

import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import {
  BOOTSTRAP_SECTION_NAMES,
  type BootstrapSectionName,
} from '../../src/application/services/bootstrap.service';
import { configureApp } from '../../src/bootstrap';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import {
  closeApp,
  createServiceRoleClient,
  describeIntegration,
} from './stack';
import { listenForTests } from '../helpers/listen-app';

/**
 * What the guards ask, on every route alike. A read may be answered from a
 * copy held for a few seconds instead (#7465), so these come and go with
 * timing and are left out of a route's own number.
 */
const CHECKS = new Set([
  'auth /auth/v1/user',
  'auth /auth/v1/.well-known/jwks.json',
  'db /rest/v1/rpc/get_request_context',
  'db /rest/v1/rpc/member_session_alive',
]);

/**
 * What the apps ask for around the page, in a startup request of its own that
 * the screen doesn't wait for (`AROUND_SECTIONS` in the SDK's
 * `first-screen-batch.ts`, #9459).
 */
const AROUND: BootstrapSectionName[] = [
  'event_types',
  'channel_meetings',
  'council_events',
  'events_now',
  'needs_you',
  'my_open_tasks',
  'threads',
  'shared_conversations',
  'scheduled_messages',
  'chat_timeout',
  'ai_consent',
];
const SHELL_AND_PAGE = BOOTSTRAP_SECTION_NAMES.filter(
  (name) => !AROUND.includes(name),
);

describeIntegration('Calls per request on the busy routes', () => {
  let app: INestApplication;
  let supabase: FrappSupabaseClient;
  let token: string;
  let authUserId: string;
  const logged: { path: string; calls: string[] }[] = [];

  const chapterId = randomUUID();
  const userId = randomUUID();
  const roleId = randomUUID();
  const channelId = randomUUID();
  const messageId = randomUUID();

  const seed = async (table: string, rows: object) => {
    const { error } = await supabase.from(table as never).insert(rows as never);
    if (error) throw new Error(`seed ${table}: ${error.message}`);
  };

  /** Makes the request and answers every call it made to Supabase. */
  const callsOf = async (
    method: 'get' | 'post',
    path: string,
    body?: object,
  ): Promise<string[]> => {
    logged.length = 0;
    const response = await request(app.getHttpServer())
      [method](`/v1/${path}`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-chapter-id', chapterId)
      .send(body);
    expect([path, response.status]).toEqual([
      path,
      method === 'get' ? 200 : 201,
    ]);
    const line = logged.find(
      (entry) => entry.path === `/v1/${path.split('?')[0]}`,
    );
    if (!line) throw new Error(`no trip count logged for ${path}`);
    return line.calls;
  };

  /** The same, without the guards' checks. */
  const handlerCalls = async (...args: Parameters<typeof callsOf>) =>
    (await callsOf(...args)).filter((call) => !CHECKS.has(call));

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    const email = `trips-${userId}@example.test`;
    const password = randomUUID();
    const created = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error) throw created.error;
    authUserId = created.data.user.id;
    // A client of its own: signing in on `supabase` would drop its service role.
    const session = await createServiceRoleClient().auth.signInWithPassword({
      email,
      password,
    });
    if (session.error) throw session.error;
    token = session.data.session.access_token;

    await seed('chapters', {
      id: chapterId,
      name: `trips-${chapterId.slice(0, 8)}`,
      university: 'Integration Test University',
      subscription_status: 'active',
    });
    await seed('users', {
      id: userId,
      supabase_auth_id: authUserId,
      email,
      display_name: 'Trip Counter',
    });
    await seed('roles', {
      id: roleId,
      chapter_id: chapterId,
      name: 'President',
      permissions: ['*'],
    });
    await seed('members', {
      user_id: userId,
      chapter_id: chapterId,
      role_ids: [roleId],
    });
    await seed('chat_channels', {
      id: channelId,
      chapter_id: chapterId,
      name: 'general',
      type: 'PUBLIC',
    });
    await seed('chat_messages', {
      id: messageId,
      channel_id: channelId,
      sender_id: userId,
      content: 'hello',
      type: 'TEXT',
    });
    // One the Important strip counts, so an open asks which were seen (#8804).
    await seed('chat_messages', {
      channel_id: channelId,
      sender_id: null,
      author_name: 'Someone',
      content: 'read this',
      type: 'TEXT',
      flag: 'important',
      flagged_at: new Date().toISOString(),
    });

    process.env.LOG_REQUEST_TRIPS = '1';
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    jest.spyOn(Logger.prototype, 'log').mockImplementation((line: unknown) => {
      if (typeof line === 'string' && line.startsWith('{"method"')) {
        logged.push(JSON.parse(line) as (typeof logged)[number]);
      }
    });
    await listenForTests(app);
  }, 60_000);

  afterAll(async () => {
    delete process.env.LOG_REQUEST_TRIPS;
    await closeApp(app);
    if (!supabase) return;
    await supabase.from('chapters').delete().eq('id', chapterId);
    await supabase.from('users').delete().eq('id', userId);
    if (authUserId) await supabase.auth.admin.deleteUser(authUserId);
  });

  /** The most calls each handler may make, once the checks have passed. */
  const LIMITS: [
    label: string,
    limit: number,
    send: () => Promise<string[]>,
  ][] = [
    [
      'open a channel',
      1,
      () => handlerCalls('get', `channels/${channelId}/open`),
    ],
    [
      'page of messages',
      3,
      () => handlerCalls('get', `channels/${channelId}/messages`),
    ],
    ['channel list', 1, () => handlerCalls('get', 'channels')],
    ['unread counts', 3, () => handlerCalls('get', 'channels/unread')],
    ['latest messages', 3, () => handlerCalls('get', 'channels/latest')],
    ['tasks', 1, () => handlerCalls('get', 'tasks')],
    ['files', 1, () => handlerCalls('get', 'documents?minutes=true')],
    ['document folders', 1, () => handlerCalls('get', 'documents/folders')],
    // The one call, the documents list (#7606), and the account sync a session's
    // first request starts, which nothing waits on.
    [
      'startup data',
      3,
      () =>
        handlerCalls('get', `bootstrap?include=${SHELL_AND_PAGE.join(',')}`),
    ],
    // Each part makes its own route's calls, all at once. Before #9459 they
    // were eleven requests, each with its own checks on top.
    [
      'startup data around the page',
      25,
      () => handlerCalls('get', `bootstrap?include=${AROUND.join(',')}`),
    ],
    // The channel, then the read itself.
    [
      'mark a channel read',
      2,
      () => handlerCalls('post', `channels/${channelId}/read?previous=true`),
    ],
    // The channel, then the message.
    [
      'send a message',
      2,
      async () => {
        // The chapter's first message also records that milestone, once.
        await handlerCalls('post', `channels/${channelId}/messages`, {
          content: 'first',
          client_message_id: randomUUID(),
        });
        return handlerCalls('post', `channels/${channelId}/messages`, {
          content: 'second',
          client_message_id: randomUUID(),
        });
      },
    ],
    [
      'react to a message',
      4,
      () =>
        handlerCalls('post', `channels/messages/${messageId}/actions`, {
          action_type: 'reaction:👍',
        }),
    ],
  ];

  it.each(LIMITS)('%s: at most %i', async (_, limit, send) => {
    const calls = await send();
    expect(calls.length).toBeGreaterThan(0);
    // Compared as a list, so a failure names the calls and not only a number.
    expect(calls.slice(limit)).toEqual([]);
  });

  it('a write’s checks are one session check and one read', async () => {
    const calls = await callsOf('post', `channels/${channelId}/read`);
    expect(calls.filter((call) => CHECKS.has(call)).sort()).toEqual([
      'auth /auth/v1/user',
      'db /rest/v1/rpc/get_request_context',
    ]);
  });
});
