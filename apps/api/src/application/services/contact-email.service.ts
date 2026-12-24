import { randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CONTACT_EMAIL_CODE_LENGTH,
  CONTACT_EMAIL_REFUSAL,
  CONTACT_EMAIL_REFUSAL_COPY,
  CONTACT_EMAILS_MAX,
  SCHOOL_CODE_MAX_ATTEMPTS,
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
import type { ContactEmails } from '#domain/entities/user.entity';
import {
  CONTACT_EMAIL_REPOSITORY,
  type ConfirmContactEmailCodeResult,
  type IContactEmailRepository,
} from '#domain/repositories/contact-email.repository.interface';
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
  reason:
    | 'invalid'
    | 'alreadyAdded'
    | 'limit'
    | 'notAdded'
    | 'noCode'
    | 'expired'
    | 'wrongCode',
): InvalidInputError {
  return new InvalidInputError({
    code: CONTACT_EMAIL_REFUSAL[reason],
    message: CONTACT_EMAIL_REFUSAL_COPY[reason],
  });
}

/** Why a typed code didn't work. */
function refused(reason: ConfirmContactEmailCodeResult['reason']): Error {
  switch (reason) {
    case 'expired':
      return invalid('expired');
    case 'wrong_code':
      return invalid('wrongCode');
    case 'limit':
      return invalid('limit');
    case 'too_many_attempts':
      return new RateLimitedError({
        code: CONTACT_EMAIL_REFUSAL.tooManyAttempts,
        message: CONTACT_EMAIL_REFUSAL_COPY.tooManyAttempts,
      });
    default:
      return invalid('noCode');
  }
}

/**
 * The emails a person shares beside the one they sign in with (#8944,
 * members.md § Directory). Each is proved by a six-digit code under the school
 * email's limits before it is stored, and never used to sign in.
 */
@Injectable()
export class ContactEmailService {
  private readonly logger = new Logger(ContactEmailService.name);

  constructor(
    @Inject(CONTACT_EMAIL_REPOSITORY)
    private readonly codes: IContactEmailRepository,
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
    if (!isContactEmailAddress(email)) {
      throw invalid('invalid');
    }
    const user = await this.users.findById(userId);
    const added = user?.contact_emails ?? [];
    if (user?.email.trim().toLowerCase() === email || added.includes(email)) {
      throw invalid('alreadyAdded');
    }
    if (added.length >= CONTACT_EMAILS_MAX) throw invalid('limit');

    const code = randomInt(0, 10 ** CONTACT_EMAIL_CODE_LENGTH)
      .toString()
      .padStart(CONTACT_EMAIL_CODE_LENGTH, '0');
    const salt = randomBytes(16).toString('hex');
    const result = await this.codes.startCode({
      userId,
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
      this.logger.warn('Alumni email code did not go out');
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

  /** Checks the typed code and, on a match, adds its address. */
  async confirmCode(userId: string, code: string): Promise<ContactEmails> {
    const { result } = await this.check(userId, code, CONTACT_EMAILS_MAX);
    if (!result.ok) throw refused(result.reason);
    return {
      contact_email: result.contact_email ?? null,
      contact_emails: result.contact_emails ?? [],
    };
  }

  /**
   * Checks the typed code and answers its address without adding it, for
   * `alumni-email.service.ts`. With no room to add to, a right code answers
   * `limit`, and only a right one gets that far. The code stays open until it
   * expires, so it still counts toward the ceilings, and typing it again
   * after a failed save works.
   */
  async proveCode(userId: string, code: string): Promise<string> {
    const { latest, result } = await this.check(userId, code, 0);
    if (!result.ok && result.reason !== 'limit') throw refused(result.reason);
    return latest.email;
  }

  private async check(userId: string, code: string, maxEmails: number) {
    const latest = await this.codes.findLatestCode(userId);
    if (!latest) throw invalid('noCode');
    const result = await this.codes.confirmCode({
      userId,
      codeId: latest.id,
      codeHash: hashSchoolCode(latest.code_salt, code.trim()),
      maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
      maxEmails,
    });
    return { latest, result };
  }

  /** Takes an address off the account. Repeating it changes nothing. */
  async remove(userId: string, email: string): Promise<ContactEmails> {
    return this.found(
      await this.codes.remove(userId, email.trim().toLowerCase()),
    );
  }

  /** Sets the preferred address: one they added, or their sign-in email. */
  async prefer(userId: string, rawEmail: string): Promise<ContactEmails> {
    const email = rawEmail.trim().toLowerCase();
    const user = await this.users.findById(userId);
    const signIn = user?.email.trim().toLowerCase() === email;
    return this.found(await this.codes.prefer(userId, signIn ? null : email));
  }

  private found(emails: ContactEmails | null): ContactEmails {
    if (!emails) throw invalid('notAdded');
    return emails;
  }
}
