import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { BootstrapModule } from '../../modules/bootstrap/bootstrap.module';
import { SupabaseModule } from '../../modules/supabase/supabase.module';
import { SUPABASE_CLIENT } from '../../infrastructure/supabase/supabase.provider';
import {
  keepForRequest,
  runWithRequestReads,
} from '../../infrastructure/supabase/request-reads';
import { memberReadKey } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { rolesReadKey } from '../../infrastructure/supabase/repositories/supabase-role.repository';
import { CouncilAskService } from './affiliation/council-ask.service';
import {
  BOOTSTRAP_SECTION_NAMES,
  BootstrapService,
  type BootstrapSectionName,
} from './bootstrap.service';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  type Row,
  type TenantHarness,
  type TenantHarnessOptions,
} from '#test/helpers/tenant-scope.harness';

/**
 * How many reads one `GET /v1/bootstrap` makes (#5755). The real
 * `BootstrapModule` (every section's real service and real Supabase
 * repository) runs on the tenant-scope fake, so every PostgREST request and
 * RPC the load would send is counted, by table.
 *
 * The sections used to read the same rows each for itself: on the local demo
 * chapter, 43 PostgREST calls per load for a plain member, `users`, `members`
 * and `chapters` four times each. Inside the load they now share one read of
 * each (`runWithSharedReads`), and a narrow read that a wider one in the same
 * load already answers (channels by id, the caller's groups) is picked out
 * of it. What is still read twice reads different rows or columns, named
 * below.
 *
 * The guard's own reads are not here: `ChapterGuard` reads the caller's
 * membership and roles in one `get_request_context` call and keeps them for
 * the request, which this spec does the same way (`keepForRequest`).
 */

const ME = '44444444-4444-4444-8444-444444444444';
const OTHER = '55555555-5555-4555-8555-555555555555';
const ROLE = 'a0000000-0000-4000-8000-000000000001';
const TIER = 'a0000000-0000-4000-8000-0000000000f1';
const GROUP = 'a0000000-0000-4000-8000-0000000000e1';
const NOW = '2026-11-20T06:00:00.000Z';

/** Chapter A's row and its chapter-B twin. */
const twin = (columns: Row, id: string): Row[] => [
  inA({ id: `a-${id}`, ...columns }),
  inB({ id: `b-${id}`, ...columns }),
];

const user = (id: string, name: string): Row => ({
  id,
  supabase_auth_id: `auth-${id}`,
  email: `${name.toLowerCase()}@example.com`,
  display_name: name,
  avatar_url: null,
  avatar_path: null,
  bio: null,
  graduation_year: 2027,
  major: null,
  whats_new_seen_version: null,
  legal_accepted_version: null,
  created_at: NOW,
  updated_at: NOW,
});

const chapter = (id: string): Row => ({
  id,
  name: 'Beta Theta',
  university: 'Westfield',
  kind: 'chapter',
  logo_path: null,
  chat_background: null,
  chat_background_message_id: null,
  subscription_status: 'active',
  created_at: NOW,
});

const channel = (id: string, columns: Row): Row[] =>
  twin(
    {
      name: id,
      description: null,
      type: 'PUBLIC',
      is_read_only: false,
      archived_at: null,
      member_ids: [],
      who_can_see: [],
      who_can_post: [],
      required_permissions: [],
      default_notification_level: null,
      category_id: null,
      created_at: NOW,
      ...columns,
    },
    id,
  );

