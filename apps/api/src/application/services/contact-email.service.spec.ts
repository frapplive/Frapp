import {
  CONTACT_EMAIL_REFUSAL,
  CONTACT_EMAILS_MAX,
  SCHOOL_CODE_MAX_ATTEMPTS,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { IContactEmailRepository } from '#domain/repositories/contact-email.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { DomainError } from '#domain/errors/domain-error';
import { ContactEmailService } from './contact-email.service';
import { hashSchoolCode } from './school.service';

const USER_ID = 'user-1';
const none = { contact_email: null, contact_emails: [] };
const both = {
  contact_email: 'later@example.test',
  contact_emails: ['old@example.test', 'later@example.test'],
};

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

describe('ContactEmailService', () => {
  let codes: jest.Mocked<IContactEmailRepository>;
  const users = { findById: jest.fn() };
  const email = { sendContactEmailCode: jest.fn() };
  let service: ContactEmailService;

  beforeEach(() => {
    jest.clearAllMocks();
    codes = {
      startCode: jest.fn().mockResolvedValue({
        ok: true,
        id: 'code-1',
        expires_at: '2026-12-23T00:10:00Z',
      }),
      findLatestCode: jest.fn().mockResolvedValue({
        id: 'code-1',
        email: 'later@example.test',
        code_salt: 'salt',
      }),
      confirmCode: jest.fn().mockResolvedValue({ ok: true, ...both }),
      discardCode: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(none),
      prefer: jest.fn().mockResolvedValue(both),
    };
    users.findById.mockResolvedValue({
      id: USER_ID,
      email: 'Jordan@school.test',
      contact_emails: ['old@example.test'],
    });
    email.sendContactEmailCode.mockResolvedValue(true);
    service = new ContactEmailService(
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
    const mail = email.sendContactEmailCode.mock.calls[0][0] as {
      to: string;
      code: string;
    };
    expect(mail.to).toBe('later@example.test');
    expect(mail.code).toMatch(/^\d{6}$/);
    expect(call.codeHash).toBe(hashSchoolCode(call.codeSalt, mail.code));
    expect(JSON.stringify(call)).not.toContain(mail.code);
    expect(call.ipHash).not.toContain('203.0.113.9');
    expect(sent.email).toBe('later@example.test');
  });

  it.each([
    ['not-an-email', CONTACT_EMAIL_REFUSAL.invalid],
    ['abc@privaterelay.appleid.com', CONTACT_EMAIL_REFUSAL.invalid],
    ['noreply+x@users.invalid', CONTACT_EMAIL_REFUSAL.invalid],
    ['jordan@SCHOOL.test', CONTACT_EMAIL_REFUSAL.alreadyAdded],
    [' Old@example.test', CONTACT_EMAIL_REFUSAL.alreadyAdded],
  ])('refuses %s before any code is made', async (address, code) => {
    await expect(
      refusalCode(service.sendCode(USER_ID, address, undefined)),
    ).resolves.toBe(code);
    expect(codes.startCode).not.toHaveBeenCalled();
    expect(email.sendContactEmailCode).not.toHaveBeenCalled();
  });

  it.each([
    ['cooldown', CONTACT_EMAIL_REFUSAL.cooldown],
    ['address_limit', CONTACT_EMAIL_REFUSAL.rateLimited],
    ['ip_limit', CONTACT_EMAIL_REFUSAL.rateLimited],
    ['account_limit', CONTACT_EMAIL_REFUSAL.rateLimited],
  ] as const)('sends nothing on %s', async (reason, code) => {
    codes.startCode.mockResolvedValue({
      ok: false,
      reason,
      retry_after_seconds: 30,
    });
    await expect(
      refusalCode(service.sendCode(USER_ID, 'later@example.test', undefined)),
    ).resolves.toBe(code);
    expect(email.sendContactEmailCode).not.toHaveBeenCalled();
  });

  it('drops the code when its email does not go out', async () => {
    email.sendContactEmailCode.mockResolvedValue(false);
    await expect(
      refusalCode(service.sendCode(USER_ID, 'later@example.test', undefined)),
    ).resolves.toBe(CONTACT_EMAIL_REFUSAL.sendFailed);
    expect(codes.discardCode).toHaveBeenCalledWith(USER_ID, 'code-1');
  });

  it("checks the typed code against the newest one's salt", async () => {
    await expect(service.confirmCode(USER_ID, ' 123456 ')).resolves.toEqual(
      both,
    );
    expect(codes.confirmCode).toHaveBeenCalledWith({
      userId: USER_ID,
      codeId: 'code-1',
      codeHash: hashSchoolCode('salt', '123456'),
      maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
      maxEmails: CONTACT_EMAILS_MAX,
    });
  });

  it.each([
    ['wrong_code', CONTACT_EMAIL_REFUSAL.wrongCode],
    ['expired', CONTACT_EMAIL_REFUSAL.expired],
    ['too_many_attempts', CONTACT_EMAIL_REFUSAL.tooManyAttempts],
    ['no_code', CONTACT_EMAIL_REFUSAL.noCode],
    ['limit', CONTACT_EMAIL_REFUSAL.limit],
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
    ).resolves.toBe(CONTACT_EMAIL_REFUSAL.noCode);
  });

  it('sends no code once there is no room for another', async () => {
    users.findById.mockResolvedValue({
      id: USER_ID,
      email: 'jordan@school.test',
      contact_emails: Array.from(
        { length: CONTACT_EMAILS_MAX },
        (_, i) => `${i}@example.test`,
      ),
    });
    await expect(
      refusalCode(service.sendCode(USER_ID, 'later@example.test', undefined)),
    ).resolves.toBe(CONTACT_EMAIL_REFUSAL.limit);
    expect(codes.startCode).not.toHaveBeenCalled();
  });

  it('takes an address off the account', async () => {
    await expect(service.remove(USER_ID, 'Old@example.test')).resolves.toEqual(
      none,
    );
    expect(codes.remove).toHaveBeenCalledWith(USER_ID, 'old@example.test');
  });

  it('prefers an added address, or the sign-in one as no choice', async () => {
    await expect(
      service.prefer(USER_ID, 'Later@example.test'),
    ).resolves.toEqual(both);
    await service.prefer(USER_ID, 'jordan@school.test');
    expect(codes.prefer.mock.calls).toEqual([
      [USER_ID, 'later@example.test'],
      [USER_ID, null],
    ]);
  });

  it("refuses to prefer an address that isn't theirs", async () => {
    codes.prefer.mockResolvedValue(null);
    await expect(
      refusalCode(service.prefer(USER_ID, 'someone@example.test')),
    ).resolves.toBe(CONTACT_EMAIL_REFUSAL.notAdded);
  });

  it('proves an address without adding it', async () => {
    codes.confirmCode.mockResolvedValue({ ok: false, reason: 'limit' });
    await expect(service.proveCode(USER_ID, '123456')).resolves.toBe(
      'later@example.test',
    );
    expect(codes.confirmCode).toHaveBeenCalledWith(
      expect.objectContaining({ maxEmails: 0 }),
    );
    // Spent: the same code proves nothing twice.
    expect(codes.discardCode).toHaveBeenCalledWith(USER_ID, 'code-1');

    codes.discardCode.mockClear();
    codes.confirmCode.mockResolvedValue({ ok: false, reason: 'wrong_code' });
    await expect(
      refusalCode(service.proveCode(USER_ID, '000000')),
    ).resolves.toBe(CONTACT_EMAIL_REFUSAL.wrongCode);
    expect(codes.discardCode).not.toHaveBeenCalled();
  });
});
