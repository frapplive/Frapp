export const LANDING_CTA_EVENT = "landing-cta-clicked";

/*
 * The site's CTA vocabulary, closed on purpose: `captureLandingCta` drops
 * anything outside these two sets, so an unlisted id is silently not measured
 * rather than quietly polluting the funnel.
 *
 * `log-in` keeps its id although the link reads "Sign in": the id is the join
 * key for every `landing-cta-clicked` row PostHog already holds, so it does not
 * follow the copy. The waitlist site (#6138) dropped `get-started`,
 * `join-chapter` and `start-free-trial` with the sign-up and pricing buttons
 * that fired them; prod has no app to sign up to yet.
 *
 * A sign-up itself is not a click: it is `LANDING_WAITLIST_EVENT`, sent once
 * the API has taken the email, and it never carries the email.
 */
export const LANDING_CTAS = [
  "log-in",
  "join-waitlist",
  "add-chapter",
  "share-exec-board",
  "refer-chapter",
] as const;

/* Where on the site the control sits. */
export const LANDING_CTA_SURFACES = [
  "header",
  "hero",
  "cta-band",
  "footer",
  "page",
  "joined",
] as const;

export const LANDING_WAITLIST_EVENT = "landing-waitlist-joined";

export type LandingCta = (typeof LANDING_CTAS)[number];
export type LandingCtaSurface = (typeof LANDING_CTA_SURFACES)[number];

export const LANDING_CTA_SET: ReadonlySet<string> = new Set(LANDING_CTAS);
export const LANDING_CTA_SURFACE_SET: ReadonlySet<string> = new Set(
  LANDING_CTA_SURFACES,
);
