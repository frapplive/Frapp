import { randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CONTACT_EMAIL_CODE_LENGTH,
  CONTACT_EMAIL_REFUSAL,
  CONTACT_EMAIL_REFUSAL_COPY,
  SCHOOL_CODE_RESEND_SECONDS,
  SCHOOL_CODE_TTL_SECONDS,
  SCHOOL_CODE_WINDOW_SECONDS,
  SCHOOL_CODES_PER_ACCOUNT,
  SCHOOL_CODES_PER_ADDRESS,
  SCHOOL_CODES_PER_IP,
  isContactEmailAddress,
  schoolRateLimitedLine,
} from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import type { ContactEmailCode } from '#domain/entities/user.entity';
import {
  CONTACT_EMAIL_REPOSITORY,
  type ConfirmContactEmailCodeResult,
  type IContactEmailRepository,
} from '#domain/repositories/contact-email.repository.interface';
import {
  InvalidInputError,
  RateLimitedError,
  UnavailableError,
  type DomainError,
} from '#domain/errors/domain-error';
import {
  hashCodeIp,
  hashSchoolCode,
  type SentSchoolCode,
} from './affiliation/school.service';

/** A 400 in the shared words for an address or a code. */
export function emailCodeRefusal(
  reason: keyof typeof CONTACT_EMAIL_REFUSAL_COPY,
): InvalidInputError {
  return new InvalidInputError({
    code: CONTACT_EMAIL_REFUSAL[reason],
    message: CONTACT_EMAIL_REFUSAL_COPY[reason],
  });
}

/**
 * The six-digit code that proves an address, under the school email's limits:
 * for an email a person adds to their account (#8944), or the one a role keeps
 * (`roleId`, #6598). Whoever asked is the only one who can use it, and only for
 * what it was sent for.
 */
@Injectable()
export class EmailCodeService {
  private readonly logger = new Logger(EmailCodeService.name);

  constructor(
    @Inject(CONTACT_EMAIL_REPOSITORY)
    private readonly codes: IContactEmailRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
  ) {}

  /** The address as it is stored and sent to. */
  address(typed: string): string {
    const email = typed.trim().toLowerCase();
    if (!isContactEmailAddress(email)) throw emailCodeRefusal('invalid');
    return email;
  }

  /** Sends a code to the address. Nothing else changes yet. */
  async send(
    userId: string,
    email: string,
    ip: string | undefined,
    roleId: string | null = null,
  ): Promise<SentSchoolCode> {
    const code = randomInt(0, 10 ** CONTACT_EMAIL_CODE_LENGTH)
      .toString()
      .padStart(CONTACT_EMAIL_CODE_LENGTH, '0');
    const salt = randomBytes(16).toString('hex');
    const result = await this.codes.startCode({
      userId,
      roleId,
      email,
      codeSalt: salt,
      codeHash: hashSchoolCode(salt, code),
      ipHash: hashCodeIp(ip, 'contact-email-ip'),
      ttlSeconds: SCHOOL_CODE_TTL_SECONDS,
      windowSeconds: SCHOOL_CODE_WINDOW_SECONDS,
      maxPerAddress: SCHOOL_CODES_PER_ADDRESS,
      maxPerIp: SCHOOL_CODES_PER_IP,
      maxPerAccount: SCHOOL_CODES_PER_ACCOUNT,
      cooldownSeconds: SCHOOL_CODE_RESEND_SECONDS,
    });
    if (!result.ok || !result.id || !result.expires_at) {
      const cooldown = result.reason === 'cooldown';
      // One sentence for every ceiling, so it doesn't say whose is full.
      throw new RateLimitedError({
        code: cooldown
          ? CONTACT_EMAIL_REFUSAL.cooldown
          : CONTACT_EMAIL_REFUSAL.rateLimited,
        message: schoolRateLimitedLine(
          result.retry_after_seconds ??
            (cooldown
              ? SCHOOL_CODE_RESEND_SECONDS
              : SCHOOL_CODE_WINDOW_SECONDS),
        ),
      });
    }

    const sent = await this.email.sendContactEmailCode({
      to: email,
      code,
      validMinutes: Math.round(SCHOOL_CODE_TTL_SECONDS / 60),
    });
    if (!sent) {
      // Undo the row, so an outage neither spends the ceilings nor hides a
      // code already in the inbox. A failed delete only leaves it counting.
      await this.codes.discardCode(userId, result.id).catch(() => undefined);
      this.logger.warn('An email code did not go out');
      throw new UnavailableError({
        code: CONTACT_EMAIL_REFUSAL.sendFailed,
        message: CONTACT_EMAIL_REFUSAL_COPY.sendFailed,
      });
    }
    return {
      email,
      expires_at: result.expires_at,
      resend_after_seconds: SCHOOL_CODE_RESEND_SECONDS,
    };
  }

  /** The newest code they were sent for this, and what they typed, hashed. */
  async typed(
    userId: string,
    code: string,
    roleId: string | null = null,
  ): Promise<Pick<ContactEmailCode, 'id' | 'email'> & { hash: string }> {
    const latest = await this.codes.findLatestCode(userId, roleId);
    if (!latest) throw emailCodeRefusal('noCode');
    return {
      id: latest.id,
      email: latest.email,
      hash: hashSchoolCode(latest.code_salt, code.trim()),
    };
  }

  /** Why a code wasn't taken, in the shared words. */
  refusal(reason: ConfirmContactEmailCodeResult['reason']): DomainError {
    switch (reason) {
      case 'expired':
        return emailCodeRefusal('expired');
      case 'wrong_code':
        return emailCodeRefusal('wrongCode');
      case 'limit':
        return emailCodeRefusal('limit');
      case 'too_many_attempts':
        return new RateLimitedError({
          code: CONTACT_EMAIL_REFUSAL.tooManyAttempts,
          message: CONTACT_EMAIL_REFUSAL_COPY.tooManyAttempts,
        });
      default:
        return emailCodeRefusal('noCode');
    }
  }
}
