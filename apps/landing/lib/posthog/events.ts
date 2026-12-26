export const LANDING_CTA_EVENT = "landing-cta-clicked";

/*
 * The site's CTA vocabulary, closed on purpose: `captureLandingCta` drops
 * anything outside these two sets, so an unlisted id is silently not measured
 * rather than quietly polluting the funnel.
 *
 * `log-in` keeps its id although the link reads "Sign in": the id is the join
 * key for every `landing-cta-clicked` row PostHog already holds, so it does not
 * follow the copy. The waitlist's ids (`join-waitlist`, `add-chapter`) went
 * with the waitlist (#8871).
 *
 * `start-chapter` from a form also says whether a name was typed (`named`),
 * never the name.
 */
export const LANDING_CTAS = [
  "go-home",
  "back-to-top",
  "log-in",
  "start-chapter",
  "start-council",
  "see-pricing",
  "see-councils",
  "see-compare",
  "open-features",
  "open-menu",
  "ask-formal",
  "ask-buses",
  "ask-bylaws",
  "mark-attendance",
  "set-people",
  "pick-shared",
  "pick-list",
  "look-in-window",
  "make-event",
  "check-draft",
  "vote-poll",
  "claim-task",
  "take-photo",
  "give-time",
  "open-drawer",
  "post-minutes",
  "open-link",
  "ask-question",
  "see-source",
  "post-answer",
  "create-event",
  "change-asker",
  "suggest",
  "upvote-suggestion",
  "send-feedback",
  "email-us",
  "share-exec-board",
  "share-treasurer",
  "share-council",
  "refer-chapter",
] as const;

/* Where on the site the control sits. `scene` is a drawn screen or card of the app. */
export const LANDING_CTA_SURFACES = [
  "header",
  "hero",
  "library",
  "front-hall",
  "scene",
  "cta-band",
  "footer",
  "page",
] as const;

/* How a press of a share button ended, so one that failed leaves a trace. */
export const LANDING_SHARE_EVENT = "landing-share-ended";
export const LANDING_SHARE_RESULTS = [
  "shared",
  "copied",
  "closed",
  "failed",
] as const;

export type LandingCta = (typeof LANDING_CTAS)[number];
export type LandingCtaSurface = (typeof LANDING_CTA_SURFACES)[number];
export type LandingShareResult = (typeof LANDING_SHARE_RESULTS)[number];

export const LANDING_CTA_SET: ReadonlySet<string> = new Set(LANDING_CTAS);
export const LANDING_CTA_SURFACE_SET: ReadonlySet<string> = new Set(
  LANDING_CTA_SURFACES,
);
