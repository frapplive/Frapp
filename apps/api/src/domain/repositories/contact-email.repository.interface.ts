import type { ContactEmailCode, ContactEmails } from '../entities/user.entity';

export const CONTACT_EMAIL_REPOSITORY = 'CONTACT_EMAIL_REPOSITORY';

export interface StartContactEmailCodeInput {
  userId: string;
  /** The role the address is for (`role_emails`); null for the person's own. */
  roleId: string | null;
  email: string;
  codeSalt: string;
  codeHash: string;
  ipHash: string | null;
  ttlSeconds: number;
  windowSeconds: number;
  maxPerAddress: number;
  maxPerIp: number;
  maxPerAccount: number;
  cooldownSeconds: number;
}

/** What `start_contact_email_code` answers. */
export interface StartContactEmailCodeResult {
  ok: boolean;
  reason?: 'cooldown' | 'address_limit' | 'ip_limit' | 'account_limit';
  id?: string;
  expires_at?: string;
  retry_after_seconds?: number;
}

/** What `confirm_contact_email_code` answers. */
export interface ConfirmContactEmailCodeResult extends Partial<ContactEmails> {
  ok: boolean;
  reason?: 'no_code' | 'expired' | 'too_many_attempts' | 'wrong_code' | 'limit';
}

/**
 * The emails a person adds (`users.contact_emails`, #8944), and the codes that
 * prove them and a role's (`role_emails`, #6598). Everything is scoped by the person's user id.
 */
export interface IContactEmailRepository {
  startCode(
    input: StartContactEmailCodeInput,
  ): Promise<StartContactEmailCodeResult>;
  /**
   * The person's newest code for a role's address, or with null for one of
   * their own, open or closed. Only the newest is ever checked, and a closed
   * one answers why it no longer works.
   */
  findLatestCode(
    userId: string,
    roleId: string | null,
  ): Promise<Pick<ContactEmailCode, 'id' | 'code_salt' | 'email'> | null>;
  confirmCode(input: {
    userId: string;
    codeId: string;
    codeHash: string;
    maxAttempts: number;
    maxEmails: number;
  }): Promise<ConfirmContactEmailCodeResult>;
  /** Deletes the person's open code whose email didn't go out. */
  discardCode(userId: string, codeId: string): Promise<void>;
  /** Takes an address off the account, or null for a deleted one. */
  remove(userId: string, email: string): Promise<ContactEmails | null>;
  /**
   * Sets the preferred address, null for the sign-in email. Answers null when
   * the address isn't one they added.
   */
  prefer(userId: string, email: string | null): Promise<ContactEmails | null>;
}
