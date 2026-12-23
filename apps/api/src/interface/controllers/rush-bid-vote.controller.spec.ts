import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RUSH_MEMBER_PERMISSIONS } from '@repo/validation';
import { RushBidVoteController } from './rush-bid-vote.controller';
import { PermissionsGuard } from '../guards/permissions.guard';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { REQUIRED_MODULE_KEY } from '../decorators/module.decorator';
import type { RushBidVoteService } from '../../application/services/rush-bid-vote.service';
import type { FrappSupabaseClient } from '../../infrastructure/supabase/database.types';
import { SystemPermissions } from '#domain/constants/permissions';

const RUNNER_ROUTES = [
  'start',
  'enterResults',
  'openName',
  'closeName',
  'skipName',
  'close',
  'extend',
  'end',
] as const;
const MEMBER_ROUTES = ['running', 'get', 'cast', 'voters'] as const;
type Route = (typeof RUNNER_ROUTES)[number] | (typeof MEMBER_ROUTES)[number];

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
    getHandler: () => RushBidVoteController.prototype[route],
    getClass: () => RushBidVoteController,
    switchToHttp: () => ({
      getRequest: () => ({
        member: { role_ids: ['role-1'], custom_role_ids: [] },
        chapterId: 'chapter-1',
      }),
    }),
  }) as unknown as ExecutionContext;

/**
 * Running a vote takes `rush:run_vote`; reading and answering one takes no
 * recruitment key, because the voter list decides (`spec/behavior/rush.md`
 * § Voting on bids). The real `PermissionsGuard` runs against each route.
 */
describe('RushBidVoteController permissions', () => {
  it('is floored at members:view behind the rush module', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, RushBidVoteController)).toEqual(
      [SystemPermissions.MEMBERS_VIEW],
    );
    expect(
      Reflect.getMetadata(REQUIRED_MODULE_KEY, RushBidVoteController),
    ).toBe('rush');
  });

  it.each(RUNNER_ROUTES)('%s takes rush:run_vote', async (route) => {
    const others = [
      SystemPermissions.MEMBERS_VIEW,
      ...RUSH_MEMBER_PERMISSIONS,
      SystemPermissions.RUSH_MANAGE,
      SystemPermissions.RUSH_VIEW_RESULTS,
    ];
    expect(others).not.toContain(SystemPermissions.RUSH_RUN_VOTE);
    await expect(
      guardFor(others).canActivate(contextFor(route)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      guardFor([
        SystemPermissions.MEMBERS_VIEW,
        SystemPermissions.RUSH_RUN_VOTE,
      ]).canActivate(contextFor(route)),
    ).resolves.toBe(true);
  });

  it.each(MEMBER_ROUTES)(
    '%s is open to a voter who can’t open Recruitment',
    async (route) => {
      await expect(
        guardFor([SystemPermissions.MEMBERS_VIEW]).canActivate(
          contextFor(route),
        ),
      ).resolves.toBe(true);
    },
  );
});

describe('RushBidVoteController', () => {
  const vote = { id: 'vote-1' };
  const service = {
    running: jest.fn().mockResolvedValue(vote),
    get: jest.fn().mockResolvedValue(vote),
    start: jest.fn().mockResolvedValue(vote),
    recordResults: jest.fn().mockResolvedValue(vote),
    cast: jest.fn().mockResolvedValue({ voted: 4, mode: 'room' }),
    answers: jest.fn(),
    openName: jest.fn(),
    closeName: jest.fn(),
    skipName: jest.fn(),
    closeDay: jest.fn(),
    extend: jest.fn(),
    end: jest.fn(),
  };
  const controller = new RushBidVoteController(
    service as unknown as RushBidVoteService,
  );

  it('wraps the running vote, so none reads as null', async () => {
    await expect(controller.running('ch-1', 'user-1')).resolves.toEqual({
      vote,
    });
    service.running.mockResolvedValueOnce(null);
    await expect(controller.running('ch-1', 'user-1')).resolves.toEqual({
      vote: null,
    });
  });

  it('hands each write what it is about and who is doing it', async () => {
    await controller.start('ch-1', 'user-1', { mode: 'room' });
    expect(service.start).toHaveBeenCalledWith('ch-1', 'user-1', 'room', null);
    const results = [{ candidate_id: 'cand-1', passed: false }];
    await controller.enterResults('ch-1', 'user-1', { results });
    expect(service.recordResults).toHaveBeenCalledWith(
      'ch-1',
      'user-1',
      results,
    );
    await expect(
      controller.cast('ch-1', 'user-1', 'name-1', { answer: 'abstain' }),
    ).resolves.toEqual({ voted: 4, mode: 'room' });
    expect(service.cast).toHaveBeenCalledWith(
      'ch-1',
      'name-1',
      'user-1',
      'abstain',
    );
    for (const [route, called] of [
      ['voters', service.answers],
      ['openName', service.openName],
      ['closeName', service.closeName],
      ['skipName', service.skipName],
      ['get', service.get],
      ['close', service.closeDay],
      ['extend', service.extend],
      ['end', service.end],
    ] as const) {
      await controller[route]('ch-1', 'user-1', 'id-1');
      expect(called.mock.calls).toEqual([['ch-1', 'id-1', 'user-1']]);
    }
  });
});
