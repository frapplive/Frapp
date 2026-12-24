import { statusOf } from "@repo/api-sdk";
import { OFFLINE_COPY, STATUS_ERROR_COPY } from "@repo/validation";
import { errorCopy, MemberFacingError } from "./error-copy";

/**
 * What a member reads when Supabase Auth (GoTrue) refuses a sign-in, a
 * sign-up, an email send, or a Google or Apple return, on web and mobile
 * alike.
 *
 * `errorCopy` maps the API's refusals. GoTrue's aren't the API's: it answers
 * with its own `error_code`, which that map has never heard of, and its
 * sentences are written for developers ("Email not confirmed", "For security
 * purposes, you can only request this after 44 seconds."). So every GoTrue
 * refusal is matched here by its code, and by its sentence only where the code
 * alone can't tell (the email minute names its seconds, the hourly cap
 * doesn't) or GoTrue sends no code. GoTrue's sentence is never shown.
 *
 * Web read these as "Something went wrong" until #3831 (2026-11-09), and
 * mobile read GoTrue's raw sentences until #3833: the first screen a new
 * tester sees.
 */

/** The fallback when nothing more specific is known. */
export const AUTH_FALLBACK_COPY = "Something went wrong.";

/** GoTrue's `error_code` on an `AuthApiError`, or undefined. */
function authCodeOf(error: unknown): string | undefined {
  if (!error || typeof error !== "object" || !("code" in error))
    return undefined;
  return typeof error.code === "string" && error.code.length > 0
    ? error.code
    : undefined;
}

function authMessageOf(error: unknown): string {
  if (!error || typeof error !== "object" || !("message" in error)) return "";
  return typeof error.message === "string" ? error.message : "";
}

/**
 * The account exists and its password matched, but its address was never
 * confirmed. Hosted projects require confirmation (#3776), so this is what
 * every new password account meets until the member opens the confirmation
 * email.
 */
export function isEmailNotConfirmed(error: unknown): boolean {
  if (authCodeOf(error) === "email_not_confirmed") return true;
  return /email not confirmed/i.test(authMessageOf(error));
}

/**
 * GoTrue lets one address be sent one auth email a minute. A second send
 * inside that minute (a sign-in code right after the confirmation email, a
 * double-tapped Resend) is refused with `429 over_email_send_rate_limit` and a
 * sentence naming the seconds left ("…only request this after 44 seconds").
 * Returns those seconds, or undefined for anything else.
 *
 * Only the sentence tells this apart from the project's hourly send cap, which
 * GoTrue refuses with the same code and no seconds ("Email rate limit
 * exceeded"). That one means no email went out, so it must never read as
 * "we just sent you an email" ({@link isEmailSendCapped}).
 */
export function emailCooldownSeconds(error: unknown): number | undefined {
  if (authCodeOf(error) !== "over_email_send_rate_limit") return undefined;
  const match = /after (\d+) seconds?/i.exec(authMessageOf(error));
  return match ? Number(match[1]) : undefined;
}

/** The project's hourly auth-email cap: nothing was sent, to anyone. */
export function isEmailSendCapped(error: unknown): boolean {
  return (
    authCodeOf(error) === "over_email_send_rate_limit" &&
    emailCooldownSeconds(error) === undefined
  );
}

/**
 * GoTrue's one-email-a-minute window. A Resend waits it out after a send, so
 * the member never meets the refusal by tapping again right away.
 */
export const EMAIL_RESEND_COOLDOWN_SECONDS = 60;

/** GoTrue's email code is six digits unless a project changed it. */
export const EMAIL_CODE_LENGTH = 6;

/** What the email and code steps say when something is refused. */
export const EMAIL_CODE_COPY = {
  wrongCode: "Wrong or expired code.",
  invalidEmail: "Enter a valid email address.",
  sendFailed: "Couldn't send the code.",
  checkFailed: "Couldn't check the code.",
} as const;

/**
 * What a failed code check says (#5625), and whether the code itself was the
 * problem. GoTrue answers a wrong or expired code with `otp_expired` (a 403)
 * or a 400; only then is the field cleared. Anything else (offline, too many
 * tries, an Auth outage) is not the member's code, so it says what happened
 * and keeps the code for another try.
 */
export function describeEmailCodeError(error: unknown): {
  message: string;
  wrongCode: boolean;
} {
  const status = statusOf(error);
  if (
    authCodeOf(error) === "otp_expired" ||
    status === 400 ||
    status === 401 ||
    status === 403
  ) {
    return { message: EMAIL_CODE_COPY.wrongCode, wrongCode: true };
  }
  return { message: authFallbackCopy(error), wrongCode: false };
}

export const EMAIL_SEND_CAPPED_COPY = "We can't send email right now.";

export const WRONG_CREDENTIALS_COPY = "That email and password don't match.";

export const SIGN_IN_FAILED = "Couldn't sign in.";

/**
 * The password form's refusal. An address that was never confirmed isn't one:
 * it goes on to its code ({@link isEmailNotConfirmed}).
 */
