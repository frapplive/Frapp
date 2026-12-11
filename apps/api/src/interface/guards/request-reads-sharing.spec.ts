import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ChapterGuard, prefetchChapterContext } from './chapter.guard';
import { PermissionsGuard } from './permissions.guard';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseRoleRepository } from '../../infrastructure/supabase/repositories/supabase-role.repository';
import {
  runWithRequestReads,
  sealRequestReadsForWrites,
} from '../../infrastructure/supabase/request-reads';
import { forgetRequestContext } from '../../infrastructure/supabase/request-context-cache';
import { REQUEST_CONTEXT_HOLD_MS } from '../../infrastructure/supabase/held-lookups';
import type { FrappSupabaseClient } from '../../infrastructure/supabase/database.types';

/**
 * The whole point of #3728's per-request store, end to end through the real
 * pieces: the prefetch, `ChapterGuard`, `PermissionsGuard`, and the
 * repositories the handler's access checks call (`ChannelAccessService`
 * reads membership through `findByUserAndChapter`, `RbacService` reads roles
 * through `findByIds`). In one GET each of those rows is read once. If any of
 * them stops going through the shared read, or its key drifts from the
 * others', a count here goes up. With a chapter named, the prefetch reads all
 * four in one call (`get_request_context`, #3583), so nothing else reads at
 * all.
 */
