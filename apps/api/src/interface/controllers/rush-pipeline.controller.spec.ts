import { RushPipelineController } from './rush-pipeline.controller';
import {
  PERMISSIONS_ANY_KEY,
  PERMISSIONS_KEY,
} from '../decorators/permissions.decorator';
import { REQUIRED_MODULE_KEY } from '../decorators/module.decorator';
import type { RushPipelineService } from '../../application/services/rush-pipeline.service';
import type { RushSettingsService } from '../../application/services/rush-settings.service';
import type { RbacService } from '../../application/services/rbac.service';
import { SystemPermissions } from '#domain/constants/permissions';

/**
 * The pipeline's routes (#5924). Each key is the whole gate on its route, so
 * a dropped or swapped decorator would let any member edit stages or read
 * notes with no other test noticing.
 */
describe('RushPipelineController permissions', () => {
  const controller = new RushPipelineController(
    {} as RushPipelineService,
    {} as RushSettingsService,
    {} as RbacService,
  );

  const ROUTES = [
    ['pipeline', SystemPermissions.RUSH_VIEW],
    ['stages', SystemPermissions.RUSH_VIEW],
    ['saveStages', SystemPermissions.RUSH_MANAGE],
    ['moveStage', SystemPermissions.RUSH_ADD],
    ['createTag', SystemPermissions.RUSH_MANAGE],
    ['renameTag', SystemPermissions.RUSH_MANAGE],
    ['deleteTag', SystemPermissions.RUSH_MANAGE],
    ['setTags', SystemPermissions.RUSH_NOTES],
    ['rate', SystemPermissions.RUSH_VOTE],
    ['notes', SystemPermissions.RUSH_READ_NOTES],
    ['addNote', SystemPermissions.RUSH_NOTES],
    ['editNote', SystemPermissions.RUSH_NOTES],
    ['settings', SystemPermissions.RUSH_VIEW],
    ['saveSettings', SystemPermissions.RUSH_MANAGE],
    ['contacts', SystemPermissions.RUSH_VIEW],
    ['logContact', SystemPermissions.RUSH_ADD],
    ['setFollowUp', SystemPermissions.RUSH_ADD],
    ['clearFollowUp', SystemPermissions.RUSH_ADD],
  ] as const;

  it('floors every route at members:view behind the rush module', () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, RushPipelineController),
    ).toEqual([SystemPermissions.MEMBERS_VIEW]);
    expect(
      Reflect.getMetadata(REQUIRED_MODULE_KEY, RushPipelineController),
    ).toBe('rush');
  });

  it.each(ROUTES)('%s requires %s', (handler, permission) => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, controller[handler])).toEqual([
      permission,
    ]);
    expect(
      Reflect.getMetadata(PERMISSIONS_ANY_KEY, controller[handler]),
    ).toBeUndefined();
  });

  it('deleteNote requires rush:notes or rush:manage', () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_ANY_KEY, controller.deleteNote),
    ).toEqual([SystemPermissions.RUSH_NOTES, SystemPermissions.RUSH_MANAGE]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, controller.deleteNote),
    ).toBeUndefined();
  });
});

it('setOwner requires rush:add or rush:manage (#5934)', () => {
  const controller = new RushPipelineController(
    {} as RushPipelineService,
    {} as RushSettingsService,
    {} as RbacService,
  );
  expect(Reflect.getMetadata(PERMISSIONS_ANY_KEY, controller.setOwner)).toEqual(
    [SystemPermissions.RUSH_ADD, SystemPermissions.RUSH_MANAGE],
  );
  expect(
    Reflect.getMetadata(PERMISSIONS_KEY, controller.setOwner),
  ).toBeUndefined();
});

describe('RushPipelineController permission reads', () => {
  const build = (held: boolean, permissions: string[] = []) => {
    const pipelineService = {
      getPipeline: jest.fn().mockResolvedValue({}),
      deleteNote: jest.fn().mockResolvedValue(undefined),
    };
    const rbacService = {
      memberHasAnyPermission: jest.fn().mockResolvedValue(held),
      getEffectivePermissions: jest.fn().mockResolvedValue(permissions),
    };
    const controller = new RushPipelineController(
      pipelineService as unknown as RushPipelineService,
      {} as RushSettingsService,
      rbacService as unknown as RbacService,
    );
    return { controller, pipelineService, rbacService };
  };

  it.each([
    [SystemPermissions.RUSH_VIEW, [true, false, false]],
    [SystemPermissions.RUSH_VIEW_RESULTS, [false, true, false]],
    [SystemPermissions.RUSH_RUN_VOTE, [false, false, true]],
    ['*', [true, true, true]],
  ])(
    'pipeline passes on what a viewer holding %s may read',
    async (permission, [seesProspects, seesRatings, runsVotes]) => {
      const { controller, pipelineService, rbacService } = build(false, [
        SystemPermissions.MEMBERS_VIEW,
        permission,
      ]);

      await controller.pipeline('ch-1', 'user-1');

      expect(rbacService.getEffectivePermissions.mock.calls).toEqual([
        ['ch-1', 'user-1'],
      ]);
      const [chapterId, viewer] = pipelineService.getPipeline.mock.calls[0];
      expect(chapterId).toBe('ch-1');
      expect(viewer.id).toBe('user-1');
      await expect(viewer.rights).resolves.toEqual({
        seesProspects,
        seesRatings,
        runsVotes,
      });
    },
  );

  it('pipeline leaves no unhandled rejection when the permission read fails', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const pipelineService = {
        getPipeline: jest.fn().mockRejectedValue(new Error('read failed')),
      };
      const controller = new RushPipelineController(
        pipelineService as unknown as RushPipelineService,
        {} as RushSettingsService,
        {
          getEffectivePermissions: jest
            .fn()
            .mockRejectedValue(new Error('roles read failed')),
        } as unknown as RbacService,
      );
      await expect(controller.pipeline('ch-1', 'user-1')).rejects.toThrow(
        'read failed',
      );
      await new Promise((resolve) => setImmediate(resolve));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it.each([true, false])(
    'deleteNote passes canManage=%s from rush:manage',
    async (held) => {
      const { controller, pipelineService, rbacService } = build(held);

      await controller.deleteNote('ch-1', 'user-1', 'cand-1', 'note-1');

      expect(rbacService.memberHasAnyPermission).toHaveBeenCalledWith(
        'ch-1',
        'user-1',
        [SystemPermissions.RUSH_MANAGE],
      );
      expect(pipelineService.deleteNote).toHaveBeenCalledWith(
        'note-1',
        'cand-1',
        'ch-1',
        'user-1',
        held,
      );
    },
  );
});