export function describePasswordSignInError(error: unknown): string {
  if (authCodeOf(error) === "invalid_credentials")
    return WRONG_CREDENTIALS_COPY;
  return describeEmailSendError(error);
}

/**
 * The address or the password is what was refused, so it is said beside them.
 * Any other refusal (too many tries, codes switched off) is a toast's.
 */
export function refusedWhatWasTyped(error: unknown): boolean {
  const code = authCodeOf(error);
  return code === "invalid_credentials" || code === "email_address_invalid";
}

/** Email codes are switched off for the project: retrying can't help. */
export const EMAIL_CODES_OFF_COPY = "Email codes are switched off right now.";

/**
 * A refused email send: a sign-in code, a confirmation code, or its resend. One
 * sent under a minute ago isn't one ({@link emailCooldownSeconds}): its code
 * still works, and the step it goes on to counts down to the next.
 */
export function describeEmailSendError(error: unknown): string {
  if (isEmailSendCapped(error)) return EMAIL_SEND_CAPPED_COPY;
  const code = authCodeOf(error);
  if (code === "email_address_invalid") return "Enter a valid email address.";
  if (code === "otp_disabled") return EMAIL_CODES_OFF_COPY;
  return authFallbackCopy(error);
}

const IDENTITY_COLLISION_CODES = new Set([
  "identity_already_exists",
  "user_already_exists",
  "email_exists",
]);

/** An OAuth sign-in or a sign-up for an address that already has an account. */
export function isIdentityCollisionError(error: unknown): boolean {
  const code = authCodeOf(error);
  if (code && IDENTITY_COLLISION_CODES.has(code)) return true;
  const lower = authMessageOf(error).toLowerCase();
  return (
    lower.includes("already been registered") ||
    lower.includes("already registered") ||
    lower.includes("identity already exists")
  );
}

/** The provider is switched off in the project's Auth settings. */
function isProviderUnavailableError(error: unknown): boolean {
  const code = authCodeOf(error);
  if (code === "provider_disabled" || code === "oauth_provider_not_supported") {
    return true;
  }
  const lower = authMessageOf(error).toLowerCase();
  return (
    lower.includes("provider is not enabled") ||
    lower.includes("unsupported provider")
  );
}

/**
 * GoTrue's code for a Google or Apple return whose OAuth state went stale: a
 * second tab, the back button, or a sign-in left open too long
 * (FRAPP-WEB-K, #5939).
 */
export const STALE_OAUTH_RETURN_CODE = "bad_oauth_state";

/** What web and the phone say for {@link STALE_OAUTH_RETURN_CODE}. */
export const STALE_OAUTH_RETURN_COPY = "Your Google or Apple sign-in expired.";

/**
 * The email already has an account with another way in. Whether GoTrue joins
 * the two by itself is a hosted Auth setting; where it doesn't, guessing a
 * merge would put two sign-ins on one member.
 */
export const IDENTITY_COLLISION_COPY =
  "An account with this email already exists.";

export const OAUTH_UNAVAILABLE_COPY =
  "This sign-in method isn't available yet.";

export const OAUTH_START_FAILED_COPY = "Couldn't start sign-in.";
export const OAUTH_RETURN_FAILED_COPY = "Sign-in didn't finish.";

/**
 * A refused Google or Apple start. The provider's, the OS's and GoTrue's own
 * text is never shown (#3833): only a {@link MemberFacingError}'s, which the
 * client wrote for members.
 */
export function describeOAuthStartError(error: unknown): string {
  return describeOAuthError(error, OAUTH_START_FAILED_COPY);
}

/**
 * A Google or Apple return that didn't become a session. GoTrue puts a
 * sentence in the return; only its code is read.
 */
export function describeOAuthReturnError(error: unknown): string {
  return describeOAuthError(error, OAUTH_RETURN_FAILED_COPY);
}

function describeOAuthError(error: unknown, fallback: string): string {
  if (error instanceof MemberFacingError) return error.message;
  if (isIdentityCollisionError(error)) return IDENTITY_COLLISION_COPY;
  if (isProviderUnavailableError(error)) return OAUTH_UNAVAILABLE_COPY;
  if (authCodeOf(error) === STALE_OAUTH_RETURN_CODE) {
    return STALE_OAUTH_RETURN_COPY;
  }
  return authFallbackCopy(error, fallback);
}

/**
 * The last word on an auth failure nothing above recognised. Not `errorCopy`
 * alone: its status lines are the API's ("Your role can't do this", "You've
 * been signed out"), and a GoTrue 401 or 403 before sign-in means neither.
 *
 * - No answer from GoTrue (auth-js's `AuthRetryableFetchError` with status 0,
 *   or a `fetch` failure with no status) is a dropped connection. A gateway
 *   5xx is not.
 * - A 429 is too many tries, whichever limit it was.
 * - Anything else with no status goes through `errorCopy`, which shows a
 *   {@link MemberFacingError} and drops everything else.
 */
