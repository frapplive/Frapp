/**
 * Cross-tenant isolation (#847).
 *
 * Frapp is multi-tenant by chapter, and a request names its chapter in a place
 * the caller controls — the `x-chapter-id` header, a `?chapterId=` query, or a
 * raw resource id in the path. This spec is the regression test for the
 * question "does swapping that id get me another chapter's data?".
 *
 * Two things make it different from the rest of `test/`:
 *
 * 1. **`ChapterGuard` is NOT stubbed.** Every other e2e spec replaces it with a
 *    stub that hands out `chapterId: 'chapter-1'`, which means none of them can
 *    catch a tenancy regression. Here the real guard runs against a table-aware
 *    Supabase fake, so deleting its membership re-read fails these tests.
 * 2. **`PermissionsGuard` IS stubbed** to always allow. RBAC is a separate
 *    control with its own specs (`permissions.guard.spec.ts`); stubbing it keeps
 *    each assertion here about *tenancy* and stops a permission denial from
 *    masking a missing chapter check with a coincidentally-identical 403.
 *
 * The layers under test are documented in
 * `frapp-internal/security/access-model.mdx` §1.
 */
import { Controller, Get, INestApplication, UseGuards } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PermissionsGuard } from '../src/interface/guards/permissions.guard';
import { SupabaseAuthGuard } from '../src/interface/guards/supabase-auth.guard';
import { ChapterGuard } from '../src/interface/guards/chapter.guard';
import { TenantKinds } from '../src/interface/decorators/tenant-kinds.decorator';
import { CurrentChapterId } from '../src/interface/decorators/current-user.decorator';
import { configureApp } from '../src/bootstrap';
import {
  createTableAwareSupabaseMock,
  type SeededTables,
} from './helpers/supabase-mock.factory';
import { AllowAllGuard } from './helpers/guard-stubs.factory';
import { listenForTests } from './helpers/listen-app';

const V1 = '/v1';

// Real UUIDs, not readable slugs: several DTOs validate ids with `@IsUUID()`
// (e.g. `UpdateNotificationPreferenceDto.chapter_id`), so a slug would be
// rejected by the ValidationPipe with a 400 and the request would never reach
// the tenancy check this spec exists to exercise — passing for the wrong reason.
//
// Chapter A — the victim tenant. Chapter B — the caller's own chapter.
const CHAPTER_A = '11111111-1111-4111-8111-111111111111';
const CHAPTER_B = '22222222-2222-4222-8222-222222222222';

const AUTH_B = 'auth-bob';
const USER_A = '33333333-3333-4333-8333-333333333333';
const USER_B = '44444444-4444-4444-8444-444444444444';
const MEMBER_B = '55555555-5555-4555-8555-555555555555';

const MEMBER_A = '66666666-6666-4666-8666-666666666666';
const ROLE_A = '77777777-7777-4777-8777-777777777777';
const INVITE_A = '88888888-8888-4888-8888-888888888888';
const TASK_A = '99999999-9999-4999-8999-999999999999';
const TASK_B = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EVENT_A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const EVENT_B = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const MEMBER_B_IN_A = 'abababab-abab-4aba-8aba-abababababab';
const NOTIF_A = 'f1f1f1f1-f1f1-41f1-81f1-f1f1f1f1f1f1';
const NOTIF_B = 'f2f2f2f2-f2f2-42f2-82f2-f2f2f2f2f2f2';
// Header-first context (#5918): a chapter Bob is not in, and a council he is
// an officer of.
const CHAPTER_C = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';
const COUNCIL = 'c4c4c4c4-c4c4-44c4-84c4-c4c4c4c4c4c4';
const MEMBER_B_IN_COUNCIL = 'c5c5c5c5-c5c5-45c5-85c5-c5c5c5c5c5c5';
// School layer (#5929): Bob is verified at school A only; Alice at B.
const SCHOOL_A = 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1';
const SCHOOL_B = 'd2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2';
const SCHOOL_SUSPENDED = 'd3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3';

/**
 * A route that serves councils alone, for tests 5b and 5c: the real guards and
 * the declaration, with nothing but the chapter it resolved. Test 5d runs the
 * real council route, `GET /v1/council` (#5933).
 */
@Controller('council-probe')
@UseGuards(SupabaseAuthGuard, ChapterGuard)
class CouncilProbeController {
  @Get()
  @TenantKinds('council')
  probe(@CurrentChapterId() chapterId: string) {
    return { chapter_id: chapterId };
  }
}

/** Fresh rows per test — the fake mutates its seed on writes. */
function seed(): SeededTables {
  return {
    users: [{ id: USER_B, supabase_auth_id: AUTH_B, email: 'bob@example.com' }],
    members: [
      {
        id: MEMBER_B,
        user_id: USER_B,
        chapter_id: CHAPTER_B,
        role_ids: [],
        custom_role_ids: [],
      },
      // Alice's membership row. Bob must never resolve through it.
      {
        id: MEMBER_A,
        user_id: USER_A,
        chapter_id: CHAPTER_A,
        role_ids: [],
        custom_role_ids: [],
      },
    ],
    chapters: [
      {
        id: CHAPTER_A,
        name: 'Alpha',
        kind: 'chapter',
        subscription_status: 'active',
        past_due_since: null,
        enabled_modules: null,
      },
      {
        id: CHAPTER_B,
        name: 'Beta',
        kind: 'chapter',
        subscription_status: 'active',
        past_due_since: null,
        enabled_modules: null,
      },
      {
        id: CHAPTER_C,
        name: 'Gamma',
        kind: 'chapter',
        subscription_status: 'active',
        past_due_since: null,
        enabled_modules: null,
      },
      {
        id: COUNCIL,
        name: 'RPI IFC',
        kind: 'council',
        subscription_status: 'active',
        past_due_since: null,
        enabled_modules: null,
        // A council's own fields (#5933).
        council_type: 'ifc',
        recruitment_model: 'open_bidding',
        council_school_id: SCHOOL_A,
        council_verified_at: null,
        org_archetype: 'council',
      },
    ],
    // Every tenant's current slug, and one retired slug each for A and B.
    tenant_slugs: [
      { slug: 'alpha-rpi', chapter_id: CHAPTER_A, retired_at: null },
      {
        slug: 'alpha-old',
        chapter_id: CHAPTER_A,
        retired_at: '2026-11-01T00:00:00.000Z',
      },
      { slug: 'beta-rpi', chapter_id: CHAPTER_B, retired_at: null },
      {
        slug: 'beta-old',
        chapter_id: CHAPTER_B,
        retired_at: '2026-11-01T00:00:00.000Z',
      },
      { slug: 'gamma-rpi', chapter_id: CHAPTER_C, retired_at: null },
      { slug: 'rpi-ifc', chapter_id: COUNCIL, retired_at: null },
    ],
    roles: [{ id: ROLE_A, chapter_id: CHAPTER_A, name: 'Treasurer' }],
    invites: [
      { id: INVITE_A, chapter_id: CHAPTER_A, used_at: null, code: 'AAA' },
    ],
    tasks: [
      { id: TASK_A, chapter_id: CHAPTER_A, title: "Alice's task" },
      // Assigned to Bob: `GET /tasks/:id` layers a per-row assignee ACL on top
      // of chapter scoping, so the positive control needs to clear both.
      {
        id: TASK_B,
        chapter_id: CHAPTER_B,
        title: "Bob's task",
        assignee_id: USER_B,
      },
    ],
    events: [
      { id: EVENT_A, chapter_id: CHAPTER_A, title: "Alice's event" },
      { id: EVENT_B, chapter_id: CHAPTER_B, title: "Bob's event" },
    ],
    notification_preferences: [
      {
        user_id: USER_A,
        chapter_id: CHAPTER_A,
        category: 'chat',
        is_enabled: true,
      },
    ],
  };
}

/**
 * The school layer's rows (#5929, school-layer.md § 4.3): Bob is a live
 * member of school A and of a suspended school, and left school B, where
 * Alice is a member. Each membership collides on everything but who and
 * where, so only `SchoolGuard`'s school and user filters tell them apart.
 */
