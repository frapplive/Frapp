import {
  ALUMNI_EMAIL_REFUSAL,
  SCHOOL_CODE_MAX_ATTEMPTS,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { IAlumniEmailRepository } from '#domain/repositories/alumni-email.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { DomainError } from '#domain/errors/domain-error';
import { AlumniEmailService } from './alumni-email.service';
import { hashSchoolCode } from './affiliation/school.service';

const USER_ID = 'user-1';

async function refusalCode(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => {
      throw new Error('expected a refusal');
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return ((error as DomainError).getResponse() as { code: string }).code;
}

describe('AlumniEmailService', () => {
  let codes: jest.Mocked<IAlumniEmailRepository>;
  const users = { findById: jest.fn(), update: jest.fn() };
  const email = { sendAlumniEmailCode: jest.fn() };
  let service: AlumniEmailService;

  beforeEach(() => {
    jest.clearAllMocks();
    codes = {
      startCode: jest.fn().mockResolvedValue({
        ok: true,
        id: 'code-1',
        expires_at: '2026-12-23T00:10:00Z',
      }),
      findLatestCode: jest
        .fn()
        .mockResolvedValue({ id: 'code-1', code_salt: 'salt' }),
      confirmCode: jest
        .fn()
        .mockResolvedValue({ ok: true, email: 'later@example.test' }),
      discardCode: jest.fn().mockResolvedValue(undefined),
    };
    users.findById.mockResolvedValue({
      id: USER_ID,
      email: 'Jordan@school.test',
    });
    email.sendAlumniEmailCode.mockResolvedValue(true);
    service = new AlumniEmailService(
      codes,
      users as unknown as IUserRepository,
      email as unknown as IEmailProvider,
    );
  });

  it('emails a six-digit code and stores only its salted hash', async () => {
    const sent = await service.sendCode(
      USER_ID,
      '  Later@Example.test ',
      '203.0.113.9',
    );

    const call = codes.startCode.mock.calls[0][0];
    const mail = email.sendAlumniEmailCode.mock.calls[0][0] as {
      to: string;
      code: string;
    };
    expect(mail.to).toBe('later@example.test');
    expect(mail.code).toMatch(/^\d{6}$/);
    expect(call.codeHash).toBe(hashSchoolCode(call.codeSalt, mail.code));
    expect(JSON.stringify(call)).not.toContain(mail.code);
    expect(call.ipHash).not.toContain('203.0.113.9');
    expect(sent.email).toBe('later@example.test');
    expect(users.update).not.toHaveBeenCalled();
  });

  it.each([
    ['not-an-email', ALUMNI_EMAIL_REFUSAL.invalid],
    ['abc@privaterelay.appleid.com', ALUMNI_EMAIL_REFUSAL.invalid],
    ['noreply+x@users.invalid', ALUMNI_EMAIL_REFUSAL.invalid],
    ['jordan@SCHOOL.test', ALUMNI_EMAIL_REFUSAL.sameAsSignIn],
  ])('refuses %s before any code is made', async (address, code) => {
    await expect(
      refusalCode(service.sendCode(USER_ID, address, undefined)),
    ).resolves.toBe(code);
    expect(codes.startCode).not.toHaveBeenCalled();
    expect(email.sendAlumniEmailCode).not.toHaveBeenCalled();
  });

  it.each([
    ['cooldown', ALUMNI_EMAIL_REFUSAL.cooldown],
    ['address_limit', ALUMNI_EMAIL_REFUSAL.rateLimited],
    ['ip_limit', ALUMNI_EMAIL_REFUSAL.rateLimited],
    ['account_limit', ALUMNI_EMAIL_REFUSAL.rateLimited],
  ] as const)('sends nothing on %s', async (reason, code) => {
    codes.startCode.mockResolvedValue({
      ok: false,
      reason,
      retry_after_seconds: 30,
    });
    await expect(
      refusalCode(service.sendCode(USER_ID, 'later@example.test', undefined)),
    ).resolves.toBe(code);
    expect(email.sendAlumniEmailCode).not.toHaveBeenCalled();
  });

  it('drops the code when its email does not go out', async () => {
    email.sendAlumniEmailCode.mockResolvedValue(false);
    await expect(
      refusalCode(service.sendCode(USER_ID, 'later@example.test', undefined)),
    ).resolves.toBe(ALUMNI_EMAIL_REFUSAL.sendFailed);
    expect(codes.discardCode).toHaveBeenCalledWith(USER_ID, 'code-1');
  });

  it("checks the typed code against the newest one's salt", async () => {
    await expect(service.confirmCode(USER_ID, ' 123456 ')).resolves.toEqual({
      alumni_email: 'later@example.test',
    });
    expect(codes.confirmCode).toHaveBeenCalledWith({
      userId: USER_ID,
      codeId: 'code-1',
      codeHash: hashSchoolCode('salt', '123456'),
      maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
    });
  });

  it.each([
    ['wrong_code', ALUMNI_EMAIL_REFUSAL.wrongCode],
    ['expired', ALUMNI_EMAIL_REFUSAL.expired],
    ['too_many_attempts', ALUMNI_EMAIL_REFUSAL.tooManyAttempts],
    ['no_code', ALUMNI_EMAIL_REFUSAL.noCode],
  ] as const)('refuses %s in its own words', async (reason, code) => {
    codes.confirmCode.mockResolvedValue({ ok: false, reason });
    await expect(
      refusalCode(service.confirmCode(USER_ID, '123456')),
    ).resolves.toBe(code);
  });

  it('refuses a code nobody was sent', async () => {
    codes.findLatestCode.mockResolvedValue(null);
    await expect(
      refusalCode(service.confirmCode(USER_ID, '123456')),
    ).resolves.toBe(ALUMNI_EMAIL_REFUSAL.noCode);
  });

  it('takes the address off the account', async () => {
    await service.remove(USER_ID);
    expect(users.update).toHaveBeenCalledWith(USER_ID, { alumni_email: null });
  });
});
