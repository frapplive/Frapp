import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { RoleEmailService } from '../../application/services/role-email.service';
import type { RequestContext } from '../types/request-context.types';
import { RoleEmailController } from './role-email.controller';

describe('RoleEmailController', () => {
  const roleEmails = {
    list: jest.fn(),
    sendCode: jest.fn(),
    confirm: jest.fn(),
    remove: jest.fn(),
  };
  let controller: RoleEmailController;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await createUnguardedTestingModule({
      controllers: [RoleEmailController],
      providers: [{ provide: RoleEmailService, useValue: roleEmails }],
    }).compile();
    controller = module.get(RoleEmailController);
  });

  it('lists the chapter’s', async () => {
    const answer = { offered: true, emails: [] };
    roleEmails.list.mockResolvedValue(answer);

    await expect(controller.list('chapter-1')).resolves.toBe(answer);
    expect(roleEmails.list).toHaveBeenCalledWith('chapter-1');
  });

  it('sends a code for the role in the address, with where it was asked from', async () => {
    const sent = {
      email: 'money@school.test',
      expires_at: '2027-01-02T12:10:00.000Z',
      resend_after_seconds: 60,
    };
    roleEmails.sendCode.mockResolvedValue(sent);

    await expect(
      controller.sendCode(
        'chapter-1',
        'user-1',
        'role-1',
        { email: 'money@school.test' },
        { ip: '203.0.113.9', headers: {} } as unknown as RequestContext,
      ),
    ).resolves.toBe(sent);

    expect(roleEmails.sendCode).toHaveBeenCalledWith(
      'chapter-1',
      'role-1',
      'user-1',
      'money@school.test',
      '203.0.113.9',
    );
  });

  it('confirms the code as the caller, for that role', async () => {
    const view = {
      role_id: 'role-1',
      email: 'money@school.test',
      google_account: true,
    };
    roleEmails.confirm.mockResolvedValue(view);

    await expect(
      controller.confirm('chapter-1', 'user-1', 'role-1', { code: '123456' }),
    ).resolves.toBe(view);
    expect(roleEmails.confirm).toHaveBeenCalledWith(
      'chapter-1',
      'role-1',
      'user-1',
      '123456',
    );
  });

  it('takes one off as the caller, and answers nothing', async () => {
    await expect(
      controller.remove('chapter-1', 'user-1', 'role-1'),
    ).resolves.toBeUndefined();
    expect(roleEmails.remove).toHaveBeenCalledWith(
      'chapter-1',
      'role-1',
      'user-1',
    );
  });
});
