import type { AlumniEmailCode } from '../entities/user.entity';

export const ALUMNI_EMAIL_REPOSITORY = 'ALUMNI_EMAIL_REPOSITORY';

export interface StartAlumniEmailCodeInput {
  userId: string;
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

/** What `start_alumni_email_code` answers. */
export interface StartAlumniEmailCodeResult {
  ok: boolean;
  reason?: 'cooldown' | 'address_limit' | 'ip_limit' | 'account_limit';
  id?: string;
  expires_at?: string;
  retry_after_seconds?: number;
}

/** What `confirm_alumni_email_code` answers. */
export interface ConfirmAlumniEmailCodeResult {
  ok: boolean;
  reason?: 'no_code' | 'expired' | 'too_many_attempts' | 'wrong_code';
  email?: string;
}

/**
 * The codes that prove `users.alumni_email` (#8922). Everything is scoped by
 * the person's user id.
 */
export interface IAlumniEmailRepository {
  startCode(
    input: StartAlumniEmailCodeInput,
  ): Promise<StartAlumniEmailCodeResult>;
  /**
   * The person's newest code, open or closed, or null. Only the newest is
   * ever checked, and a closed one answers why it no longer works.
   */
  findLatestCode(
    userId: string,
  ): Promise<Pick<AlumniEmailCode, 'id' | 'code_salt'> | null>;
  confirmCode(input: {
    userId: string;
    codeId: string;
    codeHash: string;
    maxAttempts: number;
  }): Promise<ConfirmAlumniEmailCodeResult>;
  /** Deletes the person's open code whose email didn't go out. */
  discardCode(userId: string, codeId: string): Promise<void>;
}