function seedSchools(): SeededTables {
  const tables = seed();
  const school = (id: string, name: string, status: string) => ({
    id,
    name,
    short_name: name,
    aliases: [],
    status,
    directory_university: name,
    created_by: null,
    created_at: '2026-11-23T00:00:00.000Z',
    updated_at: '2026-11-23T00:00:00.000Z',
  });
  const membership = (
    id: string,
    schoolId: string,
    userId: string,
    leftAt: string | null = null,
  ) => ({
    id,
    school_id: schoolId,
    user_id: userId,
    status: 'member',
    verified_via: 'email_code',
    verified_email: `${userId.slice(0, 4)}@example.edu`,
    verified_at: '2026-11-23T00:00:00.000Z',
    directory_visibility: 'hidden',
    left_at: leftAt,
    created_at: '2026-11-23T00:00:00.000Z',
  });
  tables.schools = [
    school(SCHOOL_A, 'School A', 'verified'),
    school(SCHOOL_B, 'School B', 'verified'),
    school(SCHOOL_SUSPENDED, 'School C', 'suspended'),
  ];
  tables.school_members = [
    membership('e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1', SCHOOL_A, USER_B),
    membership('e2e2e2e2-e2e2-42e2-82e2-e2e2e2e2e2e2', SCHOOL_B, USER_A),
    membership(
      'e3e3e3e3-e3e3-43e3-83e3-e3e3e3e3e3e3',
      SCHOOL_B,
      USER_B,
      '2026-11-20T00:00:00.000Z',
    ),
    membership(
      'e4e4e4e4-e4e4-44e4-84e4-e4e4e4e4e4e4',
      SCHOOL_SUSPENDED,
      USER_B,
    ),
  ];
  tables.school_slugs = [
    { slug: 'school-a', school_id: SCHOOL_A, retired_at: null },
    { slug: 'school-b', school_id: SCHOOL_B, retired_at: null },
  ];
  tables.school_email_domains = [];
  return tables;
}

/**
 * Dual-membership fixture for in-app notification history (#1518).
 *
 * Bob is an active member of both chapters and holds one notification in each.
 * The list/mark-read routes now run `ChapterGuard`, so the JWT claim (and
 * matching `x-chapter-id`) is the only chapter the query may return. Drop the
 * `chapter_id` filter and both rows come back — the same failure a
 * `user_id`-only list had in production.
 */
function seedDualChapterNotifications(): SeededTables {
  const tables = seed();
  tables.members = [
    ...tables.members,
    {
      id: MEMBER_B_IN_A,
      user_id: USER_B,
      chapter_id: CHAPTER_A,
      role_ids: [],
      custom_role_ids: [],
    },
  ];
  tables.notifications = [
    {
      id: NOTIF_A,
      user_id: USER_B,
      chapter_id: CHAPTER_A,
      title: 'Chapter A notice',
      body: 'from A',
      data: {},
      read_at: null,
      created_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: NOTIF_B,
      user_id: USER_B,
      chapter_id: CHAPTER_B,
      title: 'Chapter B notice',
      body: 'from B',
      data: {},
      read_at: null,
      created_at: '2026-01-01T00:00:00.000Z',
    },
  ];
  return tables;
}

/**
 * Assert a denial against the response shape the API *actually ships*, and
 * tell one tenancy denial from another by its `code` (#1020).
 *
 * These assertions once read `res.body.message?.code ?? res.body.code` and
 * passed only because no e2e spec installed `AllExceptionsFilter`, so the
 * suite ran under Nest's default filter. Every spec now boots through
 * `configureApp`, so this is the body `main.ts` sends: the four envelope keys
 * plus `code`, exactly. The message's wording is for people, so by default it
 * is checked only for being present.
 *
 * `chapter.context.mismatch` now has one source, the chapter-config handlers
 * refusing a URL that disagrees with the resolved chapter. `ChapterGuard`
 * threw it too, for a header that disagreed with the token, until #5918
 * made the header authoritative. The #866 cases still pass the
 * handler's message as `layerMessage`, so a guard that started throwing it
 * again would fail them rather than pass for the wrong layer.
 */
function expectDeniedBody(
  body: Record<string, unknown>,
  code: string,
  layerMessage?: string,
): void {
  expect(Object.keys(body).sort()).toEqual([
    'code',
    'error',
    'message',
    'requestId',
    'statusCode',
  ]);
  expect(body.code).toBe(code);
  expect(body.statusCode).toBe(403);
  expect(body.error).toBe('FORBIDDEN');
  if (layerMessage === undefined) {
    expect(typeof body.message).toBe('string');
  } else {
    expect(body.message).toBe(layerMessage);
  }
  // A real id, not the 'unknown' placeholder a missing requestIdMiddleware
  // leaves behind on a guard denial — see request-id.middleware.ts.
  expect(body.requestId).toMatch(/^req_/);
}