const seed = () => ({
  users: [user(ME, 'Julian'), user(OTHER, 'Maya')],
  chapters: [chapter(CHAPTER_A), chapter(CHAPTER_B)],
  // The caller belongs to chapter A only; B's twin is someone else's.
  // Carry the `users` embed `findChapterMemberIdentities` selects
  // (`tenant-scope.harness.ts` does not resolve joins on its own) so a
  // standalone `mention_roles` load matches the shared-roster full load.
  members: [
    inA({
      id: 'a-me',
      user_id: ME,
      role_ids: [ROLE],
      onboarding_completed_at: NOW,
      created_at: NOW,
      users: { id: ME, display_name: 'Julian' },
    }),
    inB({
      id: 'b-me',
      user_id: OTHER,
      role_ids: [ROLE],
      onboarding_completed_at: NOW,
      created_at: NOW,
      users: { id: OTHER, display_name: 'Maya' },
    }),
    inA({
      id: 'a-other',
      user_id: OTHER,
      role_ids: [ROLE],
      onboarding_completed_at: NOW,
      created_at: NOW,
      users: { id: OTHER, display_name: 'Maya' },
    }),
    inB({
      id: 'b-other',
      user_id: OTHER,
      role_ids: [ROLE],
      onboarding_completed_at: NOW,
      created_at: NOW,
      users: { id: OTHER, display_name: 'Maya' },
    }),
  ],
  roles: [
    inA({
      id: ROLE,
      name: 'Member',
      tier_id: TIER,
      permissions: ['members:view'],
      display_order: 1,
      system_key: 'MEMBER',
      color: null,
      is_system: true,
    }),
    inB({
      id: `b-${ROLE}`,
      name: 'Member',
      tier_id: TIER,
      permissions: ['members:view'],
      display_order: 1,
      system_key: 'MEMBER',
      color: null,
      is_system: true,
    }),
  ],
  role_tiers: twin({ name: 'Members', position: 1, permissions: [] }, TIER),
  chat_channels: [
    ...channel('general', {}),
    // Seen only by a group the caller is in.
    ...channel('crew', { type: 'LIST', who_can_see: [`group:${GROUP}`] }),
    // A direct message with the other member.
    ...channel('dm', { type: 'DM', member_ids: [ME, OTHER] }),
  ],
  chapter_groups: twin({ name: 'Crew', kind: 'pledge_class' }, GROUP),
  chapter_group_memberships: twin(
    { group_id: GROUP, user_id: ME, kind: 'pledge_class' },
    'membership',
  ),
  // The caller pinned the group's channel.
  chat_sidebar_pins: [
    inA({ id: 'a-pin', user_id: ME, channel_id: 'a-crew' }),
    inB({ id: 'b-pin', user_id: ME, channel_id: 'b-crew' }),
  ],
  chat_member_blocks: twin(
    { blocker_user_id: ME, blocked_user_id: OTHER, created_at: NOW },
    'block',
  ),
  chat_notification_preferences: twin(
    {
      user_id: ME,
      scope: 'kind',
      scope_id: null,
      scope_kind: 'text',
      level: 'mentions',
    },
    'pref',
  ),
});

/**
 * Requests per table for one full load of this seed. Every table is read
 * once except the ones below.
 */
const READS = {
  // The caller's own row (`users/me`, legal, what's new) and the roster's
  // display names (every member's id, name and avatar).
  users: 2,
  // The caller's memberships in every chapter (`chapters`, the name lock)
  // and the shared chapter roster (`member_roster` and `mention_roles`).
  members: 2,
  // The mention list's chapter-wide memberships, a paged read whose counted
  // first page holds every row, so no empty page follows (#5756). The
  // caller's own channel-opening groups (`crew`'s who-can-see list) are
  // picked out of it.
  chapter_group_memberships: 1,
  // The documents list and the any-documents check (#7112), which reads its
  // own narrow first page.
  chapter_documents: 2,
  chapter_groups: 1,
  chapters: 1,
  chat_channel_categories: 1,
  chat_channels: 1,
  chat_member_blocks: 1,
  chat_notification_preferences: 1,
  chat_sidebar_pins: 1,
  chat_sidebar_preferences: 1,
  chat_mutes: 1,
  chat_scheduled_messages: 1,
  // Whether a council is waiting on the chapter's roles (Needs you).
  council_chapters: 1,
  event_types: 1,
  // The list, the ones on now, and each channel's next meeting: different
  // rows and columns.
  events: 3,
  new_frapp_preview: 1,
  // The inbox's first page: its chat rows and its other rows, read apart so
  // chat can't push a task off the page (#7080).
  notifications: 2,
  role_tiers: 1,
  roles: 1,
  // What Needs you asks: the cards open to the caller, and their reminders.
  'rpc/activity_card_reads': 1,
  'rpc/activity_member_reads': 1,
  'rpc/chapter_council_events': 1,
  'rpc/chat_findable_setting': 1,
  'rpc/chat_shared_seats': 1,
  'rpc/get_channel_unread_counts': 1,
  'rpc/get_hidden_channel_ids': 1,
  'rpc/get_member_thread_channel_ids': 1,
  'rpc/release_ring_of': 1,
  // Conversations with other chapters: a function for each part of its answer.
  'rpc/shared_conversations': 1,
  'rpc/shared_dms': 1,
  'rpc/shared_finder_state': 1,
  'rpc/shared_groups': 1,
  'rpc/shared_requests_received': 1,
  'rpc/shared_requests_sent': 1,
  rush_bid_votes: 1,
  tasks: 1,
  tenant_slugs: 1,
  user_ai_consents: 1,
  user_settings: 1,
};

