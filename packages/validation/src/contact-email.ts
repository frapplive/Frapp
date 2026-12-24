import { emailReach } from "./email-reach";
import { isPlainSchoolEmail, SCHOOL_CODE_LENGTH } from "./school-verification";

/**
 * The emails a person shares with their chapters (#8944): the one they sign in
 * with and any they added, one of them preferred. Which is preferred, the
 * refusal codes, and the words both apps and the API show. An added one is
 * proved by a six-digit code, under the school email's limits
 * (`school-verification.ts`), and never used to sign in.
 */

/** Emails a person can add beside the one they sign in with. */
export const CONTACT_EMAILS_MAX = 5;

/** What `users` holds of a person's emails. */
export interface EmailsOfUser {
  /** The one they sign in with. */
  email: string;
  /** The one of `contact_emails` they prefer; null for the sign-in email. */
  contact_email?: string | null;
  contact_emails?: readonly string[] | null;
}

/**
 * The preferred contact address: the one they picked, else the one they sign
 * in with. Where that one can't be written to (`emailReach`), the first they
 * added.
 */
export function preferredEmail(user: EmailsOfUser): string {
  if (user.contact_email) return user.contact_email;
  if (emailReach(user.email) === "ok") return user.email;
  return user.contact_emails?.[0] ?? user.email;
}

/** The others a person shares that can be written to, sign-in email first. */
export function otherEmails(user: EmailsOfUser): string[] {
  const preferred = preferredEmail(user).toLowerCase();
  const seen = new Set([preferred]);
  return [user.email, ...(user.contact_emails ?? [])].filter((address) => {
    const key = address.toLowerCase();
    if (seen.has(key) || emailReach(address) !== "ok") return false;
    seen.add(key);
    return true;
  });
}

/** Digits in the code. */
export const CONTACT_EMAIL_CODE_LENGTH = SCHOOL_CODE_LENGTH;

/**
 * Whether a code can go to `email`: a plain address that isn't Apple's relay,
 * which refuses our mail and is no address to write to later.
 */
export function isContactEmailAddress(email: string): boolean {
  return isPlainSchoolEmail(email) && emailReach(email) === "ok";
}

/** The refusal codes the routes answer with. */
export const CONTACT_EMAIL_REFUSAL = {
  invalid: "contact_email.invalid",
  alreadyAdded: "contact_email.already_added",
  limit: "contact_email.limit",
  notAdded: "contact_email.not_added",
  cooldown: "contact_email.code.cooldown",
  rateLimited: "contact_email.code.rate_limited",
  sendFailed: "contact_email.code.send_failed",
  noCode: "contact_email.code.missing",
  expired: "contact_email.code.expired",
  wrongCode: "contact_email.code.wrong",
  tooManyAttempts: "contact_email.code.too_many_attempts",
} as const;

/** The fixed refusal sentences; the API sends them as each refusal's message. */
export const CONTACT_EMAIL_REFUSAL_COPY = {
  invalid: "Enter an email address you can open.",
  alreadyAdded: "That email is already here.",
  limit: "Remove an email to add another.",
  notAdded: "That email isn't on your account.",
  sendFailed: "Couldn't send the code right now.",
  noCode: "Send a code first.",
  expired: "That code has expired. Send a new one.",
  wrongCode: "That code isn't right. Check the email and try again.",
  tooManyAttempts: "Too many wrong tries. Send a new code.",
} as const;
