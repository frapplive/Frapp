import type { RoleEmail } from '../entities/role-email.entity';

export const ROLE_EMAIL_REPOSITORY = 'ROLE_EMAIL_REPOSITORY';

/** What `confirm_role_email_code` answers. */
export interface ConfirmRoleEmailCodeResult {
  ok: boolean;
  reason?: 'no_code' | 'expired' | 'too_many_attempts' | 'wrong_code';
  email?: string;
}

/** The Google account a role keeps (`role_emails`, #6598). */
export interface IRoleEmailRepository {
  findByChapter(chapterId: string): Promise<RoleEmail[]>;
  find(chapterId: string, roleId: string): Promise<RoleEmail | null>;
  /**
   * Spends a code the person was sent for the role, and keeps its address.
   * `mailbox` is that address's (`mailboxOf`), which Google is asked about again.
   */
  confirmCode(input: {
    userId: string;
    roleId: string;
    codeId: string;
    codeHash: string;
    maxAttempts: number;
    mailbox: string;
  }): Promise<ConfirmRoleEmailCodeResult>;
  /** Takes the address off the role, answering the one it was. */
  remove(chapterId: string, roleId: string): Promise<RoleEmail | null>;
}
