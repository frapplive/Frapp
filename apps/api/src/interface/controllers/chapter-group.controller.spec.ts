import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import {
  ChapterGroupController,
  GROUPS_GONE,
} from './chapter-group.controller';
import { ChapterGroupService } from '../../application/services/chapter-group.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { GoneError } from '#domain/errors/domain-error';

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

  // Manual groups are gone (#6290). A phone build already in stores still
  // calls these two, so they stay in the contract and say what to do instead.
  it('answers a membership write 410 Gone, naming roles as the way now', () => {
    const calls = [
      () => controller.addMember('g-1', 'u-3'),
      () => controller.removeMember('g-1', 'u-4'),
    ];
    for (const call of calls) {
      expect(call).toThrow(GoneError);
      expect(call).toThrow(GROUPS_GONE);
    }
    expect(GROUPS_GONE).toMatch(/role with no permissions/);
  });
});
