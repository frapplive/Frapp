import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { RbacService } from '../../application/services/rbac.service';
import { RoleEmailService } from '../../application/services/role-email.service';
import { PresidencyController } from './presidency.controller';

const ME = { id: 'member-1', role_ids: [] };

describe('PresidencyController', () => {
  const rbac = {
    transferPresidency: jest.fn(),
    getPresidencyClaimStatus: jest.fn(),
    claimPresidency: jest.fn(),
  };
  const roleEmails = { tellNewHolder: jest.fn() };
  let controller: PresidencyController;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await createUnguardedTestingModule({
      controllers: [PresidencyController],
      providers: [
        { provide: RbacService, useValue: rbac },
        { provide: RoleEmailService, useValue: roleEmails },
      ],
    }).compile();
    controller = module.get(PresidencyController);
  });

  it('hands the presidency on, and tells the new President about its email', async () => {
    rbac.transferPresidency.mockResolvedValue({
      userId: 'user-2',
      roleId: 'president',
    });

    await expect(
      controller.transferPresidency('chapter-1', ME, {
        target_member_id: 'member-2',
      }),
    ).resolves.toEqual({ success: true });

    expect(rbac.transferPresidency).toHaveBeenCalledWith(
      'chapter-1',
      'member-1',
      'member-2',
    );
    expect(roleEmails.tellNewHolder).toHaveBeenCalledWith(
      'chapter-1',
      'user-2',
      [],
      ['president'],
    );
  });

  it('says whether the caller may claim a vacant presidency', async () => {
    const status = {
      needs_president: true,
      eligible: true,
      next_role_name: 'Treasurer',
    };
    rbac.getPresidencyClaimStatus.mockResolvedValue(status);

    await expect(
      controller.presidencyClaimStatus('chapter-1', ME),
    ).resolves.toEqual(status);
    expect(rbac.getPresidencyClaimStatus).toHaveBeenCalledWith(
      'chapter-1',
      'member-1',
    );
  });

  it('claims it, and tells them about its email', async () => {
    rbac.claimPresidency.mockResolvedValue({
      userId: 'user-1',
      roleId: 'president',
    });

    await expect(controller.claimPresidency('chapter-1', ME)).resolves.toEqual({
      success: true,
    });
    expect(rbac.claimPresidency).toHaveBeenCalledWith('chapter-1', 'member-1');
    expect(roleEmails.tellNewHolder).toHaveBeenCalledWith(
      'chapter-1',
      'user-1',
      [],
      ['president'],
    );
  });
});
