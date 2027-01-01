import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RUSH_MEMBER_PERMISSIONS } from '@repo/validation';
import { RushBountyController } from './rush-bounty.controller';
import { PermissionsGuard } from '../guards/permissions.guard';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { REQUIRED_MODULE_KEY } from '../decorators/module.decorator';
import type { FrappSupabaseClient } from '../../infrastructure/supabase/database.types';
import { SystemPermissions } from '#domain/constants/permissions';

const RUNNER_ROUTES = ['post', 'change', 'end', 'confirm', 'sendBack'] as const;
const EARNER_ROUTES = ['take', 'turnIn', 'giveBack'] as const;
type Route =
  (typeof RUNNER_ROUTES)[number] | (typeof EARNER_ROUTES)[number] | 'board';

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

const contextFor = (route: Route): ExecutionContext =>
  ({
    getHandler: () => RushBountyController.prototype[route],
    getClass: () => RushBountyController,
    switchToHttp: () => ({
      getRequest: () => ({
        member: { role_ids: ['role-1'], custom_role_ids: [] },
        chapterId: 'chapter-1',
      }),
    }),
  }) as unknown as ExecutionContext;

/**
 * Running the board takes `rush:bounties`; earning on it takes `rush:add`,
 * which every member holds by default (`spec/behavior/rush.md` § Bounties).
 * The real `PermissionsGuard` runs against each route.
 */
describe('RushBountyController permissions', () => {
  it('is floored at members:view and rush:view behind the rush module', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, RushBountyController)).toEqual([
      SystemPermissions.MEMBERS_VIEW,
      SystemPermissions.RUSH_VIEW,
    ]);
    expect(Reflect.getMetadata(REQUIRED_MODULE_KEY, RushBountyController)).toBe(
      'rush',
    );
  });

  it.each(RUNNER_ROUTES)('%s takes rush:bounties', async (route) => {
    const member = [SystemPermissions.MEMBERS_VIEW, ...RUSH_MEMBER_PERMISSIONS];
    expect(member).not.toContain(SystemPermissions.RUSH_BOUNTIES);
    await expect(
      guardFor(member).canActivate(contextFor(route)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      guardFor([
        SystemPermissions.MEMBERS_VIEW,
        SystemPermissions.RUSH_VIEW,
        SystemPermissions.RUSH_BOUNTIES,
      ]).canActivate(contextFor(route)),
    ).resolves.toBe(true);
  });

  it.each(EARNER_ROUTES)('%s takes rush:add', async (route) => {
    await expect(
      guardFor([
        SystemPermissions.MEMBERS_VIEW,
        SystemPermissions.RUSH_VIEW,
        SystemPermissions.RUSH_BOUNTIES,
      ]).canActivate(contextFor(route)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      guardFor([
        SystemPermissions.MEMBERS_VIEW,
        SystemPermissions.RUSH_VIEW,
        SystemPermissions.RUSH_ADD,
      ]).canActivate(contextFor(route)),
    ).resolves.toBe(true);
  });

  it('opens the board to either key, and to neither refuses it', async () => {
    await expect(
      guardFor([
        SystemPermissions.MEMBERS_VIEW,
        SystemPermissions.RUSH_VIEW,
      ]).canActivate(contextFor('board')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    // Running bounties without seeing prospects opens nothing.
    await expect(
      guardFor([
        SystemPermissions.MEMBERS_VIEW,
        SystemPermissions.RUSH_BOUNTIES,
      ]).canActivate(contextFor('board')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    for (const key of [
      SystemPermissions.RUSH_ADD,
      SystemPermissions.RUSH_BOUNTIES,
    ]) {
      await expect(
        guardFor([
          SystemPermissions.MEMBERS_VIEW,
          SystemPermissions.RUSH_VIEW,
          key,
        ]).canActivate(contextFor('board')),
      ).resolves.toBe(true);
    }
  });
});
