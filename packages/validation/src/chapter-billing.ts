/**
 * The terms a chapter started on (`chapters.billing_start`, #8877), written
 * once by the database when it starts (`chapters_start_billing`):
 *
 * - `founding`: one of the first {@link FOUNDING_CHAPTER_COUNT}, with its number.
 * - `new`: every chapter after them.
 * - `on_us`: never charged. A council, or a chapter Frapp made for itself.
 */
export const CHAPTER_BILLING_STARTS = ["founding", "new", "on_us"] as const;

export type ChapterBillingStart = (typeof CHAPTER_BILLING_STARTS)[number];

/**
 * How many chapters start as founding ones. The database hands the numbers
 * out; `scripts/pglite/tiers/chapter-billing-start.mjs` holds the two to the
 * same count.
 */
export const FOUNDING_CHAPTER_COUNT = 25;

/** What a chapter's plan can wait on an officer for, as Needs you shows it. */
export const NEEDS_YOU_BILLING_KINDS = [
  /** The days it started with are ending, and it has no card. */
  "free_ending",
  /** They ended, and everything works a little longer. */
  "free_ended",
  "card_failed",
  /** The plan was canceled and is about to end. */
  "plan_ending",
] as const;

export type NeedsYouBillingKind = (typeof NEEDS_YOU_BILLING_KINDS)[number];

/** Their titles in Needs you, and on the push and email that say the same. */
export const BILLING_NOTICE_TITLES: Readonly<
  Record<NeedsYouBillingKind, string>
> = {
  /** The day follows it: "Frapp's free period ends August 31, 2027". */
  free_ending: "Frapp's free period ends",
  free_ended: "Frapp's free period ended",
  card_failed: "The card didn't go through",
  /** The day follows it: "Frapp ends October 31". */
  plan_ending: "Frapp ends",
};

/** How often a chapter pays (`chapters.billing_interval`), in Stripe's words. */
export const BILLING_INTERVALS = ["month", "year"] as const;

export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/**
 * What Frapp Pro costs (Paul, 2026-12-23): $39 a month, or $390 for all
 * twelve months. Stripe charges by the Price that holds each lookup key, so
 * no Price id is kept in any environment, and the API won't start when
 * Stripe's amount is not this one (`stripe-price-consistency.ts`).
 */
export const FRAPP_PRO_PRICES = {
  month: { cents: 39_00, lookupKey: "frapp_pro_monthly" },
  year: { cents: 390_00, lookupKey: "frapp_pro_yearly" },
} as const satisfies Record<
  BillingInterval,
  { cents: number; lookupKey: string }
>;

/**
 * Plan and billing on the web, where Stripe's returns and Frapp's billing
 * emails land.
 */
export const BILLING_SETTINGS_PATH = "/settings?tab=billing";

/**
 * The one task Stripe's portal opens on. Without one it opens on its own
 * page: the card, the receipts and the plan.
 */
export const BILLING_PORTAL_FLOWS = [
  "update_card",
  "go_yearly",
  "cancel",
] as const;

export type BillingPortalFlow = (typeof BILLING_PORTAL_FLOWS)[number];
