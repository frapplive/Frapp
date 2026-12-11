import { TestingModule } from '@nestjs/testing';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { HouseController } from './house.controller';
import { HouseService } from '../../application/services/house.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SUBSCRIPTION_FREE_TIER_KEY } from '../decorators/subscription.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';

describe('HouseController', () => {
  let controller: HouseController;
  let service: jest.Mocked<Pick<HouseService, 'read'>>;

  beforeEach(async () => {
    service = { read: jest.fn() };
    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [HouseController],
      providers: [{ provide: HouseService, useValue: service }],
    }).compile();
    controller = module.get(HouseController);
  });

  it('is behind sign-in, the chapter and members:view, like the Directory', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, HouseController)).toEqual([
      SupabaseAuthGuard,
      ChapterGuard,
      PermissionsGuard,
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, HouseController)).toEqual([
      SystemPermissions.MEMBERS_VIEW,
    ]);
  });

  it('is free-tier, like the Directory, so every chapter can draw its house', () => {
    expect(
      Reflect.getMetadata(SUBSCRIPTION_FREE_TIER_KEY, HouseController),
    ).toBe(true);
  });

  it('reads the guard-resolved chapter for the signed-in member', async () => {
    const house = {
      classes: [],
      members: [],
      invited_pending: 0,
      viewer_member_id: null,
    };
    service.read.mockResolvedValue(house);
    await expect(controller.read('ch-1', 'user-1')).resolves.toBe(house);
    expect(service.read).toHaveBeenCalledWith('ch-1', 'user-1');
  });
});