describe('Cross-tenant isolation (e2e)', () => {
  let app: INestApplication;

  /** Boots the app with Bob authenticated and the given JWT claims. */
  async function boot(
    claims: Record<string, unknown> | null,
    tables: SeededTables = seed(),
    rpcs?: Parameters<typeof createTableAwareSupabaseMock>[0]['rpcs'],
  ) {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [CouncilProbeController],
    })
      .overrideProvider('SUPABASE_CLIENT')
      .useValue(
        createTableAwareSupabaseMock({
          authUser: { id: AUTH_B, email: 'bob@example.com' },
          claims,
          tables,
          rpcs,
        }),
      )
      .overrideGuard(PermissionsGuard)
      .useClass(AllowAllGuard)
      .compile();

    const instance = moduleFixture.createNestApplication();
    configureApp(instance);
    await listenForTests(instance);
    return instance;
  }

  const asBob = (req: request.Test, chapterId = CHAPTER_B) =>
    req.set('authorization', 'Bearer token-bob').set('x-chapter-id', chapterId);

  afterEach(async () => {
    await app?.close();
  });

  describe('chapter context resolution (ChapterGuard)', () => {
    it('rejects an x-chapter-id for a chapter the caller is not a member of', async () => {
      app = await boot(null);

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/tasks`),
        CHAPTER_A,
      );

      expect(res.status).toBe(403);
      expectDeniedBody(res.body, 'chapter.context.invalid');
    });

    it('allows the caller into their own chapter (positive control)', async () => {
      // Without this, every assertion above would still pass if the fake simply
      // failed every lookup.
      app = await boot({ active_chapter_id: CHAPTER_B });

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/tasks/${TASK_B}`),
      );

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(TASK_B);
    });

    it('returns the caller’s own event (positive control)', async () => {
      // Pins the negative event case below to *tenancy*. Without this,
      // a 404 there could equally mean a disabled module, a mis-typed path, or a
      // seed the fake never matched — and the test would look like it passed.
      app = await boot({ active_chapter_id: CHAPTER_B });

      const event = await asBob(
        request(app.getHttpServer()).get(`${V1}/events/${EVENT_B}`),
      );
      expect(event.status).toBe(200);
      expect(event.body.id).toBe(EVENT_B);
    });
  });

  it("opens what is reported between chapters to nobody outside Frapp's team, whatever their chapter lets them do", async () => {
    app = await boot({ active_chapter_id: CHAPTER_B });
    const server = app.getHttpServer();
    const report = `${V1}/team/reports/${TASK_A}`;

    for (const asked of [
      request(server).get(`${V1}/team/reports`),
      request(server).get(`${report}/attachments`),
      request(server).post(`${report}/close`),
      request(server).post(`${report}/remove-message`),
      request(server).put(`${report}/stop`).send({ for: 'week' }),
      request(server).delete(`${report}/stop`),
    ]) {
      const res = await asBob(asked);
      expect([res.status, res.body.code]).toEqual([403, 'frapp.team_only']);
    }
  });

  describe('resource ids from another chapter', () => {
    beforeEach(async () => {
      app = await boot({ active_chapter_id: CHAPTER_B });
    });

    it('does not return another chapter’s member by raw id', async () => {
      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/members/${MEMBER_A}`),
      );

      expect(res.status).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain(CHAPTER_A);
    });

    it('does not return another chapter’s task by raw id', async () => {
      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/tasks/${TASK_A}`),
      );

      expect(res.status).toBe(404);
    });

    it('does not let a caller edit another chapter’s role', async () => {
      const res = await asBob(
        request(app.getHttpServer())
          .patch(`${V1}/roles/${ROLE_A}`)
          .send({ name: 'Pwned' }),
      );

      expect([403, 404]).toContain(res.status);
    });

    it('does not return another chapter’s event by raw id', async () => {
      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/events/${EVENT_A}`),
      );

      expect(res.status).toBe(404);
    });

    it('does not let a caller revoke another chapter’s invite', async () => {
      const res = await asBob(
        request(app.getHttpServer()).delete(`${V1}/invites/${INVITE_A}`),
      );

      expect([403, 404]).toContain(res.status);
    });
  });

  /** The chapter-config handlers' own refusal, distinct from the guard's. */
  const URL_MISMATCH_MESSAGE =
    'The chapter id in the URL disagrees with your active chapter context.';

  describe('chapter config: URL id vs active chapter (#866)', () => {
    // `chapters/:id/config` never reads `:id` for data — it's the
    // guard-resolved `chapterId` that's queried either way, so this is a
    // contract check (the URL must not claim a chapter it doesn't act on),
    // not a data-leak check like the rest of this file.
    it('rejects a URL chapter id that disagrees with the active chapter', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B });

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/chapters/${CHAPTER_A}/config`),
      );

      expect(res.status).toBe(403);
      expectDeniedBody(
        res.body,
        'chapter.context.mismatch',
        URL_MISMATCH_MESSAGE,
      );
    });

    // Case 9 of the header-first list below: the handler's own check still
    // refuses with the header now authoritative. The header names B, the claim A, the URL A: the
    // resolved chapter is the header's, so the URL disagrees with it.
    it('rejects a URL chapter id that disagrees with the header’s chapter, whatever the claim', async () => {
      app = await boot({ active_chapter_id: CHAPTER_A });

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/chapters/${CHAPTER_A}/config`),
        CHAPTER_B,
      );

      expect(res.status).toBe(403);
      expectDeniedBody(
        res.body,
        'chapter.context.mismatch',
        URL_MISMATCH_MESSAGE,
      );
    });

    it('allows a URL chapter id that matches the active chapter (positive control)', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B });

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/chapters/${CHAPTER_B}/config`),
      );

      expect(res.status).toBe(200);
    });

    // The assertion is duplicated per handler rather than centralized, so a
    // future edit could drop it from one route without the others noticing —
    // each of the three needs its own rejection case, not just GET's.
    it('rejects a mismatched URL chapter id on PATCH', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B });

      const res = await asBob(
        request(app.getHttpServer())
          .patch(`${V1}/chapters/${CHAPTER_A}/config`)
          .send({ org_archetype: 'ifc' }),
      );

      expect(res.status).toBe(403);
      expectDeniedBody(
        res.body,
        'chapter.context.mismatch',
        URL_MISMATCH_MESSAGE,
      );
    });

    it('rejects a mismatched URL chapter id on POST theme-palette', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B });

      const res = await asBob(
        request(app.getHttpServer()).post(
          `${V1}/chapters/${CHAPTER_A}/theme-palette`,
        ),
      );

      expect(res.status).toBe(403);
      expectDeniedBody(
        res.body,
        'chapter.context.mismatch',
        URL_MISMATCH_MESSAGE,
      );
    });
  });

  /**
   * The `x-chapter-id` header names the chapter (#5918); the token's claim is
   * only the default. Bob is a member of A and B (and an officer of the
   * council), not of C. The numbers are the cases this rule has to pass. Case
   * 8 (analytics identity) is in `analytics-identity.e2e-spec.ts`, which sets
   * the salt it needs, and case 9 is above, with the `:id` mismatch tests. Two
   * web tabs in two chapters have no test here.
   */
  describe('header-first chapter context', () => {
    function seedTenants(): SeededTables {
      const tables = seedDualChapterNotifications();
      tables.members = [
        ...tables.members,
        {
          id: MEMBER_B_IN_COUNCIL,
          user_id: USER_B,
          chapter_id: COUNCIL,
          role_ids: [],
          custom_role_ids: [],
        },
      ];
      return tables;
    }

    const ids = (res: request.Response) =>
      res.body.map((n: { id: string }) => n.id);

    it('1. serves the header’s chapter, not the claim’s, to a member of both', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedTenants());

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/notifications`),
        CHAPTER_A,
      );

      expect(res.status).toBe(200);
      expect(ids(res)).toEqual([NOTIF_A]);
      expect(JSON.stringify(res.body)).not.toContain('Chapter B notice');
    });

    it('2. refuses a header for a chapter the caller is not in, whatever the claim says', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedTenants());

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/tasks`),
        CHAPTER_C,
      );

      expect(res.status).toBe(403);
      expectDeniedBody(res.body, 'chapter.context.invalid');
    });

    it('3. gives two concurrent requests on one token each their own chapter', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedTenants());
      const server = app.getHttpServer();

      const [a, b] = await Promise.all([
        asBob(request(server).get(`${V1}/notifications`), CHAPTER_A),
        asBob(request(server).get(`${V1}/notifications`), CHAPTER_B),
      ]);

      expect(ids(a)).toEqual([NOTIF_A]);
      expect(ids(b)).toEqual([NOTIF_B]);
    });

    it('4a. serves the claim’s chapter when no header is sent', async () => {
      app = await boot({ active_chapter_id: CHAPTER_A }, seedTenants());

      const res = await request(app.getHttpServer())
        .get(`${V1}/notifications`)
        .set('authorization', 'Bearer token-bob');

      expect(res.status).toBe(200);
      expect(ids(res)).toEqual([NOTIF_A]);
    });

    it('4b. asks a multi-chapter member with no header and no claim to choose', async () => {
      app = await boot(null, seedTenants());

      const res = await request(app.getHttpServer())
        .get(`${V1}/notifications`)
        .set('authorization', 'Bearer token-bob');

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('chapter.context.required');
    });

    it('5a. refuses a council on a chapter-kind route, as a non-member', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedTenants());

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/tasks`),
        COUNCIL,
      );

      expect(res.status).toBe(403);
      expectDeniedBody(res.body, 'chapter.context.invalid');
    });

    it('5b. refuses a chapter on a council-kind route, as a non-member', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedTenants());

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/council-probe`),
        CHAPTER_B,
      );

      expect(res.status).toBe(403);
      expectDeniedBody(res.body, 'chapter.context.invalid');
    });

    it('5c. serves the council on a council-kind route (positive control)', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedTenants());

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/council-probe`),
        COUNCIL,
      );

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ chapter_id: COUNCIL });
    });

    // #5933: the first real council route, beside the probe above. A
    // chapter, even the caller's own, is refused as a non-member; the
    // caller's council is served. `school-layer.md` § 4.3 test 2.
    it('5d. refuses the caller’s own chapter on GET /v1/council, and serves their council', async () => {
      const tables = seedTenants();
      tables.schools = [
        {
          id: SCHOOL_A,
          name: 'Rensselaer',
          short_name: 'RPI',
          status: 'verified',
        },
      ];
      app = await boot({ active_chapter_id: CHAPTER_B }, tables);
      const server = app.getHttpServer();

      const asChapter = await asBob(
        request(server).get(`${V1}/council`),
        CHAPTER_B,
      );
      expect(asChapter.status).toBe(403);
      expectDeniedBody(asChapter.body, 'chapter.context.invalid');

      const asCouncil = await asBob(
        request(server).get(`${V1}/council`),
        COUNCIL,
      );
      expect(asCouncil.status).toBe(200);
      expect(asCouncil.body).toMatchObject({
        id: COUNCIL,
        council_type: 'ifc',
        recruitment_model: 'open_bidding',
        verified: false,
        school: { id: SCHOOL_A, short_name: 'RPI' },
      });
    });

    it('5e. serves the council on a route both kinds share, and still refuses it on chapter-only ones', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedTenants());
      const server = app.getHttpServer();

      // Chat's notification levels serve councils too (#5933).
      const shared = await asBob(
        request(server).get(`${V1}/channels/notification-preferences/chapter`),
        COUNCIL,
      );
      expect(shared.status).toBe(200);

      for (const path of [
        '/points/me',
        '/events',
        '/tasks',
        `/chapters/${COUNCIL}/config`,
      ]) {
        const res = await asBob(request(server).get(`${V1}${path}`), COUNCIL);
        expect([path, res.status]).toEqual([path, 403]);
        expectDeniedBody(res.body, 'chapter.context.invalid');
      }
    });

    it('4c. auto-resolves the one chapter of a member who also holds a council (#5925 review)', async () => {
      const tables = seedTenants();
      // Bob in chapter B and the council only.
      tables.members = tables.members.filter(
        (m) => m.user_id !== USER_B || m.chapter_id !== CHAPTER_A,
      );
      app = await boot(null, tables);

      const res = await request(app.getHttpServer())
        .get(`${V1}/tasks`)
        .set('authorization', 'Bearer token-bob');

      // `/tasks` serves chapters only; the council beside B isn't counted.
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).toContain(TASK_B);
    });

    it('4d. never auto-resolves a council alone onto a chapter route', async () => {
      const tables = seedTenants();
      tables.members = tables.members.filter(
        (m) => m.user_id !== USER_B || m.chapter_id === COUNCIL,
      );
      app = await boot(null, tables);

      const res = await request(app.getHttpServer())
        .get(`${V1}/tasks`)
        .set('authorization', 'Bearer token-bob');

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('chapter.context.required');
    });

    describe('6. GET /v1/tenants/resolve', () => {
      const resolve = (slug: string) =>
        request(app.getHttpServer())
          .get(`${V1}/tenants/resolve`)
          .query({ slug })
          .set('authorization', 'Bearer token-bob');

      /** The body minus `requestId`, which differs on every request. */
      const comparable = (res: request.Response) => {
        const { requestId, ...rest } = res.body as Record<string, unknown>;
        expect(requestId).toEqual(expect.stringMatching(/^req_/));
        return rest;
      };

      it('answers an unknown slug and another tenant’s current and retired slugs identically', async () => {
        app = await boot({ active_chapter_id: CHAPTER_B });

        const unknown = await resolve('nobody-here');
        const theirCurrent = await resolve('alpha-rpi');
        const theirRetired = await resolve('alpha-old');

        expect(unknown.status).toBe(404);
        expect(theirCurrent.status).toBe(404);
        expect(theirRetired.status).toBe(404);
        expect(comparable(unknown)).toEqual(comparable(theirCurrent));
        expect(comparable(unknown)).toEqual(comparable(theirRetired));
        expect(comparable(unknown)).toMatchObject({ code: 'tenant.not_found' });
        expect(JSON.stringify(theirCurrent.body)).not.toContain(CHAPTER_A);
        expect(JSON.stringify(theirRetired.body)).not.toContain('alpha-rpi');
      });

      it('resolves the caller’s own current slug without a redirect', async () => {
        app = await boot({ active_chapter_id: CHAPTER_B });

        const res = await resolve('beta-rpi');

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
          id: CHAPTER_B,
          name: 'Beta',
          kind: 'chapter',
          slug: 'beta-rpi',
          redirected: false,
        });
      });

      it('redirects the caller’s own retired slug to the current one', async () => {
        app = await boot({ active_chapter_id: CHAPTER_B });

        const res = await resolve('beta-old');

        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({
          id: CHAPTER_B,
          slug: 'beta-rpi',
          redirected: true,
        });
      });

      it('7. resolves a slug the tenant took back without a redirect', async () => {
        // The state after B retires `beta-rpi` and clears `retired_at` on
        // `beta-old` (the database half of test 7, that another tenant can't
        // insert a retired slug and the owner can take one back, is the
        // `tenant-slugs` PGlite tier).
        const tables = seed();
        tables.tenant_slugs = tables.tenant_slugs.map((row) =>
          row.chapter_id !== CHAPTER_B
            ? row
            : {
                ...row,
                retired_at:
                  row.slug === 'beta-rpi' ? '2026-11-20T00:00:00.000Z' : null,
              },
        );
        app = await boot({ active_chapter_id: CHAPTER_B }, tables);

        const back = await resolve('beta-old');
        const left = await resolve('beta-rpi');

        expect(back.body).toMatchObject({
          slug: 'beta-old',
          redirected: false,
        });
        expect(left.body).toMatchObject({ slug: 'beta-old', redirected: true });
      });
    });

    it('GET /v1/chapters carries each tenant’s slug and kind', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedTenants());

      const res = await request(app.getHttpServer())
        .get(`${V1}/chapters`)
        .set('authorization', 'Bearer token-bob');

      expect(res.status).toBe(200);
      const byId = Object.fromEntries(
        res.body.map(
          (s: {
            chapter_id: string;
            slug: string;
            kind: string;
            school: null;
          }) => [s.chapter_id, [s.slug, s.kind, s.school]],
        ),
      );
      expect(byId).toEqual({
        [CHAPTER_A]: ['alpha-rpi', 'chapter', null],
        [CHAPTER_B]: ['beta-rpi', 'chapter', null],
        [COUNCIL]: ['rpi-ifc', 'council', null],
      });
    });
  });

  describe('client-supplied chapter id outside ChapterGuard', () => {
    // #5933, settling #5925's review: these take a tenant id of any kind
    // the caller belongs to, and refuse every other id alike.
    it('activates a council the caller belongs to, and refuses one they don’t', async () => {
      const tables = seed();
      tables.members = [
        ...tables.members,
        {
          id: MEMBER_B_IN_COUNCIL,
          user_id: USER_B,
          chapter_id: COUNCIL,
          role_ids: [],
          custom_role_ids: [],
        },
      ];
      app = await boot({ active_chapter_id: CHAPTER_B }, tables);
      const server = app.getHttpServer();

      const own = await request(server)
        .post(`${V1}/chapters/${COUNCIL}/activate`)
        .set('authorization', 'Bearer token-bob');
      expect(own.status).toBe(201);
      expect(tables.users.find((u) => u.id === USER_B)?.active_chapter_id).toBe(
        COUNCIL,
      );

      const other = await request(server)
        .post(`${V1}/chapters/${CHAPTER_A}/activate`)
        .set('authorization', 'Bearer token-bob');
      expect(other.status).toBe(403);
    });

    it('keeps notification preferences for a council the caller belongs to, never one they don’t', async () => {
      const mine = seed();
      mine.members = [
        ...mine.members,
        {
          id: MEMBER_B_IN_COUNCIL,
          user_id: USER_B,
          chapter_id: COUNCIL,
          role_ids: [],
          custom_role_ids: [],
        },
      ];
      app = await boot({ active_chapter_id: CHAPTER_B }, mine);
      const asMember = await request(app.getHttpServer())
        .patch(`${V1}/notifications/preferences`)
        .set('authorization', 'Bearer token-bob')
        .send({ chapter_id: COUNCIL, category: 'chat', is_enabled: false });
      expect(asMember.status).toBe(200);
      await app.close();

      // The same council, Bob no longer in it.
      app = await boot({ active_chapter_id: CHAPTER_B }, seed());
      const asStranger = await request(app.getHttpServer())
        .patch(`${V1}/notifications/preferences`)
        .set('authorization', 'Bearer token-bob')
        .send({ chapter_id: COUNCIL, category: 'chat', is_enabled: false });
      expect(asStranger.status).toBe(403);
    });

    // `/notifications/preferences` carries no ChapterGuard — it takes the chapter
    // straight off the query string, so `assertChapterMembership` in
    // NotificationService is the only thing standing between Bob and chapter A.
    it('does not return another chapter’s notification preferences', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B });

      const res = await request(app.getHttpServer())
        .get(`${V1}/notifications/preferences`)
        .query({ chapterId: CHAPTER_A })
        .set('authorization', 'Bearer token-bob');

      expect(res.status).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain('is_enabled');
    });

    it('does not let a caller write notification preferences for another chapter', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B });

      const res = await request(app.getHttpServer())
        .patch(`${V1}/notifications/preferences`)
        .set('authorization', 'Bearer token-bob')
        .send({ chapter_id: CHAPTER_A, category: 'chat', is_enabled: false });

      expect(res.status).toBe(403);
    });
  });

  describe('conversations between chapters', () => {
    const DIRECT = '12121212-1212-4212-8212-121212121212';
    const DIRECT_MESSAGE = '34343434-3434-4434-8434-343434343434';
    /** The same people and more, in a group. */
    const GROUP = '13131313-1313-4313-8313-131313131313';
    const GROUP_MESSAGE = '35353535-3535-4535-8535-353535353535';
    const SECRET = 'Can we borrow the tent on Friday?';
    /** A request sent to whoever has a place, in the chapter it is in. */
    const REQUEST = '56565656-5656-4656-8656-565656565656';
    const REQUEST_SECRET = 'Could you lend us your grill next week?';
    /** Whose places it has: the user, and the chapter they talk from. */
    type Place = [user: string, chapter: string];
    let asked: [name: string, args: Record<string, unknown>][];
    /** Bob is a member who can be found, so far as the database says. */
    const SETTING = {
      offered: true,
      findable: true,
      schools: ['NS'],
      officer: false,
    };
    let finder: string;

    /** Bob in these chapters, with everything a role can hold in each. */
    async function bootWith(bobIn: string[], places: Place[]) {
      const tables = seed();
      tables.members = bobIn.map((chapter) => ({
        id: `${MEMBER_B.slice(0, 24)}${chapter.slice(24)}`,
        user_id: USER_B,
        chapter_id: chapter,
        role_ids: [ROLE_A],
        custom_role_ids: [],
      }));
      tables.roles = bobIn.map((chapter) => ({
        id: ROLE_A,
        chapter_id: chapter,
        name: 'President',
        permissions: ['*'],
      }));
      const channels = [
        [DIRECT, 'SHARED_DM'],
        [GROUP, 'SHARED_GROUP'],
      ].map(([id, type]) => ({
        id,
        chapter_id: null,
        name: 'direct',
        type,
        council_job: null,
        member_ids: null,
        is_read_only: false,
        archived_at: null,
      }));
      tables.chat_channels = channels;
      tables.chat_messages = [
        [DIRECT_MESSAGE, DIRECT],
        [GROUP_MESSAGE, GROUP],
      ].map(([id, channel_id]) => ({
        id,
        channel_id,
        sender_id: USER_A,
        from_chapter_id: CHAPTER_A,
        content: SECRET,
        type: 'TEXT',
        kind: 'text',
        payload: {},
        metadata: {},
        mentions: [],
        reply_to_id: null,
        thread_root_id: null,
        is_deleted: false,
        created_at: '2026-12-02T00:00:00.000Z',
      }));
      asked = [];
      finder = 'open';
      // What the database asks before it answers about a request.
      const isAsked = ({
        p_user_id,
        p_chapter_id,
        p_id = REQUEST,
      }: Record<string, unknown>) =>
        p_id === REQUEST &&
        places.some(
          ([user, chapter]) =>
            user === USER_B && user === p_user_id && chapter === p_chapter_id,
        );
      const record =
        (name: string, answer: (args: Record<string, unknown>) => unknown) =>
        (args: Record<string, unknown>) => {
          asked.push([name, args]);
          return answer(args);
        };
      app = await boot({ active_chapter_id: bobIn[0] }, tables, {
        chat_shared_seats: record(
          'chat_shared_seats',
          ({ p_user_id, p_chapter_id, p_channel_ids: ids }) =>
            places.some(
              ([user, chapter]) =>
                user === p_user_id && chapter === p_chapter_id,
            )
              ? channels
                  .filter(({ id }) => !ids || (ids as string[]).includes(id))
                  .map((channel) => ({
                    channel,
                    since: null,
                    council: null,
                    stopped: false,
                    closed: false,
                    texts_left: null,
                  }))
              : [],
        ),
        shared_finder_state: record('shared_finder_state', () => finder),
        chat_findable_setting: record('chat_findable_setting', () => [SETTING]),
        set_chat_findable: record('set_chat_findable', ({ p_findable }) =>
          p_findable ? [] : [SETTING],
        ),
        shared_dms: record('shared_dms', () => []),
        shared_groups: record('shared_groups', () => []),
        shared_group_own_people: record(
          'shared_group_own_people',
          ({ p_chapter_id }) =>
            p_chapter_id === CHAPTER_B ? [{ user_id: USER_B }] : [],
        ),
        start_shared_group: record('start_shared_group', () => ({
          refused: 'not_found',
        })),
        name_shared_group: record('name_shared_group', () => false),
        leave_shared_group: record('leave_shared_group', () => false),
        shared_conversations: record('shared_conversations', () => []),
        start_shared_dm: record('start_shared_dm', () => ({
          refused: 'not_found',
        })),
        person_between_chapters: record('person_between_chapters', () => null),
        find_people_between_chapters: record(
          'find_people_between_chapters',
          () => [],
        ),
        find_chapters_between: record('find_chapters_between', () => []),
        shared_requests_sent: record('shared_requests_sent', () => []),
        shared_requests_received: record('shared_requests_received', (args) =>
          isAsked(args)
            ? [
                {
                  id: REQUEST,
                  user_id: USER_A,
                  chapter_id: CHAPTER_A,
                  words: REQUEST_SECRET,
                  sent_at: '2026-12-02T00:00:00.000Z',
                  opened: false,
                  name: 'Alice',
                  avatar_url: null,
                  title: null,
                  chapter_name: 'Chapter A',
                  chapter_kind: 'chapter',
                  branding: null,
                },
              ]
            : [],
        ),
        send_shared_request: record('send_shared_request', () => ({
          refused: 'not_found',
        })),
        open_shared_request: record('open_shared_request', isAsked),
        accept_shared_request: record('accept_shared_request', (args) =>
          isAsked(args) ? { refused: 'stopped' } : null,
        ),
        decline_shared_request: record('decline_shared_request', isAsked),
        report_shared_request: record(
          'report_shared_request',
          ({ p_reporter, ...args }) =>
            isAsked({ ...args, p_user_id: p_reporter })
              ? { id: TASK_A, created: false }
              : null,
        ),
      });
    }

    /** Every way into what was said in it, or into who said it. */
    const WAYS_IN: [
      method: 'get' | 'post' | 'put' | 'patch' | 'delete',
      path: string,
      body?: object,
    ][] = [
      ['get', `/channels/${DIRECT}/messages`],
      [
        'post',
        `/channels/${DIRECT}/messages`,
        { content: 'Hi', client_message_id: TASK_A },
      ],
      [
        'get',
        `/channels/${DIRECT}/messages/attachments?message_ids=${DIRECT_MESSAGE}`,
      ],
      ['get', `/channels/${DIRECT}/messages/${DIRECT_MESSAGE}/attachments`],
      [
        'post',
        `/channels/${DIRECT}/upload-url`,
        { filename: 'a.pdf', content_type: 'application/pdf' },
      ],
      ['post', `/channels/${DIRECT}/read`],
      ['post', `/channels/${DIRECT}/leave`],
      ['get', `/shared-conversations/${DIRECT}/people`],
      ['patch', `/channels/messages/${DIRECT_MESSAGE}`, { content: 'Mine' }],
      ['delete', `/channels/messages/${DIRECT_MESSAGE}`],
      [
        'post',
        `/channels/messages/${DIRECT_MESSAGE}/actions`,
        { action_type: 'reaction:👍' },
      ],
      [
        'post',
        '/chat/reports',
        { message_id: DIRECT_MESSAGE, reason: 'harassment' },
      ],
      [
        'post',
        '/chat/reports/conversations',
        { channel_id: DIRECT, reason: 'harassment' },
      ],
    ];

    /** The same into a group, which has a name to change as well. */
    const INTO_GROUP: typeof WAYS_IN = [
      ...WAYS_IN.map(([method, path, body]): (typeof WAYS_IN)[number] => {
        const [there, said] = JSON.parse(
          JSON.stringify([path, body ?? null])
            .replaceAll(DIRECT_MESSAGE, GROUP_MESSAGE)
            .replaceAll(DIRECT, GROUP),
        ) as [string, object | null];
        return [method, there, said ?? undefined];
      }),
      ['put', `/channels/${GROUP}/name`, { name: 'Mine' }],
    ];

    /** Every way to look at or answer a request to start one. */
    const ANSWERS: typeof WAYS_IN = [
      ['post', `/shared-conversations/requests/${REQUEST}/open`],
      ['post', `/shared-conversations/requests/${REQUEST}/accept`],
      ['post', `/shared-conversations/requests/${REQUEST}/decline`],
      [
        'post',
        `/shared-conversations/requests/${REQUEST}/decline`,
        { block: true },
      ],
      [
        'post',
        '/chat/reports/requests',
        { request_id: REQUEST, reason: 'harassment' },
      ],
    ];

    const SEARCH: (typeof WAYS_IN)[number] = [
      'get',
      `/search?q=tent&fromUserId=${USER_A}`,
    ];

    const ask = (
      [method, path, body]: (typeof WAYS_IN)[number],
      chapter: string,
    ) => {
      const sent = asBob(
        request(app.getHttpServer())[method](`${V1}${path}`),
        chapter,
      );
      return body ? sent.send(body) : sent;
    };

    it('opens for someone in it, under the chapter they talk from (positive control)', async () => {
      await bootWith([CHAPTER_B], [[USER_B, CHAPTER_B]]);
      for (const [way] of [WAYS_IN, INTO_GROUP]) {
        const read = await ask(way, CHAPTER_B);
        expect(read.status).toBe(200);
        expect(JSON.stringify(read.body)).toContain(SECRET);
      }

      const list = await ask(['get', '/shared-conversations'], CHAPTER_B);
      expect(JSON.stringify(list.body)).toContain(REQUEST_SECRET);
      const answers: number[] = [];
      for (const answer of ANSWERS) {
        answers.push((await ask(answer, CHAPTER_B)).status);
      }
      expect(answers).toEqual([204, 403, 204, 204, 201]);
    });

    it.each<[who: string, chapter: string, bobIn: string[], places: Place[]]>([
      [
        'someone else at a chapter in it',
        CHAPTER_A,
        [CHAPTER_A],
        [[USER_A, CHAPTER_A]],
      ],
      [
        'someone in it who asks from their other chapter',
        CHAPTER_C,
        [CHAPTER_B, CHAPTER_C],
        [[USER_B, CHAPTER_B]],
      ],
      [
        'the president of a third chapter',
        CHAPTER_C,
        [CHAPTER_C],
        [[USER_A, CHAPTER_A]],
      ],
      [
        'an officer of the council over both',
        COUNCIL,
        [COUNCIL],
        [[USER_A, CHAPTER_A]],
      ],
      ['someone who has lost their place', CHAPTER_B, [CHAPTER_B], []],
    ])('gives nothing to %s', async (_, chapter, bobIn, places) => {
      await bootWith(bobIn, places);
      for (const way of [...WAYS_IN, ...INTO_GROUP, ...ANSWERS]) {
        const res = await ask(way, chapter);
        expect([way[1], res.status]).toEqual([way[1], 404]);
        expect(JSON.stringify(res.body)).not.toMatch(
          new RegExp(`${SECRET.slice(0, 12)}|${USER_A}|${CHAPTER_A}`),
        );
      }
      const list = await ask(['get', '/shared-conversations'], chapter);
      expect(list.status).toBe(200);
      expect(list.body.requests).toEqual({ received: [], sent: [] });
      expect(list.body.groups).toEqual([]);
      // Nor does looking for its words.
      const found = await ask(SEARCH, chapter);
      expect(found.status).toBe(200);
      expect(JSON.stringify(found.body)).not.toContain(SECRET);
    });

    it('is closed to someone removed from the chapter they talked from', async () => {
      await bootWith([CHAPTER_C], [[USER_B, CHAPTER_B]]);
      for (const way of [...WAYS_IN, ...INTO_GROUP, ...ANSWERS]) {
        const res = await ask(way, CHAPTER_B);
        expect([way[1], res.status]).toEqual([way[1], 403]);
        expectDeniedBody(res.body, 'chapter.context.invalid');
      }
    });

    it('asks who is reachable as the signed-in person, from the chapter they are in', async () => {
      await bootWith([CHAPTER_B], []);
      const others: (typeof WAYS_IN)[number][] = [
        ['get', '/shared-conversations'],
        ['get', '/other-chapters'],
        ['get', '/other-chapters/people?q=al'],
        ['get', '/other-chapters/group-people'],
        ['get', `/other-chapters/${CHAPTER_A}`],
        ['get', `/other-chapters/${CHAPTER_A}/people/${USER_A}`],
        ['put', '/other-chapters/me', { on: true }],
        ['put', '/other-chapters/me', { on: false }],
        [
          'post',
          '/shared-conversations',
          { user_id: USER_A, chapter_id: CHAPTER_A },
        ],
        [
          'post',
          '/shared-conversations/requests',
          {
            user_id: USER_A,
            chapter_id: CHAPTER_A,
            content: 'Hi',
            client_message_id: TASK_A,
          },
        ],
        ...ANSWERS,
        [
          'post',
          '/shared-conversations/groups',
          {
            people: [
              { user_id: USER_A, chapter_id: CHAPTER_A },
              { user_id: TASK_A, chapter_id: CHAPTER_C },
            ],
          },
        ],
      ];
      for (const other of others) {
        asked = [];
        const res = await ask(other, CHAPTER_B);
        expect(res.status).not.toBe(500);
        expect(asked.length).toBeGreaterThan(0);
        for (const [name, args] of asked) {
          const mine = Object.entries(args).filter(
            ([, value]) => value === USER_B || value === CHAPTER_B,
          );
          expect([name, mine.map(([, value]) => value).sort()]).toEqual([
            name,
            [CHAPTER_B, USER_B].sort(),
          ]);
        }
      }

      const before = asked.length;
      for (const other of [others[5], others[6]]) {
        const stranger = await ask(other, CHAPTER_C);
        expect(stranger.status).toBe(403);
        expectDeniedBody(stranger.body, 'chapter.context.invalid');
      }
      expect(asked.length).toBe(before);
    });

    it("turns on nobody's switch but the signed-in person's, and says only that it isn't there", async () => {
      await bootWith([CHAPTER_B], []);
      const refused = await ask(
        ['put', '/other-chapters/me', { on: true }],
        CHAPTER_B,
      );
      expect(refused.status).toBe(404);
      expect(refused.body.message).toBe('Setting not found');

      for (const theirs of [{ user_id: USER_A }, { chapter_id: CHAPTER_A }]) {
        await ask(
          ['put', '/other-chapters/me', { on: false, ...theirs }],
          CHAPTER_B,
        );
      }
      const sent = JSON.stringify(asked);
      expect(sent).toContain('set_chat_findable');
      expect(sent).not.toContain(USER_A);
      expect(sent).not.toContain(CHAPTER_A);
      for (const on of ['true', 1, null, undefined]) {
        const res = await ask(['put', '/other-chapters/me', { on }], CHAPTER_B);
        expect(res.status).toBe(400);
      }
    });

    it('tells a member who can be found that they find people, and of no chapter', async () => {
      await bootWith([CHAPTER_B], []);
      finder = 'none';
      const list = await ask(['get', '/shared-conversations'], CHAPTER_B);
      expect(list.body).toMatchObject({
        finder: 'none',
        finds_people: true,
        findable: { on: true, schools: ['NS'], officer: false },
      });
      const chapters = await ask(['get', '/other-chapters'], CHAPTER_B);
      expect(chapters.body).toEqual({ state: 'none', chapters: [] });
      expect(asked.map(([name]) => name)).not.toContain(
        'find_chapters_between',
      );
      const page = await ask(
        ['get', `/other-chapters/${CHAPTER_A}`],
        CHAPTER_B,
      );
      expect(page.status).toBe(404);
    });

    it('sends on the words of a request as typed, and a block only when asked for', async () => {
      await bootWith([CHAPTER_B], [[USER_B, CHAPTER_B]]);
      const words =
        'Swap weeks?\n\nSee https://Example.test/A%20b & <tell> me 👋';
      await ask(
        [
          'post',
          '/shared-conversations/requests',
          {
            user_id: USER_A,
            chapter_id: CHAPTER_A,
            content: words,
            client_message_id: TASK_A,
          },
        ],
        CHAPTER_B,
      );
      for (const body of [undefined, {}, { block: false }, { block: true }]) {
        await ask(
          ['post', `/shared-conversations/requests/${REQUEST}/decline`, body],
          CHAPTER_B,
        );
      }
      const given = (name: string, arg: string) =>
        asked.flatMap(([fn, args]) => (fn === name ? [args[arg]] : []));
      expect(given('send_shared_request', 'p_words')).toEqual([words]);
      expect(given('decline_shared_request', 'p_block')).toEqual([
        false,
        false,
        false,
        true,
      ]);
    });

    const alice = { user_id: USER_A, chapter_id: CHAPTER_A };
    const startGroup = (body: object) =>
      ask(['post', '/shared-conversations/groups', body], CHAPTER_B);

    it("names only the caller's own chapter's people for a group", async () => {
      await bootWith([CHAPTER_B, CHAPTER_C], []);
      const own = ['get', '/other-chapters/group-people'] as const;
      expect((await ask([...own], CHAPTER_B)).body).toEqual({
        user_ids: [USER_B],
      });
      expect((await ask([...own], CHAPTER_C)).body).toEqual({ user_ids: [] });
      const stranger = await ask([...own], CHAPTER_A);
      expect(stranger.status).toBe(403);
      expectDeniedBody(stranger.body, 'chapter.context.invalid');
    });

    it('says the same whoever can’t be in a group', async () => {
      await bootWith([CHAPTER_B], []);
      const bodies = new Set<string>();
      for (const other of [
        // A stranger, nobody at all, and someone of the caller's own chapter.
        { user_id: MEMBER_A, chapter_id: CHAPTER_C },
        { user_id: TASK_A, chapter_id: TASK_B },
        { user_id: MEMBER_A, chapter_id: CHAPTER_B },
      ]) {
        const res = await startGroup({ people: [alice, other] });
        expect(res.status).toBe(404);
        bodies.add(JSON.stringify({ ...res.body, requestId: null }));
      }
      expect([...bodies]).toHaveLength(1);
    });

    it('starts a group only from a list that could be one', async () => {
      await bootWith([CHAPTER_B], []);
      for (const body of [
        {},
        { people: null },
        { people: [alice] },
        { people: Array.from({ length: 20 }, () => alice) },
        { people: [alice, 'nobody'] },
        { people: [alice, { user_id: USER_A }] },
        { people: [alice, alice], from_all: 'yes' },
        { people: [alice, alice], created_by: USER_A },
      ]) {
        expect([body, (await startGroup(body)).status]).toEqual([body, 400]);
      }
      expect(asked).toEqual([]);
    });

    it('says the same about a person at the wrong chapter as about nobody', async () => {
      await bootWith([CHAPTER_B], []);
      const bodies = new Set<string>();
      for (const [user, chapter] of [
        [USER_A, CHAPTER_A],
        [USER_A, CHAPTER_C],
        [TASK_A, CHAPTER_A],
        [TASK_A, TASK_B],
      ]) {
        const card = await ask(
          ['get', `/other-chapters/${chapter}/people/${user}`],
          CHAPTER_B,
        );
        const start = await ask(
          [
            'post',
            '/shared-conversations',
            { user_id: user, chapter_id: chapter },
          ],
          CHAPTER_B,
        );
        const request = await ask(
          [
            'post',
            '/shared-conversations/requests',
            {
              user_id: user,
              chapter_id: chapter,
              content: 'Hi',
              client_message_id: TASK_A,
            },
          ],
          CHAPTER_B,
        );
        for (const res of [card, start, request]) {
          expect(res.status).toBe(404);
          bodies.add(JSON.stringify({ ...res.body, requestId: null }));
        }
      }
      expect([...bodies]).toHaveLength(1);
    });
  });

  describe('in-app notification history is active-chapter only (#1518)', () => {
    it('does not list another chapter’s rows while chapter B is active', async () => {
      app = await boot(
        { active_chapter_id: CHAPTER_B },
        seedDualChapterNotifications(),
      );

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/notifications`),
      );

      expect(res.status).toBe(200);
      expect(res.body.map((n: { id: string }) => n.id)).toEqual([NOTIF_B]);
      expect(JSON.stringify(res.body)).not.toContain(NOTIF_A);
      expect(JSON.stringify(res.body)).not.toContain('Chapter A notice');
    });

    it('does not list another chapter’s rows while chapter A is active', async () => {
      app = await boot(
        { active_chapter_id: CHAPTER_A },
        seedDualChapterNotifications(),
      );

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/notifications`),
        CHAPTER_A,
      );

      expect(res.status).toBe(200);
      expect(res.body.map((n: { id: string }) => n.id)).toEqual([NOTIF_A]);
      expect(JSON.stringify(res.body)).not.toContain(NOTIF_B);
      expect(JSON.stringify(res.body)).not.toContain('Chapter B notice');
    });

    it('does not mark another chapter’s notification read', async () => {
      app = await boot(
        { active_chapter_id: CHAPTER_B },
        seedDualChapterNotifications(),
      );

      const foreign = await asBob(
        request(app.getHttpServer()).patch(
          `${V1}/notifications/${NOTIF_A}/read`,
        ),
      );
      expect(foreign.status).toBe(404);

      const own = await asBob(
        request(app.getHttpServer()).patch(
          `${V1}/notifications/${NOTIF_B}/read`,
        ),
      );
      expect(own.status).toBe(200);
      expect(own.body.id).toBe(NOTIF_B);
      expect(own.body.read_at).toEqual(expect.any(String));
    });
  });

  describe('school context (SchoolGuard, #5929)', () => {
    const asBobAt = (req: request.Test, schoolId?: string) => {
      const authed = req.set('authorization', 'Bearer token-bob');
      return schoolId ? authed.set('x-school-id', schoolId) : authed;
    };

    function expectSchoolDenied(body: Record<string, unknown>): void {
      expect(body.code).toBe('school.context.invalid');
      expect(body.statusCode).toBe(403);
    }

    it('serves a school Bob is verified at, with his own membership', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedSchools());

      const res = await asBobAt(
        request(app.getHttpServer()).get(`${V1}/school`),
        SCHOOL_A,
      );

      expect(res.status).toBe(200);
      expect(res.body.school).toMatchObject({ id: SCHOOL_A, slug: 'school-a' });
      expect(res.body.verified_email).toBe(`${USER_B.slice(0, 4)}@example.edu`);
    });

    it("refuses another person's school, and one he left, with the same 403", async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedSchools());

      // Alice is a live member of B and Bob's row there has left_at set:
      // neither lets Bob in, and nothing of Alice's comes back.
      const res = await asBobAt(
        request(app.getHttpServer()).get(`${V1}/school`),
        SCHOOL_B,
      );

      expect(res.status).toBe(403);
      expectSchoolDenied(res.body);
      // `requestId` is a random UUID that can hold "3333" by chance (#7676's
      // CI run did), so it is left out of the leak check.
      const { requestId: _requestId, ...rest } = res.body as Record<
        string,
        unknown
      >;
      expect(JSON.stringify(rest)).not.toContain(USER_A.slice(0, 4));
    });

    it('answers an unknown school, a chapter id and a malformed id exactly as a foreign school', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedSchools());

      for (const id of [
        'f9f9f9f9-f9f9-49f9-89f9-f9f9f9f9f9f9',
        CHAPTER_B,
        'not-a-uuid',
      ]) {
        const res = await asBobAt(
          request(app.getHttpServer()).get(`${V1}/school`),
          id,
        );
        expect(res.status).toBe(403);
        expectSchoolDenied(res.body);
      }
    });

    it('refuses a suspended school even for a live member', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedSchools());

      const res = await asBobAt(
        request(app.getHttpServer()).get(`${V1}/school`),
        SCHOOL_SUSPENDED,
      );

      expect(res.status).toBe(403);
      expectSchoolDenied(res.body);
    });

    it('needs the header: neither the chapter header nor the claim stands in for a school', async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedSchools());

      const res = await asBob(request(app.getHttpServer()).get(`${V1}/school`));

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('school.context.required');
    });

    it("lists only Bob's own live schools, a suspended one left out", async () => {
      app = await boot({ active_chapter_id: CHAPTER_B }, seedSchools());

      const res = await asBobAt(
        request(app.getHttpServer()).get(`${V1}/schools/mine`),
      );

      expect(res.status).toBe(200);
      const ids = res.body.map((m: { school: { id: string } }) => m.school.id);
      expect(ids).toEqual([SCHOOL_A]);
      expect(ids).not.toContain(SCHOOL_B);
    });
  });

  /**
   * Affiliations and PNM records (#5974, `school-layer.md` § 4.3). Bob is in
   * chapter B and an officer of the council; a second council he isn't in
   * has a link of its own. One PNM is linked to chapter A only, another to
   * chapter B; both are on the council's list for the open season.
   */
  describe('affiliations and PNM records (#5974)', () => {
    const OTHER_COUNCIL = 'c6c6c6c6-c6c6-46c6-86c6-c6c6c6c6c6c6';
    const PNM_A = 'f5f5f5f5-f5f5-45f5-85f5-f5f5f5f5f5f5';
    const PNM_B = 'f6f6f6f6-f6f6-46f6-86f6-f6f6f6f6f6f6';
    const TERM = 'Spring 2027';
    const STAMP = '2027-01-11T00:00:00.000Z';

    function seedRecruitment(verified: string | null): SeededTables {
      const tables = seed();
      tables.members = [
        ...tables.members,
        {
          id: MEMBER_B_IN_COUNCIL,
          user_id: USER_B,
          chapter_id: COUNCIL,
          role_ids: [],
          custom_role_ids: [],
        },
      ];
      tables.chapters = tables.chapters.map((row) =>
        row.id === COUNCIL ? { ...row, council_verified_at: verified } : row,
      );
      const link = (id: string, council: string, chapter: string) => ({
        id,
        council_id: council,
        chapter_id: chapter,
        status: 'accepted',
        proposed_by_side: 'chapter',
        proposed_by: null,
        decided_by: null,
        decided_at: null,
        created_at: STAMP,
      });
      tables.council_chapters = [
        link('a1a1a1a1-0000-4000-8000-000000000001', COUNCIL, CHAPTER_A),
        link('a1a1a1a1-0000-4000-8000-000000000002', COUNCIL, CHAPTER_B),
        link('a1a1a1a1-0000-4000-8000-000000000003', OTHER_COUNCIL, CHAPTER_C),
      ];
      const pnm = (id: string, first: string) => ({
        id,
        school_id: SCHOOL_A,
        user_id: null,
        school_email: `${first.toLowerCase()}@rpi.edu`,
        email_verified_at: STAMP,
        first_name: first,
        last_name: 'Tier',
        preferred_name: null,
        class_year: 2030,
        phone: '5550001111',
        phone_shared: false,
        merged_into_id: null,
        created_via: 'interest_form',
        created_at: STAMP,
        updated_at: STAMP,
      });
      tables.pnms = [pnm(PNM_A, 'Ada'), pnm(PNM_B, 'Ben')];
      const interest = (id: string, pnmId: string, chapter: string) => ({
        id,
        pnm_id: pnmId,
        chapter_id: chapter,
        registration_id: null,
        source: 'interest_form',
        source_label: null,
        created_at: STAMP,
        withdrawn_at: null,
      });
      tables.pnm_interests = [
        interest('b1b1b1b1-0000-4000-8000-000000000001', PNM_A, CHAPTER_A),
        interest('b1b1b1b1-0000-4000-8000-000000000002', PNM_B, CHAPTER_B),
        interest('b1b1b1b1-0000-4000-8000-000000000003', PNM_B, CHAPTER_A),
      ];
      tables.rush_candidates = [];
      tables.council_recruitment_seasons = [
        {
          council_id: COUNCIL,
          term: TERM,
          opens_at: STAMP,
          closes_at: '2027-02-10T00:00:00.000Z',
          bid_window_opens_at: null,
          bid_window_closes_at: null,
          status: 'open',
          pnm_retention_days: 180,
          created_at: STAMP,
          updated_at: STAMP,
        },
      ];
      const registration = (id: string, pnmId: string) => ({
        id,
        pnm_id: pnmId,
        council_id: COUNCIL,
        term: TERM,
        status: 'registered',
        created_at: STAMP,
      });
      tables.pnm_council_registrations = [
        registration('c1c1c1c1-0000-4000-8000-000000000001', PNM_A),
        registration('c1c1c1c1-0000-4000-8000-000000000002', PNM_B),
      ];
      tables.council_pnm_access_log = [];
      return tables;
    }

    it('refuses the caller’s own chapter on every new council route (test 2)', async () => {
      app = await boot(
        { active_chapter_id: CHAPTER_B },
        seedRecruitment(STAMP),
      );
      const server = app.getHttpServer();

      for (const path of [
        '/council/chapters',
        '/council/chapters/candidates',
        '/council/chapters/invites',
        '/council/chapters/invites/candidates',
        '/council/recruitment/pnms',
        `/council/recruitment/pnms/${PNM_B}/phone`,
        '/council/recruitment/counts',
        '/council/recruitment/duplicates',
      ]) {
        const res = await asBob(request(server).get(`${V1}${path}`), CHAPTER_B);
        expect([path, res.status]).toEqual([path, 403]);
        expectDeniedBody(res.body, 'chapter.context.invalid');
      }
    });

    it('refuses the council on the chapter side’s routes (test 1)', async () => {
      app = await boot(
        { active_chapter_id: CHAPTER_B },
        seedRecruitment(STAMP),
      );
      const server = app.getHttpServer();

      for (const path of ['/chapter/affiliations', `/pnms/${PNM_B}`]) {
        const res = await asBob(request(server).get(`${V1}${path}`), COUNCIL);
        expect([path, res.status]).toEqual([path, 403]);
        expectDeniedBody(res.body, 'chapter.context.invalid');
      }
    });

    it('lists only the council’s own chapters, never another council’s link', async () => {
      app = await boot(
        { active_chapter_id: CHAPTER_B },
        seedRecruitment(STAMP),
      );

      const res = await asBob(
        request(app.getHttpServer()).get(`${V1}/council/chapters`),
        COUNCIL,
      );

      expect(res.status).toBe(200);
      const chapterIds = res.body.map(
        (row: { chapter: { id: string } }) => row.chapter.id,
      );
      expect(chapterIds.sort()).toEqual([CHAPTER_A, CHAPTER_B].sort());
      expect(JSON.stringify(res.body)).not.toContain(CHAPTER_C);
    });

    it('a chapter can’t read a PNM linked only to another chapter: 404, not 403 (test 5)', async () => {
      app = await boot(
        { active_chapter_id: CHAPTER_B },
        seedRecruitment(STAMP),
      );
      const server = app.getHttpServer();

      const foreign = await asBob(request(server).get(`${V1}/pnms/${PNM_A}`));
      expect(foreign.status).toBe(404);
      expect(foreign.body.code).toBe('pnm.not_found');

      const own = await asBob(request(server).get(`${V1}/pnms/${PNM_B}`));
      expect(own.status).toBe(200);
      expect(own.body).toMatchObject({ id: PNM_B, phone: null });
    });

    // Tests 8 and 14, the list itself, are proven on `council_master_list` in
    // `scripts/pglite/tiers/school-affiliations-pnms.mjs`: the rule lives there.
  });
});
