// Startup data answered from its early read, against the real SQL (#8721).
//
// `read_first_screen` fetches the rows of every section asked for beside the
// session check, and the sections take them up under the keys their
// repositories read. This holds each section to the answer its separate reads
// give, and to making none of them.
//
// Run: `npm run test:integration -w apps/api -- first-screen-early` (needs a
// local Supabase stack; skips cleanly without one). CI runs it on every API change
// (docs/guides/testing.md §6a).

// The app validates these at import. Nothing here reaches Stripe.
process.env.STRIPE_SECRET_KEY ||= 'sk_test_dummy';
process.env.STRIPE_WEBHOOK_SECRET ||= 'whsec_test_dummy';
// AI consent is only answered by a server that has AI. Nothing here calls it.
process.env.ANTHROPIC_API_KEY ||= 'test_dummy';

import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import {
  BOOTSTRAP_SECTION_NAMES,
  BOOTSTRAP_SECTION_PARTS,
  type BootstrapSectionName,
  BootstrapService,
} from '../../src/application/services/bootstrap.service';
import { INBOX_FIRST_PAGE_SIZE, TASK_LIST_PAGE_SIZE } from '@repo/validation';
import { configureApp } from '../../src/bootstrap';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { readFirstScreenEarly } from '../../src/infrastructure/supabase/first-screen-early-read';
import {
  closeApp,
  createServiceRoleClient,
  describeIntegration,
  type Person,
  seedRows,
  signUp,
  withoutTokens,
} from './stack';
import { listenForTests } from '../helpers/listen-app';

const EARLY_READ = 'db /rest/v1/rpc/read_first_screen';

/**
 * Sections the early read has no rows for: each does its own route's reads.
 * The documents list has a function of its own (#7606), and the rest sit
 * around the page (#9459).
 */
const READS_FOR_ITSELF: ReadonlySet<BootstrapSectionName> = new Set([
  'documents',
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
]);

/** The route each section stands in for, as the clients ask for it. */
const OWN_ROUTE: Record<BootstrapSectionName, string> = {
  user: '/users/me',
  permissions: '/users/me/permissions',
  legal_acceptance: '/users/me/legal-acceptance',
  whats_new: '/users/me/whats-new',
  new_frapp_preview: '/users/me/new-frapp',
  release_ring: '/users/me/release-ring',
  chapters: '/chapters',
  current_chapter: '/chapters/current',
  settings: '/settings',
  channels: '/channels',
  channel_unread: '/channels/unread',
  channel_categories: '/channels/categories/list',
  channel_notification_preferences: '/channels/notification-preferences',
  mention_roles: '/channels/mention-roles',
  chat_sidebar: '/chat-sidebar',
  chat_blocks: '/chat/blocks',
  chat_background_default: '/chat-backgrounds/default',
  gif_availability: '/gifs/availability',
  bookmarks: '/bookmarks',
  roles: '/roles',
  events: '/events',
  geofences: '/geofences',
  documents: '/documents',
  documents_any: '/documents/any',
  member_roster: '/members/roster',
  notifications: `/notifications?limit=${INBOX_FIRST_PAGE_SIZE}`,
  event_types: '/event-types',
  channel_meetings: '/events/channel-meetings',
  council_events: '/council-events',
  events_now: '/activity/now',
  needs_you: '/activity/needs-you',
  my_open_tasks: `/tasks?scope=mine_open&limit=${TASK_LIST_PAGE_SIZE}`,
  threads: '/threads',
  shared_conversations: '/shared-conversations',
  scheduled_messages: '/scheduled-messages',
  chat_timeout: '/chat/timeout',
  ai_consent: '/ai/consent',
};

/** What the guards ask; `request-trip-limits` says why these are left out. */
const CHECKS = new Set([
  'auth /auth/v1/user',
  'auth /auth/v1/.well-known/jwks.json',
  'db /rest/v1/rpc/get_request_context',
  'db /rest/v1/rpc/member_session_alive',
]);

