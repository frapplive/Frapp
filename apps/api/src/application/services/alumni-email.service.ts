import { randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ALUMNI_EMAIL_CODE_LENGTH,
  ALUMNI_EMAIL_REFUSAL,
  ALUMNI_EMAIL_REFUSAL_COPY,
  SCHOOL_CODE_MAX_ATTEMPTS,
  SCHOOL_CODE_RESEND_SECONDS,
  SCHOOL_CODE_TTL_SECONDS,
  SCHOOL_CODE_WINDOW_SECONDS,
  SCHOOL_CODES_PER_ACCOUNT,
  SCHOOL_CODES_PER_ADDRESS,
  SCHOOL_CODES_PER_IP,
  emailReach,
  isPlainSchoolEmail,
  schoolRateLimitedLine,
} from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import {
  ALUMNI_EMAIL_REPOSITORY,
  type IAlumniEmailRepository,
} from '#domain/repositories/alumni-email.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import {
  InvalidInputError,
  RateLimitedError,
  UnavailableError,
} from '#domain/errors/domain-error';
import {
  hashCodeIp,
  hashSchoolCode,
  type SentSchoolCode,
} from './school.service';

function invalid(
  reason: 'invalid' | 'sameAsSignIn' | 'noCode' | 'expired' | 'wrongCode',
): InvalidInputError {
  return new InvalidInputError({
    code: ALUMNI_EMAIL_REFUSAL[reason],
    message: ALUMNI_EMAIL_REFUSAL_COPY[reason],
  });
}

/**
 * The email a person gives for after graduation (#8922, members.md §
 * Directory). Proved by a six-digit code under the school email's limits
 * before anything is stored, shown to their chapters once they are an
 * alumnus, and never used to sign in.
 */
@Injectable()
export class AlumniEmailService {
  private readonly logger = new Logger(AlumniEmailService.name);

  constructor(
    @Inject(ALUMNI_EMAIL_REPOSITORY)
    private readonly codes: IAlumniEmailRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
  ) {}

  /** Sends a code to the address. Nothing on the account changes yet. */
  async sendCode(
    userId: string,
    rawEmail: string,
    ip: string | undefined,
  ): Promise<SentSchoolCode> {
    const email = rawEmail.trim().toLowerCase();
    // Apple's relay refuses our mail, and it is no address to write to later.
    if (!isPlainSchoolEmail(email) || emailReach(email) !== 'ok') {
      throw invalid('invalid');
    }
    const user = await this.users.findById(userId);
    if (user?.email.trim().toLowerCase() === email) {
      throw invalid('sameAsSignIn');
    }

    const code = randomInt(0, 10 ** ALUMNI_EMAIL_CODE_LENGTH)
      .toString()
      .padStart(ALUMNI_EMAIL_CODE_LENGTH, '0');
    const salt = randomBytes(16).toString('hex');
    const result = await this.codes.startCode({
      userId,
      email,
      codeSalt: salt,
      codeHash: hashSchoolCode(salt, code),
      ipHash: hashCodeIp(ip, 'alumni-email-ip'),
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
          ? ALUMNI_EMAIL_REFUSAL.cooldown
          : ALUMNI_EMAIL_REFUSAL.rateLimited,
        message: schoolRateLimitedLine(
          result.retry_after_seconds ??
            (cooldown
              ? SCHOOL_CODE_RESEND_SECONDS
              : SCHOOL_CODE_WINDOW_SECONDS),
        ),
      });
    }

    const sent = await this.email.sendAlumniEmailCode({
      to: email,
      code,
      validMinutes: Math.round(SCHOOL_CODE_TTL_SECONDS / 60),
    });
    if (!sent) {
      // Undo the row, so an outage neither spends the ceilings nor hides a
      // code already in the inbox. A failed delete only leaves it counting.
      await this.codes.discardCode(userId, result.id).catch(() => undefined);
      this.logger.warn('Alumni email code did not go out');
      throw new UnavailableError({
        code: ALUMNI_EMAIL_REFUSAL.sendFailed,
        message: ALUMNI_EMAIL_REFUSAL_COPY.sendFailed,
      });
    }
    return {
      email,
      expires_at: result.expires_at,
      resend_after_seconds: SCHOOL_CODE_RESEND_SECONDS,
    };
  }

  /** Checks the typed code and, on a match, stores its address. */
  async confirmCode(
    userId: string,
    code: string,
  ): Promise<{ alumni_email: string }> {
    const latest = await this.codes.findLatestCode(userId);
    if (!latest) throw invalid('noCode');
    const result = await this.codes.confirmCode({
      userId,
      codeId: latest.id,
      codeHash: hashSchoolCode(latest.code_salt, code.trim()),
      maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
    });
    if (result.ok && result.email) return { alumni_email: result.email };
    switch (result.reason) {
      case 'expired':
        throw invalid('expired');
      case 'wrong_code':
        throw invalid('wrongCode');
      case 'too_many_attempts':
        throw new RateLimitedError({
          code: ALUMNI_EMAIL_REFUSAL.tooManyAttempts,
          message: ALUMNI_EMAIL_REFUSAL_COPY.tooManyAttempts,
        });
      default:
        throw invalid('noCode');
    }
  }

  /** Takes the address off the account. Repeating it changes nothing. */
  async remove(userId: string): Promise<void> {
    await this.users.update(userId, { alumni_email: null });
  }
}