export function authFallbackCopy(
  error: unknown,
  fallback: string = AUTH_FALLBACK_COPY,
): string {
  const status = statusOf(error);
  // auth-js also throws `AuthRetryableFetchError` for a GoTrue 502, 503 or
  // 504 with that status: GoTrue's fault, not the member's connection.
  if (
    status === 0 ||
    (status === undefined &&
      error instanceof Error &&
      error.name === "AuthRetryableFetchError")
  ) {
    return OFFLINE_COPY;
  }
  if (status === 429) return STATUS_ERROR_COPY[429]!;
  if (status === undefined) return errorCopy(error, fallback);
  return fallback;
}

/**
 * auth-js's `isAuthApiError`, by shape: this package doesn't depend on
 * supabase-js, so it reads the same marker and name the library checks
 * (`__isAuthError` and `name === "AuthApiError"`), as the code readers above
 * read GoTrue's answers by shape.
 */
function isAuthApiErrorShape(
  error: unknown,
): error is { name: "AuthApiError"; status: unknown } {
  return (
    typeof error === "object" &&
    error !== null &&
    "__isAuthError" in error &&
    "name" in error &&
    error.name === "AuthApiError"
  );
}

/**
 * Whether Supabase Auth's answer to `getUser()` means this session is over,
 * on web (`apps/web/lib/auth/rejected-session.ts`) and mobile
 * (`apps/mobile/lib/rejected-session.ts`) alike.
 *
 * The API answers 401 when `SupabaseAuthGuard` rejects the token. With a
 * signed-in tab or device, the usual cause is an account deleted elsewhere:
 * the access token stays valid until it expires, but its user is gone, so
 * every read fails and each screen used to render its own failure for it.
 *
 * Each client asks Auth before acting on the API's word, so a stray 401 never
 * signs a member out. Auth must judge the token to count: an outage (a
 * dropped request, a 5xx, a 429, an unreadable body) is not a verdict. This
 * is stricter than the guard's `isAuthOutage`
 * (`apps/api/src/interface/guards/guard-lookup.ts`): here a wrong "over"
 * signs a member out.
 */
export function isSessionOver(result: {
  data: { user: unknown };
  error: unknown;
}): boolean {
  const { data, error } = result;
  if (!error) return !data.user;
  // Only Auth's own 4xx judges the token. Anything else (a dropped request, a
  // 5xx, a 429, an unreadable body from a proxy in front of Auth, or no local
  // session left to ask about) is not a verdict, and signing out on it would
  // sign every member out during an outage.
  return (
    isAuthApiErrorShape(error) &&
    typeof error.status === "number" &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 429
  );
}

/**
 * Why linking or unlinking Google or Apple on Settings → Account failed
 * (#2223), from GoTrue's code; never its sentence.
 *
 * - `identity_already_exists`: that Google or Apple account already signs in
 *   to another Frapp account, which GoTrue won't merge.
 * - `manual_linking_disabled`: the project's Manual linking switch is off
 *   (`frapp-internal/services/google-apple-sign-in.mdx`).
 * - `single_identity_not_deletable`: the last way in; the row never offers
 *   it, so this is a stale screen.
 * - `validation_failed` "provider is not enabled": the project has no Google
 *   or Apple provider set up (a local stack, say).
 *
 * Read off a local GoTrue on 2026-11-27: `manual_linking_disabled`,
 * `single_identity_not_deletable` and `validation_failed`. From GoTrue's
 * source, not observed (a local stack has no Google or Apple to return an
 * identity): `identity_already_exists` and `identity_not_found`.
 */
export function describeIdentityLinkError(
  error: unknown,
  label: string,
): string {
  switch (authCodeOf(error)) {
    case "identity_already_exists":
      return `That ${label} account already signs in to a different Frapp account. Sign in with it there, or use another ${label} account.`;
    case "manual_linking_disabled":
      return "Linking another sign-in method isn't turned on yet. Try again later.";
    case "single_identity_not_deletable":
      return "This is the only way you sign in, so it can't be unlinked. Link another method first.";
    case "identity_not_found":
      return `${label} is no longer on your account. Refresh to see how you sign in.`;
    case "validation_failed":
      return /provider is not enabled/i.test(authMessageOf(error))
        ? `Signing in with ${label} isn't available yet.`
        : AUTH_FALLBACK_COPY;
    default:
      return AUTH_FALLBACK_COPY;
  }
}

/**
 * The message a request carries when it is held back because the sign-in
 * refresh could not reach Auth. It is Chrome's dropped-connection message with
 * a parenthesized note, on purpose: the error copy and the retry policy read
 * a statusless failure as a dropped connection by its message
 * (`isNetworkFailure` in `@repo/hooks/error-copy`), and so does the query
 * reporter, whose match is anchored and allows one parenthesized suffix
 * (`DEAD_FETCH_MESSAGES` in `@repo/observability`'s `query-errors.ts`). So a
 * wake that fails every read in flight is one `network` warning in Sentry,
 * not one exception issue per screen read (#3746). Web's request-token reader
 * and the phone's fresh-token reader both throw it (#5360, #5935).
 */
export const SIGN_IN_REFRESH_UNREACHABLE_MESSAGE =
  "Failed to fetch (sign-in refresh did not reach Auth)";
