import { GoneException } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import {
  ChapterGroupController,
  GROUPS_GONE,
} from './chapter-group.controller';
import { ChapterGroupService } from '../../application/services/chapter-group.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';

describe('ChapterGroupController (#4076, #6293, #6317)', () => {
  let controller: ChapterGroupController;
  let service: jest.Mocked<Pick<ChapterGroupService, 'list' | 'update'>>;

  beforeEach(async () => {
    service = {
      list: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({ id: 'g-1' }),
    };
    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [ChapterGroupController],
      providers: [{ provide: ChapterGroupService, useValue: service }],
    }).compile();
    controller = module.get(ChapterGroupController);
  });

  it('reads on the class-level members:view alone', async () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, ChapterGroupController),
    ).toEqual([SystemPermissions.MEMBERS_VIEW]);
    await controller.list('ch-1');
    expect(service.list).toHaveBeenCalledWith('ch-1');
  });

  // #6317: a pledge class's, class year's or major's ping switch has a home
  // again, gated as every pledge class write is.
  it('passes a ping switch to the service, on roles:manage', async () => {
    expect(
      Reflect.getMetadata(
        PERMISSIONS_KEY,
        ChapterGroupController.prototype.update,
      ),
    ).toEqual([SystemPermissions.ROLES_MANAGE]);
    await controller.update('ch-1', 'u-1', 'g-1', { mentionable: false });
    expect(service.update).toHaveBeenCalledWith('g-1', 'ch-1', 'u-1', {
      mentionable: false,
    });
  });

  // Manual groups are gone (#6290). Phone builds already in stores still
  // call these, so they stay in the contract and say what to do instead.
  it('answers every other write 410 Gone, naming roles as the way now', () => {
    const calls = [
      () => controller.create({ name: 'Live-ins' }),
      () => controller.setMembers('g-1', { member_ids: ['u-2'] }),
      () => controller.addMember('g-1', 'u-3'),
      () => controller.removeMember('g-1', 'u-4'),
      () => controller.remove('g-1'),
    ];
    for (const call of calls) {
      expect(call).toThrow(GoneException);
      expect(call).toThrow(GROUPS_GONE);
    }
    expect(GROUPS_GONE).toMatch(/role with no permissions/);
  });
});
