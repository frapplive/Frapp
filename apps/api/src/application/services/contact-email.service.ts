import { Inject, Injectable } from '@nestjs/common';
import { CONTACT_EMAILS_MAX, SCHOOL_CODE_MAX_ATTEMPTS } from '@repo/validation';
import type { ContactEmails } from '#domain/entities/user.entity';
import {
  CONTACT_EMAIL_REPOSITORY,
  type IContactEmailRepository,
} from '#domain/repositories/contact-email.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import type { SentSchoolCode } from './affiliation/school.service';
import { EmailCodeService, emailCodeRefusal } from './email-code.service';

/**
 * The emails a person shares beside the one they sign in with (#8944,
 * members.md § Directory). Each is proved by a six-digit code under the school
 * email's limits before it is stored, and never used to sign in.
 */
@Injectable()
export class ContactEmailService {
  constructor(
    @Inject(CONTACT_EMAIL_REPOSITORY)
    private readonly emails: IContactEmailRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    private readonly codes: EmailCodeService,
  ) {}

  /** Sends a code to the address. Nothing on the account changes yet. */
  async sendCode(
    userId: string,
    rawEmail: string,
    ip: string | undefined,
  ): Promise<SentSchoolCode> {
    const email = this.codes.address(rawEmail);
    const user = await this.users.findById(userId);
    const added = user?.contact_emails ?? [];
    if (user?.email.trim().toLowerCase() === email || added.includes(email)) {
      throw emailCodeRefusal('alreadyAdded');
    }
    if (added.length >= CONTACT_EMAILS_MAX) throw emailCodeRefusal('limit');
    return this.codes.send(userId, email, ip);
  }

  /** Checks the typed code and, on a match, adds its address. */
  async confirmCode(userId: string, code: string): Promise<ContactEmails> {
    const typed = await this.codes.typed(userId, code);
    const result = await this.emails.confirmCode({
      userId,
      codeId: typed.id,
      codeHash: typed.hash,
      maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
      maxEmails: CONTACT_EMAILS_MAX,
    });
    if (!result.ok) throw this.codes.refusal(result.reason);
    return {
      contact_email: result.contact_email ?? null,
      contact_emails: result.contact_emails ?? [],
    };
  }

  /** Takes an address off the account. Repeating it changes nothing. */
  async remove(userId: string, email: string): Promise<ContactEmails> {
    return this.found(
      await this.emails.remove(userId, email.trim().toLowerCase()),
    );
  }

  /** Sets the preferred address: one they added, or their sign-in email. */
  async prefer(userId: string, rawEmail: string): Promise<ContactEmails> {
    const email = rawEmail.trim().toLowerCase();
    const user = await this.users.findById(userId);
    const signIn = user?.email.trim().toLowerCase() === email;
    return this.found(await this.emails.prefer(userId, signIn ? null : email));
  }

  private found(emails: ContactEmails | null): ContactEmails {
    if (!emails) throw emailCodeRefusal('notAdded');
    return emails;
  }
}
