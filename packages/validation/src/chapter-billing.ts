import { runsRecruitment, type RecruitmentModel } from "./council";
import type { TenantKind } from "./tenant-slug";

/**
 * The terms a chapter started on (`chapters.billing_start`, #8877), written
 * once by the database when it starts (`chapters_start_billing`):
 *
 * - `founding`: one of the first {@link FOUNDING_CHAPTER_COUNT}, with its number.
 * - `new`: every chapter after them.
 * - `council`: a council, whose free days start when it is approved.
 * - `on_us`: never charged. A chapter Frapp made for itself.
 */
export const CHAPTER_BILLING_STARTS = [
  "founding",
  "new",
  "council",
  "on_us",
] as const;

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

/** "$39", and "$19.50" where there are cents. */
export const dollars = (cents: number): string =>
  `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;

/**
 * What is sold (Paul, 2026-12-23). A year is ten months' price. Stripe charges
 * by the Price that holds each lookup key, so no Price id is kept in any
 * environment, and the API won't start when Stripe's amount is not this one
 * (`stripe-price-consistency.ts`).
 */
export const BILLING_PLANS = {
  pro: {
    name: "Frapp Pro",
    prices: {
      month: { cents: 39_00, lookupKey: "frapp_pro_monthly" },
      year: { cents: 390_00, lookupKey: "frapp_pro_yearly" },
    },
  },
  council: {
    name: "Frapp Council",
    prices: {
      month: { cents: 99_00, lookupKey: "frapp_council_monthly" },
      year: { cents: 990_00, lookupKey: "frapp_council_yearly" },
    },
  },
} as const satisfies Record<
  string,
  {
    name: string;
    prices: Record<BillingInterval, { cents: number; lookupKey: string }>;
  }
>;

export type BillingPlan = keyof typeof BILLING_PLANS;

/** Which plan a tenant is on: a council that doesn't recruit pays as a chapter. */
export function billingPlanOf(tenant: {
  kind?: TenantKind | null;
  recruitment_model?: RecruitmentModel | null;
}): BillingPlan {
  return tenant.kind === "council" && runsRecruitment(tenant.recruitment_model)
    ? "council"
    : "pro";
}

/** "$39". */
export const planPrice = (
  plan: BillingPlan,
  interval: BillingInterval,
): string => dollars(BILLING_PLANS[plan].prices[interval].cents);

/** What a month costs at half price, once, for one that was canceling. */
export const halfOffMonthCents = (plan: BillingPlan): number =>
  BILLING_PLANS[plan].prices.month.cents / 2;

/** What each side gets when one chapter brings another in. */
export const FREE_MONTHS_EACH = 2;

/** Why a chapter has free months: it brought one in, or was brought in. */
export const PLAN_CREDIT_REASONS = ["brought", "was_brought"] as const;

export type PlanCreditReason = (typeof PLAN_CREDIT_REASONS)[number];

/**
 * The link a chapter shares, by its slug. The web app keeps who it names in
 * a cookie and goes on to starting a chapter.
 */
export const broughtByPath = (slug: string): string => `/from/${slug}`;

/** The one thing the cancel screen offers instead, when it offers one. */
export const PLAN_OFFERS = ["half_off", "summer_off"] as const;

export type PlanOffer = (typeof PLAN_OFFERS)[number];

/** Why an officer cancels. Picking one is optional. */
export const PLAN_CANCEL_REASONS = [
  "too_expensive",
  "not_using",
  "missing_something",
  "switching",
] as const;

export type PlanCancelReason = (typeof PLAN_CANCEL_REASONS)[number];

/** What they type about what is missing, at most. */
export const PLAN_CANCEL_COMMENT_MAX_LENGTH = 500;

/**
 * Where a chapter stands with a summer off: it can take one now, it took one
 * that hasn't begun, or it is on it.
 */
export const SUMMER_OFF_STATES = ["open", "taken", "on"] as const;

export type SummerOffState = (typeof SUMMER_OFF_STATES)[number];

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
  // Only stable's web app sends this (v0.58.0). It goes once stable cancels
  // in Frapp (#8980).
  "cancel",
] as const;

export type BillingPortalFlow = (typeof BILLING_PORTAL_FLOWS)[number];
