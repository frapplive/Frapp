"use client";

import { useState } from "react";
import { MODULE_CATALOG } from "@repo/org-archetypes";
import { formatDay } from "@repo/formatting";
import {
  BILLING_NOTICE_TITLES,
  BILLING_PLANS,
  can,
  dollars,
  FOUNDING_CHAPTER_COUNT,
  halfOffMonthCents,
  isBetaOffModule,
  isSubscriptionStatus,
  planPrice,
  type BillingInterval,
  type BillingPlan,
  type BillingPortalFlow,
  type ChapterBillingStart,
  type PlanCancelReason,
  type PlanOffer,
  type StatusSymbolName,
  type SubscriptionStatus,
  type SummerOffState,
} from "@repo/validation";
import { billingReturnUrl } from "./billing-paths";
import { errorCopy } from "./error-copy";
import { MODULE_HOMES } from "./settings-search";
import {
  useBillingStatus,
  useChangePlan,
  useCreateCheckout,
  useCreatePortal,
  useSetBillingInterval,
  type PlanChange,
} from "./use-billing";
import { useCurrentChapter } from "./use-chapters";
import { useCurrentUser, useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Plan and billing in the new Frapp (3F10, #7452;
 * Frapp Pro's monthly and yearly plans, #8877), the words and rules web's
 * page (`apps/web/frapp/settings/billing-page.tsx`) and the phone's screen
 * (`apps/mobile/frapp/settings/billing-screen.tsx`) share.
 *
 * Dues and member invoices have no front end (Paul, 2026-12-14, #7928). The
 * phone is read-only: it shows the plan's dates, and never a price, a
 * checkout, payment, upgrade or Stripe portal control (paying outside the
 * App Store is the owner's call), only a row saying the plan is managed on
 * the web.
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
  pro: BILLING_PLANS.pro.name,
  /** The phone names no plan: Apple was told so in review. */
  nameOnPhone: "Frapp",
  noSubscription: "No subscription",
  subscription: "Subscription",
  founding: (number: number) =>
    `Founding chapter, ${number} of ${FOUNDING_CHAPTER_COUNT}`,
  freeUntil: (day: string) => `Free until ${day}`,
  /** The phone's, which has no Add card beside it to say so. */
  freeNoCard: (day: string) => `Free until ${day} · no card added`,
  freeEnded: (day: string) => `Free period ended ${day}`,
  nothingToPay: "Nothing to pay",
  halfPrice: (plan: BillingPlan) => dollars(halfOffMonthCents(plan)),
  paid: (plan: BillingPlan, interval: BillingInterval) =>
    `${BILLING_PLANS[plan].name}, ${interval === "month" ? "monthly" : "yearly"}`,
  charge: (price: string, day: string) => `${price} on ${day}`,
  /** "$19.50 on November 1, then $39". */
  thenPrice: (first: string, price: string) => `${first}, then ${price}`,
  firstChargeOn: (day: string, price: string) =>
    `First charge ${day} · ${price}`,
  /** The phone's line for a plan that goes on, with no price. */
  renews: (day: string) => `Renews ${day}`,
  /** The same in May, when the summer off can be taken on the web. */
  renewsOrSummerOff: (day: string, back: string) =>
    `Renews ${day}, or ${back} with the summer off`,
  ends: (day: string) => `Frapp ends ${day}`,
  cardFailed: BILLING_NOTICE_TITLES.card_failed,
  chatOnlySince: (day: string | null) =>
    day ? `Chat only since ${day}` : "Chat only",
  addCard: "Add card",
  goYearly: "Go yearly",
  change: "Change",
  keepPlan: "Keep plan",
  firstCharge: "First charge",
  firstChargeValue: (day: string, price: string) => `${day} · ${price}`,
  today: "Today",
  pay: "Pay",
  payChoice: (plan: BillingPlan, interval: BillingInterval) =>
    interval === "month" ? "Monthly" : `Yearly, ${planPrice(plan, "year")}`,
  receipts: "Receipts",
  summerOff: "Summer off",
  summerOffFrom: (day: string) => `Summer off from ${day}`,
  summerOffer: (from: string, charge: string) =>
    `Chat only from ${from} · ${charge}`,
  back: (day: string) => `Back ${day}`,
  backAt: (day: string, price: string) => `Back ${day} · ${price} a month`,
  takeSummerOff: "Take summer off",
  undo: "Undo",
  comeBack: "Come back now",
  comeBackAsk: "Come back now?",
  chargedToday: (price: string) => `${price} is charged today.`,
  payNow: (price: string) => `Pay ${price}`,
  changeFailed: "Couldn't change the plan",
  cancelPlan: "Cancel plan",
  statusReadFailed: "Couldn't load this chapter's Stripe details.",
  retry: "Retry",
  fixCard: "Fix card",
  bringBack: "Bring it back",
  completeCheckout: "Complete checkout",
  askFixCard: "Ask an officer to fix the card.",
  askAddCard: "Ask an officer to add a card.",
  askBringBack: "Ask an officer to bring it back.",
  askCompleteCheckout: "Ask an officer to complete checkout.",
  checkoutFailed: "Couldn't start checkout",
  emailMissing: "Your account email hasn't loaded yet. Retry in a moment.",
  portalFailed: "Couldn't open billing portal",
  intervalFailed: "Couldn't change how the chapter pays",
  tryAgain: "Try again in a moment.",
  noCheckoutUrl: "Checkout did not return a URL.",
  noPortalUrl: "Billing portal did not return a URL.",
  /** Who hears about the plan first. */
  contact: "Billing contact",
  contactValue: (name: string, role: string) => `${name} · ${role}`,
  more: "More",
  modules: (count: number) => `${count} modules`,
  closeBefore: (council: boolean) =>
    `To close the ${council ? "council" : "chapter"} for good, write to`,
  /** The phone's one row in place of every Stripe control. */
  manageOnWebMeta: "Plan changes are made on the web dashboard.",
} as const;

/** The one screen a plan is canceled on, web only. */
export const CANCEL_PLAN_WORDS = {
  title: (chapter: string) => `Cancel ${chapter}'s plan?`,
  paidThrough: (day: string) => `Paid through ${day}.`,
  freeUntil: (day: string) => `Free until ${day}.`,
  endsToday: "Ends today.",
  reason: "What's the reason?",
  optional: "Optional",
  reasons: {
    too_expensive: "Too expensive",
    not_using: "Not using it enough",
    missing_something: "Missing something",
    switching: "Switching apps",
  } satisfies Record<PlanCancelReason, string>,
  missing: "What's missing?",
  offer: { half_off: "Half off one month", summer_off: "Summer off" },
  take: { half_off: "Take half off", summer_off: "Take summer off" },
  failed: "Couldn't cancel the plan",
} as const;

export const PLAN_MATRIX_WORDS = {
  module: "Module",
  free: "Free",
  pro: PLAN_BILLING_WORDS.pro,
  yours: "yours",
  included: (column: string) => `Included in ${column}`,
  notIncluded: (column: string) => `Not included in ${column}`,
} as const;

/** The plan's own name, which the phone (`priced` false) never says. */
const nameOf = (plan: BillingPlan, priced: boolean): string =>
  priced ? BILLING_PLANS[plan].name : PLAN_BILLING_WORDS.nameOnPhone;

/** The plan the chapter is on, named only while it holds the subscription. */
export function planName(
  status: SubscriptionStatus | null,
  plan: BillingPlan = "pro",
  priced = true,
): string {
  if (status === "active" || status === "past_due") return nameOf(plan, priced);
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

/** What the chapter's subscription says, off `/v1/billing/status`. */
export type PlanTerms = {
  /** Which plan it pays for; an older API sold only one and doesn't say. */
  plan?: BillingPlan;
  subscription_id?: string | null;
  billing_start?: ChapterBillingStart | null;
  founding_number?: number | null;
  active_through?: string | null;
  billing_interval?: BillingInterval | null;
  card_on_file?: boolean;
  /** Still on the days it started with, or paused at their end. */
  first_charge_pending?: boolean;
  next_charge_on?: string | null;
  ends_on?: string | null;
  /** The day an unpaid chapter goes chat only; `null` while it owes nothing. */
  works_until?: string | null;
  /** The next charge is half price. */
  half_off_next?: boolean;
  summer_off?: {
    state: SummerOffState;
    from: string;
    back_on: string;
    /** Free months follow it, so coming back early charges nothing. */
    free_after?: boolean;
  } | null;
  offer?: PlanOffer | null;
  /** The last day if it were canceled now; `null` when that is today. */
  cancel_ends_on?: string | null;
};

const planOf = (terms: PlanTerms | undefined): BillingPlan =>
  terms?.plan ?? "pro";

/** Whether the chapter is chat only and since when, off its own record. */
export type ChatOnly = { chatOnly: boolean; since: string | null };

const NOT_CHAT_ONLY: ChatOnly = { chatOnly: false, since: null };

/**
 * How the plan reads (#8877): that the chapter has the summer off, that it
 * is chat only, what it owes and
 * its last day, the day a canceled plan ends, the days it
 * started with while it has them, what it pays and when, or nothing to pay.
 * The phone's lines (`priced` false) leave out the plan's name and its price.
 * `null` where the terms are unread.
 */
export function planLines(
  status: SubscriptionStatus | null,
  terms: PlanTerms | undefined,
  priced: boolean,
  now: Date = new Date(),
  { chatOnly, since }: ChatOnly = NOT_CHAT_ONLY,
): { name: string; meta?: string } | null {
  const summer = terms?.summer_off;
  const back = formatDay(summer?.back_on, now);
  if (summer?.state === "on" && back) {
    return {
      name: PLAN_BILLING_WORDS.summerOff,
      meta:
        priced && !summer.free_after
          ? PLAN_BILLING_WORDS.backAt(back, monthlyPrice(terms))
          : PLAN_BILLING_WORDS.back(back),
    };
  }
  if (chatOnly) {
    return {
      name: PLAN_BILLING_WORDS.chatOnlySince(formatDay(since, now)),
    };
  }
  if (!terms) return null;
  const pending = Boolean(terms.first_charge_pending);
  const last = formatDay(terms.active_through, now);
  if (status === "past_due") {
    const until = formatDay(terms.works_until, now);
    if (!until) return null;
    return {
      name:
        pending && last
          ? PLAN_BILLING_WORDS.freeEnded(last)
          : PLAN_BILLING_WORDS.cardFailed,
      meta: PLAN_BILLING_WORDS.ends(until),
    };
  }
  if (status !== "active") return null;

  const ends = formatDay(terms.ends_on, now);
  if (ends) {
    return { name: PLAN_BILLING_WORDS.ends(ends) };
  }

  const interval = terms.billing_interval ?? "month";
  const plan = planOf(terms);
  const price = planPrice(plan, interval);
  const next = formatDay(terms.next_charge_on, now);
  if (pending && last) {
    return {
      name:
        terms.billing_start === "founding" && terms.founding_number
          ? PLAN_BILLING_WORDS.founding(terms.founding_number)
          : nameOf(plan, priced),
      meta:
        priced && terms.card_on_file && next
          ? PLAN_BILLING_WORDS.firstChargeOn(next, price)
          : priced || terms.card_on_file
            ? PLAN_BILLING_WORDS.freeUntil(last)
            : PLAN_BILLING_WORDS.freeNoCard(last),
    };
  }

  if (!terms.subscription_id) {
    return {
      name: nameOf(plan, priced),
      meta: PLAN_BILLING_WORDS.nothingToPay,
    };
  }
  if (!next) return null;
  if (priced) {
    return {
      name: PLAN_BILLING_WORDS.paid(plan, interval),
      meta: nextCharge(terms, next),
    };
  }
  const from = summer?.state === "taken" ? formatDay(summer.from, now) : null;
  return {
    name: PLAN_BILLING_WORDS.nameOnPhone,
    meta: from
      ? PLAN_BILLING_WORDS.summerOffFrom(from)
      : summer?.state === "open" && back
        ? PLAN_BILLING_WORDS.renewsOrSummerOff(next, back)
        : PLAN_BILLING_WORDS.renews(next),
  };
}

/** What a monthly plan's next charge is, and what follows a half price one. */
function monthlyPrice(terms: PlanTerms | undefined): string {
  const plan = planOf(terms);
  const price = planPrice(plan, "month");
  return terms?.half_off_next
    ? PLAN_BILLING_WORDS.thenPrice(PLAN_BILLING_WORDS.halfPrice(plan), price)
    : price;
}

/** "$39 on November 1", or "$19.50 on November 1, then $39". */
function nextCharge(terms: PlanTerms, day: string): string {
  const plan = planOf(terms);
  const price = planPrice(plan, terms.billing_interval ?? "month");
  return terms.half_off_next && terms.billing_interval !== "year"
    ? PLAN_BILLING_WORDS.thenPrice(
        PLAN_BILLING_WORDS.charge(PLAN_BILLING_WORDS.halfPrice(plan), day),
        price,
      )
    : PLAN_BILLING_WORDS.charge(price, day);
}

export type SummerRow = {
  /** Already taken, which everyone who sees the plan reads. */
  taken: boolean;
  title: string;
  meta: string;
  label: string;
  change: PlanChange;
};

/**
 * The summer off's own row, web only: to take while it is open, to undo until
 * it begins. Once it has, the plan's row says so instead.
 */
export function summerRow(
  terms: PlanTerms | undefined,
  now: Date = new Date(),
): SummerRow | null {
  const summer = terms?.summer_off;
  const from = formatDay(summer?.from, now);
  const back = formatDay(summer?.back_on, now);
  if (!terms || !summer || !from || !back) return null;
  if (summer.state === "open") {
    return {
      taken: false,
      title: PLAN_BILLING_WORDS.summerOff,
      meta: PLAN_BILLING_WORDS.summerOffer(from, nextCharge(terms, back)),
      label: PLAN_BILLING_WORDS.takeSummerOff,
      change: { change: "take_offer", offer: "summer_off" },
    };
  }
  if (summer.state === "taken") {
    return {
      taken: true,
      title: PLAN_BILLING_WORDS.summerOffFrom(from),
      meta: PLAN_BILLING_WORDS.back(back),
      label: PLAN_BILLING_WORDS.undo,
      change: { change: "end_summer_off" },
    };
  }
  return null;
}

/** What the cancel screen says: when the plan would end, and the offer. */
export function cancelPlanLines(
  terms: PlanTerms | undefined,
  now: Date = new Date(),
): {
  ends: string;
  offer: { kind: PlanOffer; title: string; meta: string; take: string } | null;
} {
  const last = formatDay(terms?.cancel_ends_on, now);
  const next = formatDay(terms?.next_charge_on, now);
  const kind = terms?.offer ?? null;
  const summer = summerRow(terms, now);
  const plan = planOf(terms);
  const price = planPrice(plan, "month");
  const meta =
    kind === "summer_off"
      ? summer?.meta
      : kind === "half_off" && next
        ? `${PLAN_BILLING_WORDS.thenPrice(PLAN_BILLING_WORDS.charge(PLAN_BILLING_WORDS.halfPrice(plan), next), price)} a month`
        : undefined;
  return {
    ends: !last
      ? CANCEL_PLAN_WORDS.endsToday
      : terms?.first_charge_pending
        ? CANCEL_PLAN_WORDS.freeUntil(last)
        : CANCEL_PLAN_WORDS.paidThrough(last),
    offer:
      kind && meta
        ? {
            kind,
            title: CANCEL_PLAN_WORDS.offer[kind],
            meta,
            take: CANCEL_PLAN_WORDS.take[kind],
          }
        : null,
  };
}

/** Where in Stripe a press goes: its checkout, or its portal on one task. */
export type StripeHandoff =
  | { to: "checkout"; interval: BillingInterval }
  | { to: "portal"; flow?: BillingPortalFlow };

export type PlanAction = {
  /**
   * Checkout asks how to pay first, so the page adds the interval. Keeping a
   * canceled plan is Frapp's own press, and coming back early asks first.
   */
  to:
    | { to: "checkout" }
    | Extract<StripeHandoff, { to: "portal" }>
    | { to: "keep" }
    | { to: "come_back"; free: boolean };
  label: string;
  main: boolean;
  /** What a viewer without `billing:manage` reads; `null` where nothing is blocked. */
  ask: string | null;
};

/**
 * The plan's one action, split by status (#929): canceled and incomplete go
 * to checkout, and a chapter that holds a subscription to the Portal, where a
 * second one can't be bought. A chapter with nothing to pay gets none, nor
 * does an active one whose terms are unread: that is most likely a slow read.
 */
export function planAction(
  status: SubscriptionStatus | null,
  terms: PlanTerms | undefined,
  chatOnly = false,
): PlanAction | null {
  if (status === null || terms?.billing_start === "on_us") return null;
  if (status === "canceled") {
    return {
      to: { to: "checkout" },
      label: PLAN_BILLING_WORDS.bringBack,
      main: true,
      ask: PLAN_BILLING_WORDS.askBringBack,
    };
  }
  if (status === "incomplete") {
    return {
      to: { to: "checkout" },
      label: PLAN_BILLING_WORDS.completeCheckout,
      main: true,
      ask: PLAN_BILLING_WORDS.askCompleteCheckout,
    };
  }
  const portal = (
    label: string,
    flow?: BillingPortalFlow,
    { main = false, ask = null }: { main?: boolean; ask?: string | null } = {},
  ): PlanAction => ({
    to: { to: "portal", ...(flow ? { flow } : {}) },
    label,
    main,
    ask,
  });
  const needsCard = terms?.first_charge_pending && !terms.card_on_file;
  if (status === "past_due") {
    const [label, ask] = chatOnly
      ? [PLAN_BILLING_WORDS.bringBack, PLAN_BILLING_WORDS.askBringBack]
      : needsCard
        ? [PLAN_BILLING_WORDS.addCard, PLAN_BILLING_WORDS.askAddCard]
        : [PLAN_BILLING_WORDS.fixCard, PLAN_BILLING_WORDS.askFixCard];
    return portal(label, "update_card", { main: true, ask });
  }
  if (!terms) return null;
  const own = (to: PlanAction["to"], label: string): PlanAction => ({
    to,
    label,
    main: false,
    ask: null,
  });
  if (terms.ends_on) return own({ to: "keep" }, PLAN_BILLING_WORDS.keepPlan);
  if (terms.summer_off?.state === "on") {
    return own(
      { to: "come_back", free: Boolean(terms.summer_off.free_after) },
      PLAN_BILLING_WORDS.comeBack,
    );
  }
  // Going yearly charges at once, which a summer off just put away.
  if (terms.summer_off?.state === "taken") return null;
  if (needsCard) {
    return portal(PLAN_BILLING_WORDS.addCard, "update_card", { main: true });
  }
  if (terms.first_charge_pending) {
    return portal(PLAN_BILLING_WORDS.change, "update_card");
  }
  if (!terms.subscription_id) return null;
  return terms.billing_interval === "month"
    ? portal(PLAN_BILLING_WORDS.goYearly, "go_yearly")
    : portal(PLAN_BILLING_WORDS.change);
}

/** When a card added now is first charged, and what: "September 1 · $39". */
export function firstCharge(
  status: SubscriptionStatus | null,
  terms: PlanTerms | undefined,
  interval: BillingInterval,
  now: Date = new Date(),
): string {
  const later =
    status === "active" ? formatDay(terms?.next_charge_on, now) : null;
  return PLAN_BILLING_WORDS.firstChargeValue(
    later ?? PLAN_BILLING_WORDS.today,
    planPrice(planOf(terms), interval),
  );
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

type BillingStatusRead = PlanTerms & {
  subscription_status?: string;
  stripe_customer_id?: string | null;
  contact?: { name: string; role: string } | null;
};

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
 * is said only to a viewer who holds that. `priced` is web's: the phone
 * shows dates and never a price.
 */
export function usePlanBilling(isOffline: boolean, priced: boolean) {
  const chapter = useCurrentChapter();
  const billing = useBillingStatus();
  const permissionsRead = useMyPermissions();
  const permissions = Array.isArray(permissionsRead.data?.permissions)
    ? permissionsRead.data.permissions
    : [];

  const data = chapter.data as
    | {
        name?: string;
        subscription_status?: unknown;
        chat_only?: boolean;
        chat_only_since?: string | null;
        kind?: string;
      }
    | undefined;
  const status = isSubscriptionStatus(data?.subscription_status)
    ? data.subscription_status
    : null;
  const chatOnly: ChatOnly = {
    chatOnly: data?.chat_only === true,
    since: data?.chat_only_since ?? null,
  };
  const billingData = billing.data as BillingStatusRead | undefined;
  const shownStatus = status ?? billingData?.subscription_status ?? null;
  const terms = billing.isSuccess ? billingData : undefined;
  const lines = planLines(status, terms, priced, new Date(), chatOnly);
  const action = planAction(status, terms, chatOnly.chatOnly);
  const contact = terms?.contact;
  const pending = Boolean(terms?.first_charge_pending) && !terms?.ends_on;
  const checksOut = action?.to.to === "checkout";
  const billingPaused = billing.isPending && billing.fetchStatus === "paused";
  const chapterPending = chapter.isPending && chapter.fetchStatus !== "idle";

  return {
    status,
    shownStatus,
    onPaidPlan:
      (status === "active" || status === "past_due") && !chatOnly.chatOnly,
    /**
     * The plan holds its shape until something can be said. A chapter that
     * holds a subscription waits for the billing read too, which says whether
     * it is free or paying, so the row never names one and then the other.
     */
    loading:
      (chapterPending && billing.isPending && !billingPaused) ||
      ((status === "active" || status === "past_due") &&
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
    chapterName: data?.name ?? null,
    /** Its plan has no table of modules: those are a chapter's. */
    council: data?.kind === "council",
    name: lines?.name ?? planName(status, planOf(terms), priced),
    meta: lines ? lines.meta : subscriptionStatusLabel(shownStatus),
    contact: contact
      ? PLAN_BILLING_WORDS.contactValue(contact.name, contact.role)
      : null,
    action,
    /**
     * How the chapter will pay, while it can still pick with no money moving:
     * before its first charge, or on its way to checkout. After that, Go
     * yearly asks Stripe.
     */
    choice: pending
      ? {
          saved: billingData?.billing_interval ?? "month",
          /** Said in the plan's own row once there is a card. */
          showCharge: !terms?.card_on_file,
        }
      : checksOut
        ? { saved: null, showCharge: true }
        : null,
    /** What the "First charge" row says for a way to pay. */
    firstCharge: (interval: BillingInterval) =>
      firstCharge(status, terms, interval),
    /** Stripe has receipts once it has charged. */
    hasReceipts:
      Boolean(billingData?.stripe_customer_id) &&
      terms !== undefined &&
      !terms.first_charge_pending,
    /** The summer off, to take or undo. */
    summer: summerRow(terms),
    /** What coming back during the summer off charges that day. */
    comeBackPrice: terms?.half_off_next
      ? PLAN_BILLING_WORDS.halfPrice(planOf(terms))
      : planPrice(planOf(terms), "month"),
    /** What each way to pay says. */
    payChoice: (interval: BillingInterval) =>
      PLAN_BILLING_WORDS.payChoice(planOf(terms), interval),
    /** What the cancel screen says. */
    cancel: cancelPlanLines(terms),
    /**
     * Nothing to cancel until there is a card to charge or it has been
     * charged. One that has can lose its card and still owe a bill.
     */
    canCancel:
      (status === "active" || status === "past_due") &&
      Boolean(terms?.subscription_id && !terms.ends_on) &&
      Boolean(terms?.card_on_file || terms?.first_charge_pending === false),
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
 * The two Stripe hand-offs, web only: checkout with the caller's email, how
 * they chose to pay and the round-trip pair, the Portal with its task and its
 * return. Each resolves to the address to go to, or to the toast's line.
 */
export function useStripeHandoff() {
  const currentUser = useCurrentUser();
  const checkout = useCreateCheckout();
  const portal = useCreatePortal();
  return {
    pending: checkout.isPending || portal.isPending,
    async start(
      handoff: StripeHandoff,
      origin: string,
    ): Promise<{ url: string } | { failed: string }> {
      if (handoff.to === "checkout") {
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
            interval: handoff.interval,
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
        const email = (currentUser.data as { email?: string } | undefined)
          ?.email;
        const result = await portal.mutateAsync({
          return_url: billingReturnUrl(
            origin,
            handoff.flow === "update_card" ? "returned" : "changed",
          ),
          ...(email ? { customer_email: email } : {}),
          ...(handoff.flow ? { flow: handoff.flow } : {}),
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

/**
 * Monthly or yearly, web only. The pick shows at once; `set` resolves to the
 * toast's line when it couldn't be saved. With nothing saved yet (a chapter
 * on its way to checkout) the pick is the page's own, and checkout sends it.
 */
export function useBillingInterval(saved: BillingInterval | null) {
  const save = useSetBillingInterval();
  const [picked, setPicked] = useState<BillingInterval>("month");
  return {
    interval: save.isPending ? save.variables : (saved ?? picked),
    async set(interval: BillingInterval): Promise<string | null> {
      if (saved === null) {
        setPicked(interval);
        return null;
      }
      try {
        await save.mutateAsync(interval);
        return null;
      } catch (error) {
        return `${PLAN_BILLING_WORDS.intervalFailed}. ${errorCopy(error, PLAN_BILLING_WORDS.tryAgain)}`;
      }
    },
  };
}

/**
 * Canceling, keeping the plan, the offer and the summer off, web only. Each
 * resolves to the toast's line when it couldn't be done.
 */
export function usePlanChange() {
  const save = useChangePlan();
  return {
    /** The one on its way, so its own button waits and the others hold. */
    pending: save.isPending ? save.variables.change : null,
    async make(change: PlanChange): Promise<string | null> {
      try {
        await save.mutateAsync(change);
        return null;
      } catch (error) {
        const failed =
          change.change === "cancel"
            ? CANCEL_PLAN_WORDS.failed
            : PLAN_BILLING_WORDS.changeFailed;
        return `${failed}. ${errorCopy(error, PLAN_BILLING_WORDS.tryAgain)}`;
      }
    },
  };
}
