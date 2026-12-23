import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RUSH_MEMBER_PERMISSIONS } from '@repo/validation';
import { RushMarkController } from './rush-mark.controller';
import { RetiredRushBidController } from './retired-rush-bid.controller';
import { PermissionsGuard } from '../guards/permissions.guard';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { REQUIRED_MODULE_KEY } from '../decorators/module.decorator';
import type { RushMarkService } from '../../application/services/rush-mark.service';
import type { FrappSupabaseClient } from '../../infrastructure/supabase/database.types';
import { SystemPermissions } from '#domain/constants/permissions';
import { GoneError } from '#domain/errors/domain-error';

/**
 * A prospect's marks take `rush:bid`, as giving the bid does
 * (`spec/behavior/ifc-recruitment.md` § Bids). The key is pinned per route
 * and the real `PermissionsGuard` run against each, so dropping a decorator
 * lets any member mark a prospect only with a failing test.
 */
describe('RushMarkController permissions', () => {
  const controller = new RushMarkController({} as RushMarkService);
  const ROUTES = [
    'undoBid',
    'saidNo',
    'undoSaidNo',
    'joined',
    'undoJoined',
  ] as const;

  it.each([RushMarkController, RetiredRushBidController])(
    '%p is floored at members:view behind the rush module',
    (Controller) => {
      expect(Reflect.getMetadata(PERMISSIONS_KEY, Controller)).toEqual([
        SystemPermissions.MEMBERS_VIEW,
      ]);
      expect(Reflect.getMetadata(REQUIRED_MODULE_KEY, Controller)).toBe('rush');
    },
  );

  const guardFor = (permissions: readonly string[]) => {
    const from = (table: string) => {
      const chain = {
        select: () => chain,
        in: () => chain,
        eq: () => chain,
        then: (resolve: (result: { data: unknown[] }) => unknown) =>
          resolve({
            data: table === 'roles' ? [{ permissions: [...permissions] }] : [],
          }),
      };
      return chain;
    };
    return new PermissionsGuard(new Reflector(), {
      from,
    } as unknown as FrappSupabaseClient);
  };

  const contextFor = (handler: (typeof ROUTES)[number]): ExecutionContext =>
    ({
      getHandler: () => controller[handler],
      getClass: () => RushMarkController,
      switchToHttp: () => ({
        getRequest: () => ({
          member: { role_ids: ['role-1'], custom_role_ids: [] },
          chapterId: 'chapter-1',
        }),
      }),
    }) as unknown as ExecutionContext;

  describe.each(ROUTES)('%s', (handler) => {
    it('refuses a role that holds every other rush key', async () => {
      const others = [
        SystemPermissions.MEMBERS_VIEW,
        ...RUSH_MEMBER_PERMISSIONS,
        SystemPermissions.RUSH_MANAGE,
      ].filter((held) => held !== SystemPermissions.RUSH_BID);
      await expect(
        guardFor(others).canActivate(contextFor(handler)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('admits a role holding rush:bid', async () => {
      await expect(
        guardFor([
          SystemPermissions.MEMBERS_VIEW,
          SystemPermissions.RUSH_BID,
        ]).canActivate(contextFor(handler)),
      ).resolves.toBe(true);
    });
  });

  it('hands each route the prospect, the chapter and who is marking', async () => {
    const marks = {
      undoBid: jest.fn(),
      markSaidNo: jest.fn(),
      undoSaidNo: jest.fn(),
      markJoined: jest.fn(),
      undoJoined: jest.fn(),
    };
    const wired = new RushMarkController(marks as unknown as RushMarkService);
    await wired.undoBid('ch-1', 'user-1', 'cand-1');
    await wired.saidNo('ch-1', 'user-1', 'cand-1');
    await wired.undoSaidNo('ch-1', 'user-1', 'cand-1');
    await wired.joined('ch-1', 'user-1', 'cand-1');
    await wired.undoJoined('ch-1', 'user-1', 'cand-1');
    for (const called of Object.values(marks)) {
      expect(called.mock.calls).toEqual([['cand-1', 'ch-1', 'user-1']]);
    }
  });
});

describe('RetiredRushBidController', () => {
  it('answers 410 on each route a shipped phone still calls', () => {
    const controller = new RetiredRushBidController();
    for (const route of ['accept', 'confirm', 'rescind'] as const) {
      expect(() => controller[route]()).toThrow(GoneError);
    }
  });
});
