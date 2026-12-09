/**
 * The marketing site's chapter waitlist (#7520): the limits the site's form
 * and the API's `POST /v1/waitlist` and `/v1/waitlist/details` share, so the
 * page never lets through what the API would refuse. `waitlist_signups`
 * holds the same numbers as database checks.
 */

/** The longest address the list takes (RFC 5321's practical ceiling). */
export const WAITLIST_EMAIL_MAX_LENGTH = 254;

/** School, as the visitor types it ("Rensselaer", "University of Iowa"). */
export const WAITLIST_SCHOOL_MAX_LENGTH = 120;

/** "Chapter or organization", as the visitor types it. */
export const WAITLIST_ORGANIZATION_MAX_LENGTH = 120;

/** The site version stamp a sign-up and a page view carry ("2026-12-a"). */
export const WAITLIST_SITE_VERSION_MAX_LENGTH = 40;

/** What a site version stamp may contain: letters, digits, dot, dash, underscore. */
export const WAITLIST_SITE_VERSION_PATTERN = /^[A-Za-z0-9._-]+$/;

/** How many chapters on the list are founding chapters. */
export const FOUNDING_CHAPTER_COUNT = 25;

/**
 * `POST /v1/waitlist/details` with a token no sign-up holds (joining again
 * with the same address replaces the token). The page asks the visitor to
 * join again.
 */
export const WAITLIST_DETAILS_INVALID_CODE = "waitlist.details.invalid";