describe('one GET reads membership and roles once (#3728)', () => {
  const CHAPTER = '44444444-4444-4444-8444-444444444444';

  let reads: string[];
  let supabase: FrappSupabaseClient;

  beforeEach(() => {
    reads = [];
    const from = jest.fn((table: string) => {
      reads.push(table);
      const row =
        table === 'users'
          ? { id: 'user-s' }
          : table === 'chapters'
            ? {
                subscription_status: 'active',
                enabled_modules: null,
                kind: 'chapter',
              }
            : table === 'members'
              ? {
                  id: 'member-s',
                  user_id: 'user-s',
                  chapter_id: CHAPTER,
                  // Out of order on purpose: the roles key must not depend on it.
                  role_ids: ['role-b', 'role-a'],
                }
              : [
                  {
                    id: 'role-a',
                    chapter_id: CHAPTER,
                    permissions: ['members:view'],
                  },
                  { id: 'role-b', chapter_id: CHAPTER, permissions: [] },
                ];
      const answer = () => Promise.resolve({ data: row, error: null });
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.is = () => chain;
      chain.in = () => chain;
      chain.maybeSingle = answer;
      chain.then = (
        resolve: (value: unknown) => unknown,
        reject: (reason: unknown) => unknown,
      ) => answer().then(resolve, reject);
      return chain;
    });
    // The prefetch's one call (#3583), answering the same rows.
    const rpc = jest.fn((name: string) => {
      reads.push(`rpc:${name}`);
      return Promise.resolve({
        data: {
          user: { id: 'user-s' },
          chapter: {
            subscription_status: 'active',
            enabled_modules: null,
            kind: 'chapter',
          },
          member: {
            id: 'member-s',
            user_id: 'user-s',
            chapter_id: CHAPTER,
            role_ids: ['role-b', 'role-a'],
          },
          roles: [
            {
              id: 'role-a',
              chapter_id: CHAPTER,
              permissions: ['members:view'],
            },
            { id: 'role-b', chapter_id: CHAPTER, permissions: [] },
          ],
        },
        error: null,
      });
    });
    supabase = { from, rpc } as unknown as FrappSupabaseClient;
  });

  class ChatLikeController {}
  Reflect.defineMetadata(PERMISSIONS_KEY, ['members:view'], ChatLikeController);

  const context = (request: object): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => () => undefined,
      getClass: () => ChatLikeController,
    }) as unknown as ExecutionContext;

  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it('across the prefetch, both guards and the handler’s repository reads', async () => {
    const reflector = new Reflector();
    const chapterGuard = new ChapterGuard(supabase, reflector);
    const permissionsGuard = new PermissionsGuard(reflector, supabase);
    const members = new SupabaseMemberRepository(supabase);
    const roles = new SupabaseRoleRepository(supabase);
    const request = {
      method: 'GET',
      headers: { 'x-chapter-id': CHAPTER },
      supabaseUser: { id: 'auth-s' },
    };

    await runWithRequestReads('GET', async () => {
      prefetchChapterContext(supabase, 'auth-s', undefined, request.headers);
      await settle();

      await expect(chapterGuard.canActivate(context(request))).resolves.toBe(
        true,
      );
      await expect(
        permissionsGuard.canActivate(context(request)),
      ).resolves.toBe(true);

      // The handler: ChannelAccessService and RbacService, twice over as on a
      // channel list.
      for (let i = 0; i < 2; i++) {
        const member = await members.findByUserAndChapter('user-s', CHAPTER);
        await roles.findByIds(member!.role_ids, CHAPTER);
      }
    });

    expect(reads).toEqual(['rpc:get_request_context']);
  });

  it('reuses guard-loaded member and roles in a POST handler and reads fresh after a member or role mutation', async () => {
    const reflector = new Reflector();
    const chapterGuard = new ChapterGuard(supabase, reflector);
    const permissionsGuard = new PermissionsGuard(reflector, supabase);
    const members = new SupabaseMemberRepository(supabase);
    const roles = new SupabaseRoleRepository(supabase);
    const request = {
      method: 'POST',
      headers: { 'x-chapter-id': CHAPTER },
      supabaseUser: { id: 'auth-post' },
    };

    // Add write chain support (`update` / `single`) to the mock supabase client.
    const baseFrom = supabase.from as jest.Mock;
    baseFrom.mockImplementation((table: string) => {
      reads.push(table);
      const row =
        table === 'members'
          ? {
              id: 'member-s',
              user_id: 'user-s',
              chapter_id: CHAPTER,
              role_ids: ['role-b', 'role-a'],
            }
          : [
              {
                id: 'role-a',
                chapter_id: CHAPTER,
                permissions: ['members:view'],
              },
              { id: 'role-b', chapter_id: CHAPTER, permissions: [] },
            ];
      const answer = () => Promise.resolve({ data: row, error: null });
      const singleAnswer = () =>
        Promise.resolve({
          data: Array.isArray(row) ? row[0] : row,
          error: null,
        });
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.update = () => chain;
      chain.eq = () => chain;
      chain.is = () => chain;
      chain.in = () => chain;
      chain.maybeSingle = answer;
      chain.single = singleAnswer;
      chain.then = (
        resolve: (value: unknown) => unknown,
        reject: (reason: unknown) => unknown,
      ) => answer().then(resolve, reject);
      return chain;
    });

    await runWithRequestReads('POST', async () => {
      prefetchChapterContext(supabase, 'auth-post', undefined, request.headers);
      await settle();

      await expect(chapterGuard.canActivate(context(request))).resolves.toBe(
        true,
      );
      await expect(
        permissionsGuard.canActivate(context(request)),
      ).resolves.toBe(true);

      // RequestReadsInterceptor runs before the handler.
      sealRequestReadsForWrites();

      // Handler reads member and roles: served from guard-loaded context (0 extra DB calls).
      const m1 = await members.findByUserAndChapter('user-s', CHAPTER);
      const r1 = await roles.findByIds(m1!.role_ids, CHAPTER);
      expect(r1).toHaveLength(2);
      expect(reads).toEqual(['rpc:get_request_context']);

      // Mutating members evicts the per-request member entry -> next read hits Postgres.
      await members.update('member-s', { has_completed_onboarding: true });
      await members.findByUserAndChapter('user-s', CHAPTER);
      expect(reads).toEqual(['rpc:get_request_context', 'members', 'members']);

      // Mutating roles evicts the per-request roles entry -> next read hits Postgres.
      await roles.update('role-a', { name: 'Updated' });
      await roles.findByIds(m1!.role_ids, CHAPTER);
      expect(reads).toEqual([
        'rpc:get_request_context',
        'members',
        'members',
        'roles',
        'roles',
      ]);
    });
  });

  it('without the store, the same steps read each row every time', async () => {
    const reflector = new Reflector();
    const request = {
      method: 'GET',
      headers: { 'x-chapter-id': CHAPTER },
      supabaseUser: { id: 'auth-s2' },
    };
    await new ChapterGuard(supabase, reflector).canActivate(context(request));
    await new PermissionsGuard(reflector, supabase).canActivate(
      context(request),
    );
    await new SupabaseMemberRepository(supabase).findByUserAndChapter(
      'user-s',
      CHAPTER,
    );

    expect(reads.filter((table) => table === 'members')).toHaveLength(2);
    expect(reads.filter((table) => table === 'roles')).toHaveLength(1);
  });

  describe('across requests, the held request context (#7465)', () => {
    afterEach(() => {
      forgetRequestContext();
      jest.restoreAllMocks();
    });

    /** One request's guards, in its own store, as `method`. */
    const guardOnce = (authId: string, method: string) =>
      runWithRequestReads(method, async () => {
        const request = {
          method,
          headers: { 'x-chapter-id': CHAPTER },
          supabaseUser: { id: authId },
        };
        prefetchChapterContext(supabase, authId, undefined, request.headers);
        await settle();
        await new ChapterGuard(supabase, new Reflector()).canActivate(
          context(request),
        );
      });

    const contextCalls = () =>
      reads.filter((read) => read === 'rpc:get_request_context').length;

    it('a later GET inside the hold reuses the first one’s answer', async () => {
      await guardOnce('auth-h1', 'GET');
      await guardOnce('auth-h1', 'GET');
      await guardOnce('auth-h1', 'HEAD');
      expect(contextCalls()).toBe(1);
    });

    it('a request that may write reads its own, every time', async () => {
      await guardOnce('auth-h2', 'GET');
      await guardOnce('auth-h2', 'POST');
      await guardOnce('auth-h2', 'PATCH');
      expect(contextCalls()).toBe(3);
    });

    it('past the hold, a GET reads again', async () => {
      const now = jest.spyOn(performance, 'now').mockReturnValue(1_000);
      await guardOnce('auth-h3', 'GET');
      now.mockReturnValue(1_000 + REQUEST_CONTEXT_HOLD_MS + 1);
      await guardOnce('auth-h3', 'GET');
      expect(contextCalls()).toBe(2);
    });

    it('a membership write in the chapter drops it at once', async () => {
      await guardOnce('auth-h4', 'GET');
      const members = new SupabaseMemberRepository({
        ...supabase,
        rpc: () => Promise.resolve({ data: [], error: null }),
      } as unknown as FrappSupabaseClient);
      await members.setRoleIds(CHAPTER, 'member-s', [], []);
      await guardOnce('auth-h4', 'GET');
      expect(contextCalls()).toBe(2);
    });

    it('a write in another chapter leaves it held', async () => {
      await guardOnce('auth-h5', 'GET');
      forgetRequestContext('55555555-5555-4555-8555-555555555555');
      await guardOnce('auth-h5', 'GET');
      expect(contextCalls()).toBe(1);
    });

    it('a failed call is not held', async () => {
      const rpc = supabase.rpc as unknown as jest.Mock;
      rpc.mockImplementationOnce((name: string) => {
        reads.push(`rpc:${name}`);
        return Promise.resolve({
          data: null,
          error: { message: 'down', code: '57014' },
        });
      });
      await guardOnce('auth-h6', 'GET');
      await guardOnce('auth-h6', 'GET');
      expect(contextCalls()).toBe(2);
    });
  });
});
