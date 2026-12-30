import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PermissionsGuard } from '../src/interface/guards/permissions.guard';
import { GIF_SEARCH } from '#domain/adapters/gif-search.interface';
import { AllowAllGuard } from './helpers/guard-stubs.factory';
import { listenForTests } from './helpers/listen-app';
import {
  createTableAwareSupabaseMock,
  type SeededTables,
} from './helpers/supabase-mock.factory';

/**
 * A channel between chapters belongs to a council, so on the council's side it
 * looks like any other channel to a route that finds one by its tenant. Every
 * route that names a channel or a message is listed here as serving one or
 * refusing one, and is called both ways: from the council and from a chapter
 * with a place in it, by someone who holds every permission in both.
 *
 * A conversation between two people belongs to no chapter at all, so a route
 * that finds a channel by its tenant must miss it from both of theirs.
 *
 * A group with people of several is the same, and its people name it and leave
 * it.
 *
 * A request to start one is neither a channel nor a message, so every one of
 * these routes must miss its id, for the person it was sent to as well.
 */

const CHAPTER = '11111111-1111-4111-8111-111111111111';
const COUNCIL = '22222222-2222-4222-8222-222222222222';
const ME = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const JOB = '55555555-5555-4555-8555-555555555555';
const PLAIN = '66666666-6666-4666-8666-666666666666';
const JOB_MESSAGE = '77777777-7777-4777-8777-777777777777';
const PLAIN_MESSAGE = '88888888-8888-4888-8888-888888888888';
const CHAPTER_CHANNEL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHAPTER_MESSAGE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
/** A second chapter the caller is in, with a channel of its own. */
const SECOND = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SECOND_CHANNEL = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SECOND_MESSAGE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
/** A conversation between two people at two chapters. */
const DIRECT = '12121212-1212-4212-8212-121212121212';
const DIRECT_MESSAGE = '34343434-3434-4434-8434-343434343434';
/** A group of people at several chapters. */
const GROUP = '13131313-1313-4313-8313-131313131313';
const GROUP_MESSAGE = '35353535-3535-4535-8535-353535353535';
/** A request the caller was sent. */
const REQUEST = '56565656-5656-4656-8656-565656565656';
const SOME_ID = '99999999-9999-4999-8999-999999999999';

/** What a request names: a channel, a message in it, and that chapter's member. */
interface Ids {
  channel: string;
  message: string;
  member: string;
}
type Route = [
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  body?: (ids: Ids) => object,
];

const soon = new Date(Date.now() + 86_400_000).toISOString();
const inside = ({ message }: Ids) => ({ message_ids: [message] });

/** Routes a conversation between chapters has (`between-chapters.md`). */
const SERVED: Route[] = [
  ['get', '/v1/channels/{channel}/messages'],
  [
    'post',
    '/v1/channels/{channel}/messages',
    () => ({ content: 'Hi', client_message_id: SOME_ID }),
  ],
  ['get', '/v1/channels/{channel}/messages/attachments?message_ids={message}'],
  ['get', '/v1/channels/{channel}/messages/{message}/attachments'],
  ['patch', '/v1/channels/messages/{message}', () => ({ content: 'Fixed' })],
  ['delete', '/v1/channels/messages/{message}'],
  [
    'post',
    '/v1/channels/messages/{message}/actions',
    () => ({ action_type: 'reaction:👍' }),
  ],
  ['post', '/v1/channels/messages/{message}/unread'],
  ['post', '/v1/channels/{channel}/read'],
  [
    'post',
    '/v1/channels/{channel}/upload-url',
    () => ({ filename: 'a.pdf', content_type: 'application/pdf' }),
  ],
  [
    'post',
    '/v1/channels/{channel}/upload-urls',
    () => ({ files: [{ filename: 'a.pdf', content_type: 'application/pdf' }] }),
  ],
  [
    'put',
    '/v1/channels/{channel}/notification-preference',
    () => ({ level: 'mentions' }),
  ],
  ['delete', '/v1/channels/{channel}/notification-preference'],
  ['put', '/v1/channels/{channel}/mute', () => ({ minutes: 60 })],
  ['delete', '/v1/channels/{channel}/mute'],
  ['get', '/v1/channels/{channel}/threads/followed'],
  ['get', '/v1/channels/{channel}/threads/{message}'],
  ['get', '/v1/channels/{channel}/threads/{message}/messages'],
  [
    'put',
    '/v1/channels/{channel}/threads/{message}/follow',
    () => ({ state: 'following' }),
  ],
  ['post', '/v1/channels/{channel}/threads/{message}/read'],
  ['post', '/v1/polls/{message}/close'],
  ['post', '/v1/gifs/favorites/messages/{message}'],
];

