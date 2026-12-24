import { CONTACT_EMAIL_REFUSAL } from '@repo/validation';
import type { User } from '#domain/entities/user.entity';
import { InvalidInputError } from '#domain/errors/domain-error';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { AlumniEmailService } from './alumni-email.service';
import type { ContactEmailService } from './contact-email.service';

const USER_ID = 'user-1';
const LATER = 'later@example.test';

describe('AlumniEmailService', () => {
  const contactEmails = {
    sendCode: jest.fn(),
    confirmCode: jest.fn(),
    proveCode: jest.fn(),
    prefer: jest.fn(),
    remove: jest.fn(),
  };
  const users = { findById: jest.fn(), update: jest.fn() };
  const members = { findByUser: jest.fn() };
  const roles = { findByIds: jest.fn() };
  let service: AlumniEmailService;

  beforeEach(() => {
    jest.resetAllMocks();
    members.findByUser.mockResolvedValue([{ role_ids: ['role-1'] }]);
    roles.findByIds.mockResolvedValue([{ system_key: 'MEMBER' }]);
    users.findById.mockResolvedValue({ id: USER_ID, contact_email: null });
    service = new AlumniEmailService(
      contactEmails as unknown as ContactEmailService,
      users as unknown as IUserRepository,
      members as unknown as IMemberRepository,
      roles as unknown as IRoleRepository,
    );
  });

  it("keeps an active member's address where no chapter reads it", async () => {
    contactEmails.proveCode.mockResolvedValue(LATER);
    await expect(service.confirmCode(USER_ID, '123456')).resolves.toEqual({
      alumni_email: LATER,
    });
    expect(users.update).toHaveBeenCalledWith(USER_ID, { alumni_email: LATER });
    expect(contactEmails.confirmCode).not.toHaveBeenCalled();
    expect(contactEmails.prefer).not.toHaveBeenCalled();
  });

  it("makes an alumnus's address their preferred one, in place of the last", async () => {
    roles.findByIds.mockResolvedValue([{ system_key: 'ALUMNI' }]);
    users.findById.mockResolvedValue({
      id: USER_ID,
      contact_email: 'old@example.test',
    });
    contactEmails.confirmCode.mockResolvedValue({
      contact_email: 'old@example.test',
      contact_emails: ['old@example.test', LATER],
    });
    await expect(service.confirmCode(USER_ID, '123456')).resolves.toEqual({
      alumni_email: LATER,
    });
    expect(contactEmails.prefer).toHaveBeenCalledWith(USER_ID, LATER);
    expect(contactEmails.remove).toHaveBeenCalledWith(
      USER_ID,
      'old@example.test',
    );
    expect(users.update).not.toHaveBeenCalled();
  });

  it.each([
    ['ALUMNI', 'preferred@example.test'],
    ['MEMBER', LATER],
  ])('shows and removes the right address for %s', async (key, address) => {
    roles.findByIds.mockResolvedValue([{ system_key: key }]);
    const user = {
      id: USER_ID,
      alumni_email: LATER,
      contact_email: 'preferred@example.test',
    } as User;
    users.findById.mockResolvedValue(user);
    await expect(service.shown(user)).resolves.toBe(address);

    await service.remove(USER_ID);
    expect(users.update).toHaveBeenCalledWith(USER_ID, { alumni_email: null });
    // An active member's preferred email is their chapter's, not this one.
    expect(contactEmails.remove.mock.calls).toEqual(
      key === 'ALUMNI' ? [[USER_ID, 'preferred@example.test']] : [],
    );
  });

  it('reads no roles for someone with neither address', async () => {
    await expect(service.shown({ id: USER_ID } as User)).resolves.toBeNull();
    expect(members.findByUser).not.toHaveBeenCalled();
  });

  it('refuses in the codes those apps know, and passes on anything else', async () => {
    contactEmails.proveCode.mockRejectedValueOnce(
      new InvalidInputError({
        code: CONTACT_EMAIL_REFUSAL.wrongCode,
        message: 'Wrong.',
      }),
    );
    const refusal = await service.confirmCode(USER_ID, '1').catch((e) => e);
    expect(refusal).toBeInstanceOf(InvalidInputError);
    expect(refusal.getResponse()).toMatchObject({
      code: 'alumni_email.code.wrong',
      message: 'Wrong.',
    });

    const broken = new Error('down');
    contactEmails.sendCode.mockRejectedValueOnce(broken);
    await expect(service.sendCode(USER_ID, LATER, undefined)).rejects.toBe(
      broken,
    );
  });
});