describeIntegration('Startup data from its early read', () => {
  let app: INestApplication;
  let supabase: FrappSupabaseClient;
  /** Blocks a member, is in a group and in two chapters. */
  let viewer: Person;
  let officer: Person;
  let blocked: Person;
  let outsider: Person;
  /** Not named yet. */
  let newcomer: Person;
  const logged: { path: string; calls: string[] }[] = [];

  const chapterId = randomUUID();
  const secondChapterId = randomUUID();
  const memberRole = randomUUID();
  const officerRole = randomUUID();
  const pledgeClass = randomUUID();
  const general = randomUUID();
  const house = randomUUID();
  const officers = randomUUID();
  const dm = randomUUID();
  const houseAlbum = randomUUID();

  const seed = (table: string, rows: object[]) =>
    seedRows(supabase, table, rows);

  const at = (minutes: number) =>
    new Date(Date.UTC(2026, 0, 1) + minutes * 60_000).toISOString();

  const seedPeople = async () => {
    await seed(
      'chapters',
      [chapterId, secondChapterId].map((id) => ({
        id,
        name: `first-${id.slice(0, 8)}`,
        university: 'Integration Test University',
        subscription_status: 'active',
      })),
    );
    // The database gives a new chapter its current one.
    await seed('tenant_slugs', [
      {
        slug: `old-${chapterId.slice(0, 8)}`,
        chapter_id: chapterId,
        retired_at: at(0),
      },
    ]);
    await seed('roles', [
      {
        id: memberRole,
        chapter_id: chapterId,
        name: 'Brother',
        permissions: ['members:view'],
        display_order: 2,
      },
      {
        id: officerRole,
        chapter_id: chapterId,
        name: 'President',
        permissions: ['*'],
        display_order: 1,
      },
    ]);
    await seed('role_tiers', [
      { chapter_id: chapterId, position: 1, name: 'Actives' },
    ]);
    // The database makes the group that goes with a pledge class.
    await seed('chapter_pledge_classes', [
      { id: pledgeClass, chapter_id: chapterId, name: 'Alpha', position: 0 },
    ]);
    const member = (person: Person, role: string, extra: object = {}) => ({
      user_id: person.id,
      chapter_id: chapterId,
      role_ids: [role],
      pledge_class_id: null,
      ...extra,
    });
    await seed('members', [
      member(viewer, memberRole, { pledge_class_id: pledgeClass }),
      member(blocked, memberRole),
      member(officer, officerRole),
      member(newcomer, memberRole),
      {
        ...member(viewer, memberRole),
        chapter_id: secondChapterId,
        role_ids: [],
      },
      { ...member(outsider, memberRole), chapter_id: secondChapterId },
    ]);
  };

  const seedChat = async () => {
    const { data: group } = await supabase
      .from('chapter_groups')
      .select('id')
      .eq('pledge_class_id', pledgeClass)
      .single();
    const channel = (id: string, name: string, extra: object = {}) => ({
      id,
      chapter_id: chapterId,
      name,
      type: 'PUBLIC',
      who_can_see: null,
      member_ids: null,
      ...extra,
    });
    await seed('chat_channels', [
      channel(general, 'general'),
      channel(house, 'house', {
        type: 'ROLE_GATED',
        who_can_see: [`group:${(group as { id: string }).id}`],
      }),
      channel(officers, 'officers', {
        type: 'ROLE_GATED',
        who_can_see: [`role:${officerRole}`],
      }),
      channel(dm, 'dm', { type: 'DM', member_ids: [viewer.id, officer.id] }),
    ]);
    await seed('photo_albums', [
      {
        id: houseAlbum,
        chapter_id: chapterId,
        title: 'House',
        channel_id: house,
      },
      {
        id: randomUUID(),
        chapter_id: chapterId,
        title: 'Officers only',
        limited_to_channel_id: officers,
      },
    ]);
    await seed('chat_channel_categories', [
      { chapter_id: chapterId, name: 'Second', display_order: 2 },
      { chapter_id: chapterId, name: 'First', display_order: 1 },
    ]);
    await seed('chat_member_blocks', [
      {
        chapter_id: chapterId,
        blocker_user_id: viewer.id,
        blocked_user_id: blocked.id,
      },
    ]);
    await seed(
      'chat_messages',
      [officer, blocked, viewer].flatMap((sender, n) =>
        [general, officers].map((channelId) => ({
          channel_id: channelId,
          sender_id: sender.id,
          content: `message ${n}`,
          type: 'TEXT',
          mentions: [viewer.id],
          created_at: at(10 + n),
        })),
      ),
    );
    await seed('channel_read_receipts', [
      {
        channel_id: dm,
        user_id: viewer.id,
        last_read_at: at(5),
        hidden_at: at(6),
      },
      {
        channel_id: general,
        user_id: viewer.id,
        last_read_at: at(5),
        hidden_at: null,
      },
    ]);
    await seed('chat_notification_preferences', [
      {
        user_id: viewer.id,
        chapter_id: chapterId,
        scope: 'channel',
        scope_id: general,
        level: 'off',
        muted_until: at(1_000_000),
      },
    ]);
    await seed(
      'chat_sidebar_pins',
      [general, officers].map((channelId) => ({
        user_id: viewer.id,
        chapter_id: chapterId,
        channel_id: channelId,
      })),
    );
    await seed('chat_sidebar_preferences', [
      { user_id: viewer.id, chapter_id: chapterId, unread_only: true },
    ]);
  };

  const seedTheRest = async () => {
    await seed('user_settings', [{ user_id: viewer.id, theme: 'dark' }]);
    await seed('user_release_rings', [{ user_id: viewer.id, ring: 'beta' }]);
    await seed('new_frapp_preview', [
      { user_id: viewer.id, switched_on: true, switched_at: at(1) },
    ]);
    const event = (name: string, start: number, extra: object = {}) => ({
      chapter_id: chapterId,
      name,
      start_time: at(start),
      end_time: at(start + 60),
      ...extra,
    });
    await seed('events', [
      event('Later', 500),
      event('Sooner', 100, { required_role_ids: [officerRole] }),
    ]);
    await seed('chapter_document_folders', [
      {
        chapter_id: chapterId,
        name: 'Exec',
        who_can_see: [`role:${officerRole}`],
      },
      {
        chapter_id: chapterId,
        name: 'House',
        who_can_see: [`role:${memberRole}`],
      },
    ]);
    // Neither is plainly open, so the folders' lists have to answer.
    await seed(
      'chapter_documents',
      ['Exec', 'House'].map((folder) => ({
        chapter_id: chapterId,
        title: folder,
        folder,
        storage_path: `chapters/${chapterId}/documents/${randomUUID()}/f.pdf`,
        uploaded_by: blocked.id,
      })),
    );
    const notice = (person: Person, n: number, data: object) => ({
      chapter_id: chapterId,
      user_id: person.id,
      title: `notice ${n}`,
      body: 'body',
      data,
      created_at: at(n),
    });
    await seed(
      'notifications',
      [viewer, officer].flatMap((person) => [
        notice(person, 1, {}),
        notice(person, 2, { target: { screen: 'chat', channelId: general } }),
        notice(person, 3, { target: { screen: 'events' } }),
      ]),
    );
  };

  /** Rows for the sections around the page, so they don't compare two empties. */
  const seedAround = async () => {
    const { data: membership } = await supabase
      .from('members')
      .select('id')
      .eq('user_id', viewer.id)
      .eq('chapter_id', chapterId)
      .single();
    const soon = (minutes: number) =>
      new Date(Date.now() + minutes * 60_000).toISOString();
    await seed('event_types', [
      { chapter_id: chapterId, name: 'Study hall', position: 90 },
    ]);
    await seed('events', [
      {
        chapter_id: chapterId,
        name: 'On now',
        start_time: soon(-30),
        end_time: soon(30),
        shows_in_channel_id: general,
      },
    ]);
    await seed('tasks', [
      {
        chapter_id: chapterId,
        title: 'Bring chairs',
        assignee_id: viewer.id,
        created_by: officer.id,
        due_date: soon(60 * 24).slice(0, 10),
      },
    ]);
    const root = randomUUID();
    await seed('chat_messages', [
      {
        id: root,
        channel_id: general,
        sender_id: viewer.id,
        content: 'who is driving',
        type: 'TEXT',
      },
    ]);
    await seed('chat_messages', [
      {
        channel_id: general,
        sender_id: officer.id,
        content: 'me',
        type: 'TEXT',
        thread_root_id: root,
      },
    ]);
    // The service follows a thread for its members; the rows alone don't.
    await seed('chat_thread_follows', [
      {
        thread_root_id: root,
        user_id: viewer.id,
        channel_id: general,
        state: 'following',
        last_read_at: at(0),
      },
    ]);
    await seed('chat_scheduled_messages', [
      {
        chapter_id: chapterId,
        channel_id: general,
        user_id: viewer.id,
        member_id: (membership as { id: string }).id,
        content: 'later',
        send_at: soon(60 * 24),
      },
    ]);
  };

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    [viewer, officer, blocked, outsider, newcomer] = await Promise.all(
      ['Viewer', 'Officer', 'Blocked', 'Outsider', 'Member'].map((name) =>
        signUp(supabase, name),
      ),
    );
    await seedPeople();
    await seedChat();
    await seedTheRest();
    await seedAround();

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
    // An account's first request waits on the sync that finds its row, which
    // drops the early read; the sections are about every request after it.
    for (const person of [viewer, officer]) await ask(person, ['user']);
  }, 60_000);

  afterAll(async () => {
    delete process.env.LOG_REQUEST_TRIPS;
    await closeApp(app);
    if (!supabase) return;
    await supabase
      .from('chapters')
      .delete()
      .in('id', [chapterId, secondChapterId]);
    for (const person of [viewer, officer, blocked, outsider, newcomer]) {
      if (!person) continue;
      await supabase.from('users').delete().eq('id', person.id);
      await supabase.auth.admin.deleteUser(person.authId);
    }
  });

  /** The sections asked for, and the calls their request made for them. */
  const ask = async (
    person: Person,
    include?: readonly BootstrapSectionName[],
  ) => {
    logged.length = 0;
    const response = await request(app.getHttpServer())
      .get(`/v1/bootstrap${include ? `?include=${include.join(',')}` : ''}`)
      .set('Authorization', `Bearer ${person.token}`)
      .set('x-chapter-id', chapterId);
    const line = logged.find((entry) => entry.path === '/v1/bootstrap');
    return {
      status: response.status,
      body: response.body as Record<string, unknown>,
      calls: (line?.calls ?? []).filter((call) => !CHECKS.has(call)),
    };
  };

  /** Outside a request nothing was read early, so this makes every read. */
  const separately = (
    person: Person,
    include?: readonly BootstrapSectionName[],
  ) => app.get(BootstrapService).load(person.id, chapterId, include);

  /** The calls a section still makes for itself, beside the early read. */
  const LEFT: Partial<Record<BootstrapSectionName, string[]>> = {
    // Blocking someone changes which chat rows are asked for.
    notifications: ['db /rest/v1/notifications'],
  };

  describe.each([
    ['a member who blocks someone', () => viewer, LEFT],
    ['an officer', () => officer, {}],
  ])('for %s', (_, person, left) => {
    it.each(BOOTSTRAP_SECTION_NAMES)(
      'answers %s from it alone',
      async (name) => {
        const { status, body, calls } = await ask(person(), [name]);
        expect(status).toBe(200);
        const expected = await separately(person(), [name]);
        expect(expected[name]).not.toBeNull();
        expect(withoutTokens(body)).toEqual(withoutTokens(expected));
        if (READS_FOR_ITSELF.has(name)) {
          expect(calls).not.toContain(EARLY_READ);
        } else {
          expect(calls).toEqual([
            ...(BOOTSTRAP_SECTION_PARTS[name].length > 0 ? [EARLY_READ] : []),
            ...(left[name] ?? []),
          ]);
        }
      },
    );

    it.each(BOOTSTRAP_SECTION_NAMES)(
      'answers %s exactly as its own route does',
      async (name) => {
        const { body } = await ask(person(), [name]);
        const route = await request(app.getHttpServer())
          .get(`/v1${OWN_ROUTE[name]}`)
          .set('Authorization', `Bearer ${person().token}`)
          .set('x-chapter-id', chapterId);
        expect(route.status).toBe(200);
        expect(withoutTokens(body[name])).toEqual(withoutTokens(route.body));
      },
    );

    it('answers every section at once', async () => {
      const { status, body, calls } = await ask(person());
      expect(status).toBe(200);
      expect(withoutTokens(body)).toEqual(
        withoutTokens(await separately(person())),
      );
      expect(calls.filter((call) => call === EARLY_READ)).toHaveLength(1);
    });
  });

  it('has rows to compare in the sections around the page', async () => {
    const filled = [
      'event_types',
      'my_open_tasks',
      'threads',
      'scheduled_messages',
    ] as const;
    const { body } = await ask(viewer, filled);
    expect(
      filled.filter((name) => (body[name] as unknown[]).length === 0),
    ).toEqual([]);
    const { body: now } = await ask(officer, ['events_now']);
    expect(JSON.stringify(now.events_now)).toContain('On now');
  });

  it('says which album each channel keeps, not one limited to it', async () => {
    const { body } = await ask(viewer, ['channels']);
    const officersRow = await separately(officer, ['channels']);
    const albumOf = (channels: unknown, id: string) =>
      (channels as { id: string; photo_album_id: string | null }[]).find(
        (channel) => channel.id === id,
      )?.photo_album_id;
    expect(albumOf(body.channels, house)).toBe(houseAlbum);
    expect(albumOf(body.channels, general)).toBeNull();
    expect(albumOf(officersRow.channels, officers)).toBeNull();
  });

  it('brings nothing for a caller outside the chapter', async () => {
    const early = await readFirstScreenEarly(
      supabase,
      { authUserId: outsider.authId, chapterId, params: {}, query: {} },
      ['people', 'account', 'chat', 'notices'],
    );
    expect(early.size).toBe(0);
    expect((await ask(outsider)).status).toBe(403);
  });

  // Sign in with Apple hands the name over a moment after the first request
  // made the row (`AuthService.syncUser`), so the row changes under this one.
  it('answers a name on the request that brings it', async () => {
    expect((await ask(newcomer, ['user'])).body.user).toMatchObject({
      display_name: 'Member',
    });
    const { error } = await supabase.auth.admin.updateUserById(
      newcomer.authId,
      { user_metadata: { full_name: 'Sam Example' } },
    );
    if (error) throw error;
    expect((await ask(newcomer, ['user'])).body.user).toMatchObject({
      display_name: 'Sam Example',
    });
  });
});
