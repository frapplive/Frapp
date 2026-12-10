import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { PledgeClassController } from './pledge-class.controller';
import { PledgeClassService } from '../../application/services/pledge-class.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';

describe('PledgeClassController', () => {
  let controller: PledgeClassController;
  let service: jest.Mocked<
    Pick<
      PledgeClassService,
      | 'list'
      | 'create'
      | 'rename'
      | 'reorder'
      | 'remove'
      | 'assign'
      | 'setOrder'
    >
  >;

  beforeEach(async () => {
    service = {
      list: jest.fn(),
      create: jest.fn(),
      rename: jest.fn(),
      reorder: jest.fn(),
      remove: jest.fn(),
      assign: jest.fn(),
      setOrder: jest.fn(),
    };
    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [PledgeClassController],
      providers: [{ provide: PledgeClassService, useValue: service }],
    }).compile();
    controller = module.get(PledgeClassController);
  });

  it('reads on the class-level members:view alone', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, PledgeClassController)).toEqual(
      [SystemPermissions.MEMBERS_VIEW],
    );
    expect(
      Reflect.getMetadata(
        PERMISSIONS_KEY,
        PledgeClassController.prototype.list,
      ),
    ).toBeUndefined();
  });

  // #6529: Manage fraternal order, no longer roles:manage.
  it.each([
    'create',
    'rename',
    'reorder',
    'remove',
    'assign',
    'setMembersOrder',
  ] as const)(
    '%s also needs members:order',
    (handler) => {
      expect(
        Reflect.getMetadata(
          PERMISSIONS_KEY,
          PledgeClassController.prototype[handler],
        ),
      ).toEqual([SystemPermissions.MEMBERS_ORDER]);
    },
  );

  it('scopes every call to the guard-resolved chapter', async () => {
    await controller.list('ch-1');
    await controller.create('ch-1', { name: 'Alpha' });
    await controller.rename('ch-1', 'class-1', { name: 'Beta' });
    await controller.reorder('ch-1', { ids: ['class-1'] });
    const assignments = [
      { member_id: 'm1', pledge_class_id: 'class-1', order_number: 1 },
    ];
    await controller.assign('ch-1', 'user-1', { assignments });
    await controller.setMembersOrder('ch-1', 'user-1', {
      classes: [{ id: 'class-1', member_ids: ['m2', 'm1'] }],
    });

    expect(service.list).toHaveBeenCalledWith('ch-1');
    expect(service.create).toHaveBeenCalledWith('ch-1', 'Alpha');
    expect(service.rename).toHaveBeenCalledWith('class-1', 'ch-1', 'Beta');
    expect(service.reorder).toHaveBeenCalledWith('ch-1', ['class-1']);
    expect(service.assign).toHaveBeenCalledWith('ch-1', 'user-1', assignments);
    expect(service.setOrder).toHaveBeenCalledWith('ch-1', 'user-1', [
      { class_id: 'class-1', member_ids: ['m2', 'm1'] },
    ]);
  });

  it('remove answers success', async () => {
    await expect(
      controller.remove('ch-1', 'user-1', 'class-1'),
    ).resolves.toEqual({
      success: true,
    });
    expect(service.remove).toHaveBeenCalledWith('class-1', 'ch-1', 'user-1');
  });
});