/** The real module on the tenant-scope fake, seeded as above. */
async function boot(options: Partial<TenantHarnessOptions> = {}) {
  const harness = createTenantHarness({
    tables: seed(),
    tenantColumns: { chapters: 'id' },
    untenantedTables: ['users', 'new_frapp_preview'],
    collisionExempt: {
      members: ['user_id', 'users'],
      roles: ['id'],
      chat_sidebar_pins: ['channel_id'],
    },
    rpc: {
      get_channel_unread_counts: {
        data: [{ channel_id: 'a-general', unread_count: 2 }],
      },
      get_hidden_channel_ids: { data: [] },
      release_ring_of: { data: [{ own_ring: null, default_ring: 'beta' }] },
      activity_member_reads: {
        data: { reminders: [], snoozes: [], unread_since: null },
      },
      activity_card_reads: {
        data: {
          polls: [],
          own_polls: [],
          signups: [],
          forms: [],
          votes: [],
          signup_claims: [],
          form_answers: [],
        },
      },
    },
    ...options,
  });
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      SupabaseModule,
      BootstrapModule,
    ],
  })
    .overrideProvider(SUPABASE_CLIENT)
    .useValue(harness.client)
    // Its read is a nested `or(and(…),and(…))`, which the harness refuses to
    // answer; `council-ask.service.spec.ts` covers it. One more read for
    // Needs you than READS says.
    .overrideProvider(CouncilAskService)
    .useValue({
      waitingOn: () => Promise.resolve({ invites: [], requests: [] }),
    })
    .compile();
  const service = module.get(BootstrapService);

  /** One load as the route runs it: inside a GET's store, the guard's reads kept. */
  const load = (include?: BootstrapSectionName[]) =>
    runWithRequestReads('GET', async () => {
      const member = harness.rows('members').find((m) => m.id === 'a-me');
      keepForRequest(memberReadKey(ME, CHAPTER_A), member);
      keepForRequest(
        rolesReadKey([ROLE], CHAPTER_A),
        harness.rows('roles').filter((r) => r.id === ROLE),
      );
      return service.load(ME, CHAPTER_A, include);
    });
  return { harness, load };
}

describe('BootstrapService reads (#5755)', () => {
  let harness: TenantHarness;
  let load: Awaited<ReturnType<typeof boot>>['load'];

  beforeAll(async () => {
    // A provider's key turns AI on, and its consent read with it.
    process.env.ANTHROPIC_API_KEY = 'test';
    ({ harness, load } = await boot());
  });
  afterAll(() => delete process.env.ANTHROPIC_API_KEY);

  beforeEach(() => harness.reset());

  /** Requests per table, RPCs as `rpc/<name>`. */
  const readsByTable = () => {
    const counts: Record<string, number> = {};
    for (const op of harness.ops)
      counts[op.table] = (counts[op.table] ?? 0) + 1;
    for (const call of harness.rpcCalls) {
      const key = `rpc/${call.fn}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  };

  it('answers every section', async () => {
    const sections = await load();
    const failed = Object.entries(sections)
      .filter(([, value]) => value === null)
      .map(([name]) => name);
    expect(failed).toEqual([]);
  });

  it('reads each table once, apart from reads of different rows', async () => {
    await load();
    expect(readsByTable()).toEqual(READS);
  });

  it('answers each section as that section read alone does', async () => {
    // One section per load shares nothing with another section, so this is
    // what each section answers on its own route; the full load must match.
    const together = await load();
    const alone: Record<string, unknown> = {};
    for (const name of BOOTSTRAP_SECTION_NAMES) {
      alone[name] = (await load([name]))[name];
    }
    expect(together).toEqual(alone);
  });

  it('reads no wider than the sections asked for', async () => {
    // Without the `channels` section nobody reads the chapter's channel list,
    // so the unread section resolves its own few ids.
    await load(['channel_unread']);
    expect(harness.ops.map((op) => op.table)).toEqual(['chat_channels']);
    const [read] = harness.ops;
    expect(read.filters.some((f) => f.op === 'in' && f.column === 'id')).toBe(
      true,
    );
  });

  it('shares the chapter roster and display-name reads when mention_roles and member_roster load together', async () => {
    await load(['mention_roles', 'member_roster']);
    const counts = readsByTable();
    expect(counts.members).toBe(1);
    expect(counts.users).toBe(1);
  });

  it('lists every channel and its unread count past the row cap (#6269)', async () => {
    // PostgREST answers at most `max_rows` rows a request, an RPC's included,
    // with no error; with a cap of 1, each channel and each unread count is a
    // page of its own.
    const capped = await boot({
      maxRows: 1,
      rpc: {
        get_channel_unread_counts: {
          data: [
            // The DM's row is the second page by `channel_id`, and second as
            // the function returns them.
            { channel_id: 'a-crew', unread_count: 2 },
            { channel_id: 'a-dm', unread_count: 3 },
          ],
        },
        get_hidden_channel_ids: { data: [] },
      },
    });
    const sections = await capped.load(['channels', 'channel_unread']);
    // The caller sees only its DM in this seed. The three channels share a
    // `created_at`, so `id` orders them and the DM is on the second page.
    expect((sections.channels as { id: string }[]).map((c) => c.id)).toEqual([
      'a-dm',
    ]);
    expect(
      (sections.channel_unread as { channel_id: string }[]).map(
        (c) => c.channel_id,
      ),
    ).toEqual(['a-dm']);
  });

  it('shares nothing between two loads', async () => {
    await load(['user']);
    await load(['user']);
    expect(harness.ops.filter((op) => op.table === 'users')).toHaveLength(2);
  });
});