/** Every other route that names a channel or a message in one. */
const REFUSED: Route[] = [
  ['get', '/v1/channels/{channel}'],
  ['patch', '/v1/channels/{channel}', () => ({ name: 'mine-now' })],
  ['delete', '/v1/channels/{channel}'],
  [
    'put',
    '/v1/channels/order',
    ({ channel }) => ({ category_id: null, channel_ids: [channel] }),
  ],
  [
    'put',
    '/v1/channels/{channel}/display-lock',
    () => ({ display_locked: true }),
  ],
  ['put', '/v1/channels/{channel}/name', () => ({ name: 'mine-now' })],
  ['post', '/v1/channels/{channel}/leave'],
  ['get', '/v1/channels/{channel}/members'],
  ['post', '/v1/channels/{channel}/members', () => ({ user_id: OTHER })],
  ['delete', `/v1/channels/{channel}/members/${OTHER}`],
  ['get', '/v1/channels/{channel}/access-names'],
  ['get', '/v1/channels/{channel}/open'],
  ['get', '/v1/channels/mention-roles?channel_id={channel}'],
  ['get', '/v1/channels/{channel}/pins'],
  ['post', '/v1/channels/messages/{message}/pin'],
  ['delete', '/v1/channels/messages/{message}/pin'],
  ['get', '/v1/channels/{channel}/important'],
  ['post', '/v1/channels/{channel}/important/dismiss'],
  ['post', '/v1/channels/{channel}/important/seen', inside],
  [
    'put',
    '/v1/channels/messages/{message}/flag',
    () => ({ flag: 'important' }),
  ],
  ['delete', '/v1/channels/messages/{message}/flag'],
  ['post', '/v1/channels/{channel}/messages/avatars', inside],
  [
    'get',
    '/v1/channels/{channel}/messages/link-preview-images?message_ids={message}',
  ],
  ['delete', '/v1/channels/messages/{message}/link-preview'],
  [
    'post',
    '/v1/channels/messages/{message}/forward',
    ({ channel }) => ({ channel_id: channel }),
  ],
  ['post', '/v1/channels/messages/{message}/close'],
  [
    'post',
    '/v1/channels/messages/{message}/schedule',
    () => ({ option_id: 'a', event_id: SOME_ID }),
  ],
  ['get', '/v1/channels/messages/{message}/form-response'],
  [
    'put',
    '/v1/channels/messages/{message}/form-response',
    () => ({ answers: {} }),
  ],
  ['get', '/v1/channels/messages/{message}/form-responses'],
  ['get', '/v1/chat-backgrounds/channels/{channel}'],
  [
    'put',
    '/v1/chat-backgrounds/channels/{channel}',
    () => ({ background: 'midnight' }),
  ],
  ['put', '/v1/chat-sidebar/pins/{channel}'],
  ['put', '/v1/members/{member}/chat-mutes/{channel}', () => ({})],
  ['delete', '/v1/members/{member}/chat-mutes/{channel}'],
  [
    'post',
    '/v1/scheduled-messages',
    ({ channel }) => ({ channel_id: channel, content: 'Hi', send_at: soon }),
  ],
  ['put', '/v1/reminders/messages/{message}', () => ({ remind_at: soon })],
  ['get', '/v1/albums/channels/{channel}/album'],
  ['put', '/v1/albums/channels/{channel}/album', () => ({ following: true })],
  ['get', '/v1/albums/channels/{channel}/photos'],
  ['get', '/v1/activity/links?channel_id={channel}'],
  ['get', '/v1/polls/{message}'],
  ['post', '/v1/polls/{message}/vote', () => ({ option_indexes: [0] })],
  ['put', '/v1/rush/settings', ({ channel }) => ({ card_channel_id: channel })],
];
/** They name one and open none: each is the caller's own row, or retired. */
const NEITHER = [
  'DELETE /v1/reminders/messages/{}',
  'DELETE /v1/chat-sidebar/pins/{}',
  'POST /v1/bookmarks/messages/{}',
  'DELETE /v1/bookmarks/messages/{}',
];

