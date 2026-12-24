import { UnavailableError } from '#domain/errors/domain-error';

/**
 * Optional, like `ANALYTICS_HMAC_SALT`: absent, the rotating-token feature is
 * simply unavailable (mint returns 503, a supplied token is rejected) and plain
 * self check-in is unaffected — so local dev, tests and CI boot without it.
 * Provisioned per environment in Infisical; see `ENV_REFERENCE.md`.
 */
const CHECK_IN_TOKEN_SECRET_VAR = 'EVENT_CHECK_IN_TOKEN_SECRET';

/** The secret every check-in code is signed with: chapter and council events. */
export function checkInTokenSecret(): string {
  const secret = process.env[CHECK_IN_TOKEN_SECRET_VAR];
  if (!secret) {
    throw new UnavailableError(
      'Rotating check-in codes are not configured for this environment',
    );
  }
  return secret;
}
