"use client";

import { MODULE_CATALOG } from "@repo/org-archetypes";
import { formatDay, localIsoDate } from "@repo/formatting";
import {
  can,
  FOUNDING_CHAPTER_COUNT,
  isBetaOffModule,
  isSubscriptionStatus,
  type ChapterBillingStart,
  type StatusSymbolName,
  type SubscriptionStatus,
} from "@repo/validation";
import { billingReturnUrl } from "./billing-paths";
import { errorCopy } from "./error-copy";
import { MODULE_HOMES } from "./settings-search";
import {
  useBillingStatus,
  useCreateCheckout,
  useCreatePortal,
} from "./use-billing";
import { useCurrentChapter } from "./use-chapters";
import { useCurrentUser, useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Plan and billing in the new Frapp (3F10, #7452), the
 * words and rules web's page (`apps/web/frapp/settings/billing-page.tsx`)
 * and the phone's screen (`apps/mobile/frapp/settings/billing-screen.tsx`)
 * share.
 *
 * The owner's decision for this page: the screens move and no billing
 * behaviour changes. Every rule here is today's page's
 * (`apps/web/components/billing/`), read off its specs, with the same calls
 * and the same words. Dues and member invoices have no front end (Paul,
 * 2026-12-14, #7928). The phone is read-only: it shows the plan and its
 * status, and never a checkout, payment, upgrade
 * or Stripe portal control (paying outside the App Store is the owner's
 * call), only a row saying the plan is managed on the web.
 */

// Today's Plan and billing path and Stripe's way back live in
// `./billing-paths`, with no reads, so today's web shares them.
export { BILLING_SETTINGS_PATH, billingReturnUrl } from "./billing-paths";

export const PLAN_BILLING_WORDS = {
  title: "Plan and billing",
  /** For a viewer without `billing:view`, in place of the plan's reads. */
  cantOpen: "Your role can't open the chapter's plan and billing.",
  loading: "Loading the plan",
  loadFailed: "The plan didn't load",
  pro: "Frapp Pro",
  /** The phone names no plan: Apple was told so in review. */
  proOnPhone: "Frapp",
  noSubscription: "No subscription",
  subscription: "Subscription",
  pastDueSince: (day: string) => `Past due since ${day}`,
  founding: (number: number) =>
    `Founding chapter, ${number} of ${FOUNDING_CHAPTER_COUNT}`,
  firstDays: "First 30 days",
  freeUntil: (day: string) => `Free until ${day}`,
  freeEnded: (day: string) => `Free period ended ${day}`,
  nothingToPay: "Nothing to pay",
  statusReadFailed: "Couldn't load this chapter's Stripe details.",
  retry: "Retry",
  manage: "Manage in Stripe",
  updatePayment: "Update payment method",
  restart: "Restart subscription",
  completeCheckout: "Complete checkout",
  askUpdatePayment: "Ask an officer to update the payment method.",
  askRestart: "Ask an officer to restart the subscription.",
  askCompleteCheckout: "Ask an officer to complete checkout.",
  checkoutFailed: "Couldn't start checkout",
  emailMissing: "Your account email hasn't loaded yet. Retry in a moment.",
  portalFailed: "Couldn't open billing portal",
  tryAgain: "Try again in a moment.",
  noCheckoutUrl: "Checkout did not return a URL.",
  noPortalUrl: "Billing portal did not return a URL.",
  canceledBanner:
    "This chapter's subscription is canceled and the chapter is read-only.",
  pastDueBanner:
    "This chapter's subscription is past due. Write actions stay blocked until payment clears.",
  planDetails: "Plan details",
  modules: (count: number) => `${count} modules`,
  cancelTitle: "Cancel or close",
  nothingToCancel: "There is no subscription to cancel.",
  cancelInStripe: (action: string) =>
    `To cancel, open ${action} above. Stripe asks you to confirm before anything changes.`,
  closeBefore: "To close the chapter for good, write to",
  closeAfter: "Its history is kept, locked for editing.",
  /** The phone's one row in place of every Stripe control. */
  manageOnWebMeta: "Plan changes are made on the web dashboard.",
} as const;

export const PLAN_MATRIX_WORDS = {
  module: "Module",
  free: "Free",
  pro: PLAN_BILLING_WORDS.pro,
  yours: "yours",
  included: (column: string) => `Included in ${column}`,
  notIncluded: (column: string) => `Not included in ${column}`,
} as const;

/** The plan the chapter is on: Frapp Pro only while it holds the subscription. */
export function planName(status: SubscriptionStatus | null): string {
  if (status === "active" || status === "past_due")
    return PLAN_BILLING_WORDS.pro;
  if (status === "incomplete" || status === "canceled")
    return PLAN_BILLING_WORDS.noSubscription;
  return PLAN_BILLING_WORDS.subscription;
}

/** Stripe's state as a person reads it. */
export function subscriptionStatusLabel(
  status: string | null | undefined,
): string {
  switch (status) {
    case "active":
      return "Active";
    case "incomplete":
      return "Incomplete";
    case "past_due":
      return "Past due";
    case "canceled":
      return "Canceled";
    default:
      return "Unknown";
  }
}

/**
 * The status symbol that states it: a lapse (past due, canceled) is the
 * failure, a chapter that never started is waiting, and an unknown state is
 * the quiet one that asserts nothing (today's chip kinds, #1201).
 */
export function subscriptionStatusSymbol(
  status: string | null | undefined,
): StatusSymbolName {
  switch (status) {
    case "active":
      return "done";
    case "incomplete":
      return "waiting";
    case "past_due":
    case "canceled":
      return "absent";
    default:
      return "excused";
  }
}

/** The one-line lapse banner, at the top of this page only (`4d` note 4). */
export function lapseBanner(status: SubscriptionStatus | null): string | null {
  if (status === "canceled") return PLAN_BILLING_WORDS.canceledBanner;
  if (status === "past_due") return PLAN_BILLING_WORDS.pastDueBanner;
  return null;
}

/** The plan's reads that say what the chapter pays, off `/v1/billing/status`. */
export type PlanTerms = {
  subscription_id?: string | null;
  billing_start?: ChapterBillingStart | null;
  founding_number?: number | null;
  active_through?: string | null;
};

/**
 * How a chapter with everything on and no subscription reads (#8877): its
 * founding number or its first 30 days with the date that ends, or nothing
 * to pay. `null` for a chapter that pays, and while the terms are unread.
 */
export function freePlan(
  status: SubscriptionStatus | null,
  terms: PlanTerms | undefined,
  now: Date = new Date(),
): { name: string; meta: string } | null {
  if (status !== "active" || !terms || terms.subscription_id) return null;
  const {
    billing_start: start,
    founding_number: number,
    active_through: end,
  } = terms;
  const day = formatDay(end, now);
  if (!end || !day || !start || start === "on_us") {
    return {
      name: PLAN_BILLING_WORDS.pro,
      meta: PLAN_BILLING_WORDS.nothingToPay,
    };
  }
  return {
    name:
      start === "founding" && number
        ? PLAN_BILLING_WORDS.founding(number)
        : PLAN_BILLING_WORDS.firstDays,
    meta:
      end < localIsoDate(now)
        ? PLAN_BILLING_WORDS.freeEnded(day)
        : PLAN_BILLING_WORDS.freeUntil(day),
  };
}

/** The meta line under a plan: its status, and when a lapse began. */
export function planMeta(input: {
  status: string | null;
  pastDueSince: string | null;
}): string {
  const lapsedOn =
    input.status === "past_due" && input.pastDueSince
      ? formatDay(input.pastDueSince)
      : null;
  return [
    subscriptionStatusLabel(input.status),
    lapsedOn ? PLAN_BILLING_WORDS.pastDueSince(lapsedOn) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export type PlanAction = {
  kind: "portal" | "checkout";
  label: string;
  main: boolean;
  /** What a viewer without `billing:manage` reads; `null` where nothing is blocked. */
  ask: string | null;
};

/**
 * The plan's one action, split by status (#929): past due goes to the
 * Portal (a second checkout would bill twice), canceled and incomplete to
 * checkout, active to the Portal once the billing read shows a subscription
 * (the Portal refuses a chapter with no customer, and a free one has none).
 * An unresolved status gets none: it is most likely a slow read.
 */
export function planAction(
  status: SubscriptionStatus | null,
  subscribed: boolean,
): PlanAction | null {
  if (status === null) return null;
  if (status === "active") {
    return subscribed
      ? {
          kind: "portal",
          label: PLAN_BILLING_WORDS.manage,
          main: false,
          ask: null,
        }
      : null;
  }
  if (status === "past_due") {
    return {
      kind: "portal",
      label: PLAN_BILLING_WORDS.updatePayment,
      main: true,
      ask: PLAN_BILLING_WORDS.askUpdatePayment,
    };
  }
  return status === "canceled"
    ? {
        kind: "checkout",
        label: PLAN_BILLING_WORDS.restart,
        main: true,
        ask: PLAN_BILLING_WORDS.askRestart,
      }
    : {
        kind: "checkout",
        label: PLAN_BILLING_WORDS.completeCheckout,
        main: true,
        ask: PLAN_BILLING_WORDS.askCompleteCheckout,
      };
}

/**
 * Cancel or close's first line: how to stop paying, by the plan the chapter
 * is on. `loading` while the billing read hasn't answered, so it never
 * guesses; `none` where the read failed and says nothing about a subscription.
 */
export type CancelLine =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "nothing" }
  | { kind: "stripe"; line: string };

export function cancelLine(input: {
  status: SubscriptionStatus | null;
  subscriptionId: string | null | undefined;
  billingRead: "pending" | "paused" | "success" | "error";
}): CancelLine {
  const { status, subscriptionId, billingRead } = input;
  if (status === "incomplete" || status === "canceled")
    return { kind: "nothing" };
  if (billingRead === "pending") return { kind: "loading" };
  if (subscriptionId) {
    return {
      kind: "stripe",
      line: PLAN_BILLING_WORDS.cancelInStripe(
        status === "past_due"
          ? PLAN_BILLING_WORDS.updatePayment
          : PLAN_BILLING_WORDS.manage,
      ),
    };
  }
  return billingRead === "success" ? { kind: "nothing" } : { kind: "none" };
}

/** The plan table's name: what a paid chapter has, sold to the rest. */
export function planMatrixTitle(onPaidPlan: boolean): string {
  return onPaidPlan
    ? "What your plan includes"
    : "What the subscription unlocks";
}

export type PlanMatrixRow = { key: string; label: string; pro: boolean };

/**
 * The table's rows: the free modules as one row, then each paid module that
 * has a place in the app, by its catalog name. "Has a place" is a module the
 * new Settings gives a home (`MODULE_HOMES`), which is the set today's table
 * derives from today's nav (events, tasks, points, service hours, study
 * zones, meetings, documents, backwork, reports, recruitment, polls; dues
 * left with its front end, #7928);
 * a catalog entry with no surface (academics, risk and the rest) is sold to
 * nobody, and a beta-off module gets no row.
 */
export function planMatrixRows(): PlanMatrixRow[] {
  const free = MODULE_CATALOG.filter((entry) => entry.tier === "free");
  const paid = MODULE_CATALOG.filter(
    (entry) =>
      entry.tier === "paid" &&
      entry.key in MODULE_HOMES &&
      !isBetaOffModule(entry.key),
  );
  return [
    {
      key: "free",
      label: free.map((entry) => entry.label).join(", "),
      pro: false,
    },
    ...paid.map((entry) => ({ key: entry.key, label: entry.label, pro: true })),
  ];
}

/** How many modules the table lists, free and Pro. */
export function planMatrixModuleCount(): number {
  return (
    MODULE_CATALOG.filter((entry) => entry.tier === "free").length +
    planMatrixRows().length -
    1
  );
}

type BillingStatusRead = PlanTerms & { subscription_status?: string };

/**
 * Whether the viewer may open Plan and billing (`billing:view`, the Billing
 * tab's gate), so a screen reached without it draws its closed line and
 * sends none of the plan's reads: `pending` until the permission read
 * answers. A failed permission read opens the page as before, and the
 * server's own gate answers for it.
 */
export function usePlanBillingAccess(): "pending" | "open" | "closed" {
  const permissionsRead = useMyPermissions();
  if (permissionsRead.isSuccess) {
    const permissions = Array.isArray(permissionsRead.data?.permissions)
      ? permissionsRead.data.permissions
      : [];
    return can("billing:view", permissions) ? "open" : "closed";
  }
  return permissionsRead.isError ? "open" : "pending";
}

/**
 * Plan and billing's reads, as both apps draw them. The status is the
 * chapter record's (the one every gate reads), falling back to the billing
 * read for display only; the billing read is `billing:view`, so its failure
 * is said only to a viewer who holds that.
 */
export function usePlanBilling(isOffline: boolean) {
  const chapter = useCurrentChapter();
  const billing = useBillingStatus();
  const permissionsRead = useMyPermissions();
  const permissions = Array.isArray(permissionsRead.data?.permissions)
    ? permissionsRead.data.permissions
    : [];

  const data = chapter.data as
    | { subscription_status?: unknown; past_due_since?: string | null }
    | undefined;
  const status = isSubscriptionStatus(data?.subscription_status)
    ? data.subscription_status
    : null;
  const pastDueSince = data?.past_due_since ?? null;
  const billingData = billing.data as BillingStatusRead | undefined;
  const shownStatus = status ?? billingData?.subscription_status ?? null;
  const free = freePlan(status, billing.isSuccess ? billingData : undefined);
  const billingPaused = billing.isPending && billing.fetchStatus === "paused";
  const chapterPending = chapter.isPending && chapter.fetchStatus !== "idle";

  return {
    status,
    shownStatus,
    onPaidPlan: status === "active" || status === "past_due",
    /**
     * The plan holds its shape until something can be said. An `active`
     * chapter waits for the billing read too, which says whether it is free
     * or paying, so the row never names one and then the other.
     */
    loading:
      (chapterPending && billing.isPending && !billingPaused) ||
      (status === "active" &&
        billing.isPending &&
        billing.fetchStatus === "fetching"),
    /** Both reads failed with nothing to show. */
    failed: chapter.isError && !data && !billing.isSuccess && !billingPaused,
    retry: () => {
      void chapter.refetch();
      void billing.refetch();
    },
    retrying: chapter.isFetching || billing.isFetching,
    statusReadFailed: billing.isError && can("billing:view", permissions),
    retryStatus: () => void billing.refetch(),
    canManage: can("billing:manage", permissions),
    permissionsKnown: permissionsRead.isSuccess,
    isOffline,
    banner: lapseBanner(status),
    name: free?.name ?? planName(status),
    meta: free?.meta ?? planMeta({ status: shownStatus, pastDueSince }),
    action: planAction(status, Boolean(billingData?.subscription_id)),
    cancel: cancelLine({
      status,
      subscriptionId: billingData?.subscription_id,
      billingRead: billing.isSuccess
        ? "success"
        : billing.isError
          ? "error"
          : billingPaused
            ? "paused"
            : "pending",
    }),
  };
}

/** The URL a Stripe call answered with, or an error in today's words. */
function urlOf(result: unknown, missing: string): string {
  const url =
    result && typeof result === "object" && "url" in result
      ? (result as { url?: string }).url
      : null;
  if (!url) throw new Error(missing);
  return url;
}

/**
 * The two Stripe hand-offs, web only, sending exactly what today's plan
 * panel sends: checkout with the caller's email and the round-trip pair,
 * the Portal with its return. Each resolves to the address to go to, or
 * rejects with the toast's line.
 */
export function useStripeHandoff() {
  const currentUser = useCurrentUser();
  const checkout = useCreateCheckout();
  const portal = useCreatePortal();
  return {
    pending: checkout.isPending || portal.isPending,
    async start(
      kind: PlanAction["kind"],
      origin: string,
    ): Promise<{ url: string } | { failed: string }> {
      if (kind === "checkout") {
        const email = (currentUser.data as { email?: string } | undefined)
          ?.email;
        if (!email) {
          return {
            failed: `${PLAN_BILLING_WORDS.checkoutFailed}. ${PLAN_BILLING_WORDS.emailMissing}`,
          };
        }
        try {
          const result = await checkout.mutateAsync({
            customer_email: email,
            success_url: billingReturnUrl(origin, "success"),
            cancel_url: billingReturnUrl(origin, "cancelled"),
          });
          return { url: urlOf(result, PLAN_BILLING_WORDS.noCheckoutUrl) };
        } catch (error) {
          return {
            failed: `${PLAN_BILLING_WORDS.checkoutFailed}. ${errorCopy(error, PLAN_BILLING_WORDS.tryAgain)}`,
          };
        }
      }
      try {
        const result = await portal.mutateAsync({
          return_url: billingReturnUrl(origin, "returned"),
        });
        return { url: urlOf(result, PLAN_BILLING_WORDS.noPortalUrl) };
      } catch (error) {
        return {
          failed: `${PLAN_BILLING_WORDS.portalFailed}. ${errorCopy(error, PLAN_BILLING_WORDS.tryAgain)}`,
        };
      }
    },
  };
}