function seed(): SeededTables {
  const tenant = (id: string, kind: string) => ({
    id,
    name: kind,
    kind,
    subscription_status: 'active',
    past_due_since: null,
    enabled_modules: null,
  });
  const member = (user: string, chapter: string) => ({
    id: `${user.slice(0, 24)}${chapter.slice(24)}`,
    user_id: user,
    chapter_id: chapter,
    role_ids: [`all-${chapter}`],
    custom_role_ids: [],
  });
  const channel = (id: string, type: string, chapter: string | null) => ({
    id,
    chapter_id: chapter,
    name: 'presidents',
    description: null,
    type,
    council_job: type === 'COUNCIL_JOB' ? 'president' : null,
    member_ids: null,
    who_can_see: null,
    who_can_post: null,
    required_permissions: null,
    category_id: null,
    is_read_only: false,
    is_default: false,
    is_audit_log: false,
    display_locked: false,
    archived_at: null,
    default_notification_level: null,
    created_at: '2026-01-01T00:00:00.000Z',
    created_by: null,
  });
  const message = (id: string, channelId: string) => ({
    id,
    channel_id: channelId,
    sender_id: ME,
    content: 'Hello',
    type: 'TEXT',
    kind: 'text',
    payload: {},
    metadata: {},
    mentions: [],
    reply_to_id: null,
    thread_root_id: null,
    is_pinned: false,
    is_deleted: false,
    flag: null,
    created_at: '2026-01-02T00:00:00.000Z',
  });
  return {
    users: [
      {
        id: ME,
        supabase_auth_id: 'auth-me',
        email: 'me@example.com',
        display_name: 'Me',
      },
      { id: OTHER, supabase_auth_id: 'auth-other', display_name: 'Other' },
    ],
    members: [
      member(ME, CHAPTER),
      member(ME, COUNCIL),
      member(OTHER, COUNCIL),
      member(OTHER, CHAPTER),
      member(ME, SECOND),
      member(OTHER, SECOND),
    ],
    roles: [CHAPTER, COUNCIL, SECOND].map((chapter) => ({
      id: `all-${chapter}`,
      chapter_id: chapter,
      name: 'President',
      permissions: ['*'],
    })),
    chapters: [
      tenant(CHAPTER, 'chapter'),
      tenant(COUNCIL, 'council'),
      tenant(SECOND, 'chapter'),
    ],
    chat_channels: [
      channel(JOB, 'COUNCIL_JOB', COUNCIL),
      channel(PLAIN, 'PUBLIC', COUNCIL),
      channel(CHAPTER_CHANNEL, 'PUBLIC', CHAPTER),
      channel(SECOND_CHANNEL, 'PUBLIC', SECOND),
      channel(DIRECT, 'SHARED_DM', null),
      channel(GROUP, 'SHARED_GROUP', null),
    ],
    chat_messages: [
      message(JOB_MESSAGE, JOB),
      message(PLAIN_MESSAGE, PLAIN),
      message(CHAPTER_MESSAGE, CHAPTER_CHANNEL),
      message(SECOND_MESSAGE, SECOND_CHANNEL),
      message(DIRECT_MESSAGE, DIRECT),
      message(GROUP_MESSAGE, GROUP),
    ],
    chat_message_requests: [
      {
        id: REQUEST,
        from_user_id: OTHER,
        from_chapter_id: SECOND,
        to_user_id: ME,
        to_chapter_id: CHAPTER,
        words: 'Hello',
        client_message_id: SOME_ID,
        state: 'waiting',
        channel_id: null,
        sent_at: '2026-01-02T00:00:00.000Z',
      },
    ],
  };
}

