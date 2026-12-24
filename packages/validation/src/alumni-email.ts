import { emailReach } from "./email-reach";
import { isPlainSchoolEmail, SCHOOL_CODE_LENGTH } from "./school-verification";

/**
 * The email a person gives for after graduation (#8922): its refusal codes
 * and the words both apps and the API show. Proved by a six-digit code, under
 * the school email's limits (`school-verification.ts`), and never used to
 * sign in.
 */

/** Digits in the code. */
export const ALUMNI_EMAIL_CODE_LENGTH = SCHOOL_CODE_LENGTH;

/**
 * Whether a code can go to `email`: a plain address that isn't Apple's relay,
 * which refuses our mail and is no address to write to later.
 */
export function isAlumniEmailAddress(email: string): boolean {
  return isPlainSchoolEmail(email) && emailReach(email) === "ok";
}

/** The refusal codes the routes answer with. */
export const ALUMNI_EMAIL_REFUSAL = {
  invalid: "alumni_email.invalid",
  sameAsSignIn: "alumni_email.same_as_sign_in",
  cooldown: "alumni_email.code.cooldown",
  rateLimited: "alumni_email.code.rate_limited",
  sendFailed: "alumni_email.code.send_failed",
  noCode: "alumni_email.code.missing",
  expired: "alumni_email.code.expired",
  wrongCode: "alumni_email.code.wrong",
  tooManyAttempts: "alumni_email.code.too_many_attempts",
} as const;

/** The fixed refusal sentences; the API sends them as each refusal's message. */
export const ALUMNI_EMAIL_REFUSAL_COPY = {
  invalid: "Enter an email address you can open.",
  sameAsSignIn: "That's the email you sign in with.",
  sendFailed: "Couldn't send the code right now.",
  noCode: "Send a code first.",
  expired: "That code has expired. Send a new one.",
  wrongCode: "That code isn't right. Check the email and try again.",
  tooManyAttempts: "Too many wrong tries. Send a new code.",
} as const;
