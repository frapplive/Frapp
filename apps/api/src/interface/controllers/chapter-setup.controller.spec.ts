import { TestingModule } from '@nestjs/testing';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { ChapterSetupController } from './chapter-setup.controller';
import { ChapterSetupService } from '../../application/services/chapter-setup.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SUBSCRIPTION_FREE_TIER_KEY } from '../decorators/subscription.decorator';
import { SystemPermissions } from '#domain/constants/permissions';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';

describe('ChapterSetupController', () => {
  let controller: ChapterSetupController;
  let service: jest.Mocked<Pick<ChapterSetupService, 'read'>>;

  beforeEach(async () => {
    service = { read: jest.fn() };
    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [ChapterSetupController],
      providers: [{ provide: ChapterSetupService, useValue: service }],
    }).compile();
    controller = module.get(ChapterSetupController);
  });

  it('is behind sign-in, the chapter and members:view, on the free tier', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, ChapterSetupController),
    ).toEqual([SupabaseAuthGuard, ChapterGuard, PermissionsGuard]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, ChapterSetupController),
    ).toEqual([SystemPermissions.MEMBERS_VIEW]);
    expect(
      Reflect.getMetadata(SUBSCRIPTION_FREE_TIER_KEY, ChapterSetupController),
    ).toBe(true);
  });

  it("reads the guard-resolved chapter for the signed-in member, with the chapter's modules and kind", async () => {
    const setup = { lines: [] };
    service.read.mockResolvedValue(setup);
    await expect(
      controller.read('ch-1', 'user-1', { events: false }, 'council'),
    ).resolves.toBe(setup);
    expect(service.read).toHaveBeenCalledWith(
      'ch-1',
      'user-1',
      { events: false },
      'council',
      expect.any(Date),
    );
  });
});
