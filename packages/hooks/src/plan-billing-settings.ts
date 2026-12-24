"use client";

import { useState } from "react";
import { MODULE_CATALOG } from "@repo/org-archetypes";
import { formatDay } from "@repo/formatting";
import {
  BILLING_NOTICE_TITLES,
  can,
  FOUNDING_CHAPTER_COUNT,
  FRAPP_PRO_PRICES,
  isBetaOffModule,
  isSubscriptionStatus,
  type BillingInterval,
  type BillingPortalFlow,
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
  useSetBillingInterval,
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
  pro: "Frapp Pro",
  /** The phone names no plan: Apple was told so in review. */
  proOnPhone: "Frapp",
  noSubscription: "No subscription",
  subscription: "Subscription",
  founding: (number: number) =>
    `Founding chapter, ${number} of ${FOUNDING_CHAPTER_COUNT}`,
  firstDays: "First 30 days",
  freeUntil: (day: string) => `Free until ${day}`,
  freeEnded: (day: string) => `Free period ended ${day}`,
  nothingToPay: "Nothing to pay",
  /** What a plan costs, whole dollars: "$39". */
  price: (interval: BillingInterval) =>
    `$${FRAPP_PRO_PRICES[interval].cents / 100}`,
  paid: { month: "Frapp Pro, monthly", year: "Frapp Pro, yearly" },
  charge: (price: string, day: string) => `${price} on ${day}`,
  firstChargeOn: (day: string, price: string) =>
    `First charge ${day} · ${price}`,
  /** The phone's line for a plan that goes on, with no price. */
  renews: (day: string) => `Renews ${day}`,
  ends: (day: string) => `Ends ${day}`,
  chatOnlyAfter: "Chat only after that",
  /** A declined card, and a founding chapter's days after its free ones. */
  worksUntil: (day: string) => `Everything works until ${day}`,
  cardFailed: BILLING_NOTICE_TITLES.card_failed,
  chatOnlySince: (day: string | null) =>
    day ? `Chat only since ${day}` : "Chat only",
  everythingSaved: "Everything is saved",
  addCard: "Add card",
  goYearly: "Go yearly",
  change: "Change",
  keepPlan: "Keep plan",
  firstCharge: "First charge",
  firstChargeValue: (day: string, price: string) => `${day} · ${price}`,
  today: "Today",
  pay: "Pay",
  payChoice: {
    month: "Monthly",
    year: `Yearly, $${FRAPP_PRO_PRICES.year.cents / 100}`,
  },
  receipts: "Receipts",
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

/** What the chapter's subscription says, off `/v1/billing/status`. */
export type PlanTerms = {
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
};

/** Whether the chapter is chat only and since when, off its own record. */
export type ChatOnly = { chatOnly: boolean; since: string | null };

const NOT_CHAT_ONLY: ChatOnly = { chatOnly: false, since: null };

/**
 * How the plan reads (#8877): that the chapter is chat only, what it owes and
 * how long everything works, the day a canceled plan ends, the days it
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
): { name: string; meta: string } | null {
  if (chatOnly) {
    return {
      name: PLAN_BILLING_WORDS.chatOnlySince(formatDay(since, now)),
      meta: PLAN_BILLING_WORDS.everythingSaved,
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
      meta: PLAN_BILLING_WORDS.worksUntil(until),
    };
  }
  if (status !== "active") return null;

  const ends = formatDay(terms.ends_on, now);
  if (ends) {
    return {
      name: PLAN_BILLING_WORDS.ends(ends),
      meta: PLAN_BILLING_WORDS.chatOnlyAfter,
    };
  }

  const interval = terms.billing_interval ?? "month";
  const price = PLAN_BILLING_WORDS.price(interval);
  const next = formatDay(terms.next_charge_on, now);
  if (pending && last) {
    return {
      name:
        terms.billing_start === "founding" && terms.founding_number
          ? PLAN_BILLING_WORDS.founding(terms.founding_number)
          : PLAN_BILLING_WORDS.firstDays,
      meta:
        priced && terms.card_on_file && next
          ? PLAN_BILLING_WORDS.firstChargeOn(next, price)
          : PLAN_BILLING_WORDS.freeUntil(last),
    };
  }

  if (!terms.subscription_id) {
    return {
      name: PLAN_BILLING_WORDS.pro,
      meta: PLAN_BILLING_WORDS.nothingToPay,
    };
  }
  if (!next) return null;
  return priced
    ? {
        name: PLAN_BILLING_WORDS.paid[interval],
        meta: PLAN_BILLING_WORDS.charge(price, next),
      }
    : {
        name: PLAN_BILLING_WORDS.proOnPhone,
        meta: PLAN_BILLING_WORDS.renews(next),
      };
}

/** Where in Stripe a press goes: its checkout, or its portal on one task. */
export type StripeHandoff =
  | { to: "checkout"; interval: BillingInterval }
  | { to: "portal"; flow?: BillingPortalFlow };

export type PlanAction = {
  /** Checkout asks how to pay first, so the page adds the interval. */
  to: { to: "checkout" } | Extract<StripeHandoff, { to: "portal" }>;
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
  if (terms.ends_on) return portal(PLAN_BILLING_WORDS.keepPlan);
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
    PLAN_BILLING_WORDS.price(interval),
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
        subscription_status?: unknown;
        chat_only?: boolean;
        chat_only_since?: string | null;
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
    name: lines?.name ?? planName(status),
    meta: lines?.meta ?? subscriptionStatusLabel(shownStatus),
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
    /** Nothing to cancel until there is a card to charge. */
    canCancel:
      (status === "active" || status === "past_due") &&
      Boolean(terms?.subscription_id && !terms.ends_on && terms.card_on_file),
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