/** What both kinds of chapter route answer for a channel that isn't theirs. */
const NOT_FOUND = /^(Channel|Message) not found$/;

describe('channels between chapters (e2e)', () => {
  let app: INestApplication;
  let tables: SeededTables;
  /** Whether the caller has their place in what lies between chapters. */
  let seated: boolean;

  async function boot() {
    tables = seed();
    seated = true;
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider('SUPABASE_CLIENT')
      .useValue(
        createTableAwareSupabaseMock({
          authUser: { id: 'auth-me', email: 'me@example.com' },
          claims: null,
          tables,
          rpcs: {
            // The caller has a place in it from both sides.
            chat_shared_seats: ({ p_channel_ids: ids, p_chapter_id }) =>
              (tables.chat_channels ?? [])
                .filter(
                  ({ id }) =>
                    seated &&
                    (id === DIRECT ||
                      id === GROUP ||
                      (id === JOB && p_chapter_id !== SECOND)),
                )
                .filter(({ id }) => !ids || (ids as unknown[]).includes(id))
                .map((channel) => ({
                  channel,
                  since: null,
                  council: channel.id === JOB ? p_chapter_id === COUNCIL : null,
                  stopped: false,
                  closed: false,
                  texts_left: null,
                })),
            mark_channel_read: () => ({ receipt: {} }),
            name_shared_group: () => true,
            leave_shared_group: () => true,
          },
        }),
      )
      .overrideProvider(GIF_SEARCH)
      .useValue({ isConfigured: () => true })
      .overrideGuard(PermissionsGuard)
      .useClass(AllowAllGuard)
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await listenForTests(app);
  }

  const memberOf = (chapter: string) =>
    `${OTHER.slice(0, 24)}${chapter.slice(24)}`;
  const between = (chapter: string): Ids => ({
    channel: JOB,
    message: JOB_MESSAGE,
    member: memberOf(chapter),
  });
  const direct = (chapter: string): Ids => ({
    channel: DIRECT,
    message: DIRECT_MESSAGE,
    member: memberOf(chapter),
  });
  const group = (chapter: string): Ids => ({
    channel: GROUP,
    message: GROUP_MESSAGE,
    member: memberOf(chapter),
  });
  const OWN: Record<string, Omit<Ids, 'member'>> = {
    [CHAPTER]: { channel: CHAPTER_CHANNEL, message: CHAPTER_MESSAGE },
    [COUNCIL]: { channel: PLAIN, message: PLAIN_MESSAGE },
    [SECOND]: { channel: SECOND_CHANNEL, message: SECOND_MESSAGE },
  };
  /** The same tenant's own channel, for a request that should get through. */
  const ordinary = (chapter: string): Ids => ({
    ...OWN[chapter],
    member: memberOf(chapter),
  });

  async function call(
    [method, path, body]: Route,
    chapter: string,
    ids: Ids,
    change: (seeded: SeededTables) => void = () => undefined,
  ) {
    for (const table of Object.keys(tables)) delete tables[table];
    Object.assign(tables, seed());
    change(tables);
    const url = path.replace(/\{(\w+)\}/g, (_, id: keyof Ids) => ids[id]);
    const sent = request(app.getHttpServer())
      [method](url)
      .set('authorization', 'Bearer t')
      .set('x-chapter-id', chapter);
    return body ? sent.send(body(ids)) : sent;
  }
  const row = (table: string, id: string) =>
    tables[table].find((found) => found.id === id);

  async function expectNotFound(route: Route, tenant: string, ids: Ids) {
    const refused = await call(route, tenant, ids);
    expect(refused.status).toBe(404);
    // A message that isn't there names itself, never a channel, so neither
    // does this one: that would say it exists.
    expect(refused.body.message).toMatch(
      /\/(messages|polls)\/\{message\}/.test(route[1]) &&
        !route[1].includes('{channel}')
        ? /^Message not found$/
        : NOT_FOUND,
    );
    const untouched = seed();
    expect(tables.chat_channels).toEqual(untouched.chat_channels);
    expect(tables.chat_messages).toEqual(untouched.chat_messages);
  }

  describe('are refused by', () => {
    beforeAll(boot);
    afterAll(() => app.close());

    it.each(REFUSED)('%s %s', async (...route) => {
      for (const tenant of [CHAPTER, COUNCIL]) {
        const control = await call(route, tenant, ordinary(tenant));
        // A route councils don't have: nothing to refuse from that side.
        if (control.body.code === 'chapter.context.invalid') {
          expect(tenant).toBe(COUNCIL);
          continue;
        }
        expect(control.status).not.toBe(401);
        expect(String(control.body.message)).not.toMatch(NOT_FOUND);

        await expectNotFound(route, tenant, between(tenant));
      }
    });
  });

  describe('are served from both sides by', () => {
    beforeAll(boot);
    afterAll(() => app.close());

    it.each(SERVED)('%s %s', async (...route) => {
      for (const tenant of [CHAPTER, COUNCIL]) {
        const control = await call(route, tenant, ordinary(tenant));
        const served = await call(route, tenant, between(tenant));
        expect(served.status).not.toBe(401);
        expect(served.status).not.toBe(404);
        expect(served.status).toBe(control.status);
        // Whatever it wrote, the channel is still the council's.
        expect(row('chat_channels', JOB)).toEqual(
          seed().chat_channels.find(({ id }) => id === JOB),
        );
      }
    });
  });

  /** Leaving one is hiding it, which its two people can. */
  const LEAVE = '/v1/channels/{channel}/leave';
  const NAME = '/v1/channels/{channel}/name';
  /** Neither has threads to follow or read. */
  const THREADS = '/v1/channels/{channel}/threads/';

  describe.each([
    ['two people', direct, [LEAVE]],
    ['several', group, [LEAVE, NAME]],
  ])('of %s are refused by', (_, conversation, theirs) => {
    beforeAll(boot);
    afterAll(() => app.close());

    it.each(REFUSED.filter(([, path]) => !theirs.includes(path)))(
      '%s %s',
      async (...route) => {
        for (const tenant of [CHAPTER, SECOND]) {
          const control = await call(route, tenant, ordinary(tenant));
          expect(control.status).not.toBe(401);
          expect(String(control.body.message)).not.toMatch(NOT_FOUND);
          await expectNotFound(route, tenant, conversation(tenant));
        }
      },
    );
  });

  it('a group is named and left from both sides, and answers no more than its name', async () => {
    await boot();
    for (const tenant of [CHAPTER, SECOND]) {
      const named = await call(
        ['put', NAME, () => ({ name: 'Formal' })],
        tenant,
        group(tenant),
      );
      expect([named.status, named.body]).toEqual([
        200,
        { id: GROUP, name: 'Formal' },
      ]);
      const left = await call(['post', LEAVE], tenant, group(tenant));
      expect(left.status).toBe(201);
    }
    await app.close();
  });

  describe.each([
    ['two people', direct],
    ['several', group],
  ])('of %s are served from both sides by', (_, conversation) => {
    beforeAll(boot);
    afterAll(() => app.close());

    it.each(SERVED)('%s %s', async (...route) => {
      for (const tenant of [CHAPTER, SECOND]) {
        const control = await call(route, tenant, ordinary(tenant));
        const ids = conversation(tenant);
        const served = await call(route, tenant, ids);
        expect(control.status).not.toBe(401);
        expect(served.status).toBe(
          route[0] !== 'get' && route[1].startsWith(THREADS)
            ? 400
            : control.status,
        );
        expect(row('chat_channels', ids.channel)).toEqual(
          seed().chat_channels.find(({ id }) => id === ids.channel),
        );
      }
    });
  });

  describe.each([
    ['two people', 'a chapter of one of them', CHAPTER, direct],
    ['two people', 'a council', COUNCIL, direct],
    ['several', 'a chapter of one of them', CHAPTER, group],
    ['several', 'a council', COUNCIL, group],
  ])('of %s are not there for anyone else in %s, by', (...of) => {
    const [, , tenant, conversation] = of;
    beforeAll(async () => {
      await boot();
      seated = false;
    });
    afterAll(() => app.close());

    it.each([...SERVED, ...REFUSED])('%s %s', async (...route) => {
      const refused = await call(route, tenant, conversation(tenant));
      // A route councils don't have answers before it looks for anything.
      if (tenant === COUNCIL && refused.status === 403) {
        expect(refused.body.code).toBe('chapter.context.invalid');
        return;
      }
      await expectNotFound(route, tenant, conversation(tenant));
    });
  });

  describe('miss a request someone was sent, by', () => {
    beforeAll(boot);
    afterAll(() => app.close());

    it.each([...SERVED, ...REFUSED])('%s %s', async (...route) => {
      const member = memberOf(CHAPTER);
      await expectNotFound(route, CHAPTER, {
        channel: REQUEST,
        message: REQUEST,
        member,
      });
      if (!route[1].includes('{message}')) return;
      // Named as a message in a conversation they have, it is one nobody wrote.
      const answer = async (message: string) => {
        const res = await call(route, CHAPTER, {
          channel: DIRECT,
          message,
          member,
        });
        expect(tables.chat_message_requests).toEqual(
          seed().chat_message_requests,
        );
        const said = { ...res.body, requestId: null };
        return [res.status, JSON.stringify(said).replaceAll(message, 'its id')];
      };
      expect(await answer(REQUEST)).toEqual(await answer(SOME_ID));
    });
  });

  it('a poll closes whether or not the caller’s own chapter has Polls on', async () => {
    await boot();
    const close = (ids: Ids) =>
      call(['post', '/v1/polls/{message}/close'], CHAPTER, ids, (seeded) => {
        for (const tenant of seeded.chapters) {
          tenant.enabled_modules = { polls: false };
        }
        for (const message of seeded.chat_messages) message.kind = 'poll';
      });
    const own = await close(ordinary(CHAPTER));
    expect(own.body.code).toBe('chapter.module.disabled');
    const there = await close(between(CHAPTER));
    expect(there.status).toBe(201);
    expect(row('chat_messages', JOB_MESSAGE)).toMatchObject({
      payload: { closed_by: ME },
    });
    await app.close();
  });

  it('every route that names a channel or a message says which it is', () => {
    const { paths } = JSON.parse(
      readFileSync(join(__dirname, '../openapi.json'), 'utf8'),
    ) as { paths: Record<string, Record<string, unknown>> };
    const shape = (method: string, path: string) =>
      `${method.toUpperCase()} ${path
        .replace(/\?.*/, '')
        .replace(/\{\w+\}|[0-9a-f]{8}-[0-9a-f-]{27}/g, '{}')}`;
    const named =
      /^\/v1\/channels\/(\{|messages\/\{|order)|\/channels\/\{|\/messages\/\{|\{(channelId|messageId)\}/;
    const asked = Object.entries(paths)
      .filter(([path]) => named.test(path))
      .flatMap(([path, methods]) =>
        Object.keys(methods).map((method) => shape(method, path)),
      );
    const said = new Set([
      ...[...SERVED, ...REFUSED].map(([method, path]) => shape(method, path)),
      ...NEITHER,
    ]);
    expect(asked.length).toBeGreaterThan(50);
    expect(asked.filter((route) => !said.has(route))).toEqual([]);
  });
});
