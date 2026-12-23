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
 * The one task Stripe's portal opens on. Without one it opens on its own
 * page: the card, the receipts and the plan.
 */
export const BILLING_PORTAL_FLOWS = [
  "update_card",
  "go_yearly",
  "cancel",
] as const;

export type BillingPortalFlow = (typeof BILLING_PORTAL_FLOWS)[number];
