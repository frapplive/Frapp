"use client";

import { MODULE_CATALOG } from "@repo/org-archetypes";
import { formatDay } from "@repo/formatting";
import {
  STATUS_LABELS,
  can,
  isBetaOffModule,
  isSubscriptionStatus,
  statusLabel,
  type StatusSymbolName,
  type SubscriptionStatus,
} from "@repo/validation";
import { memberFallbackLabel, memberLabel } from "./display-names";
import { errorCopy } from "./error-copy";
import { MODULE_HOMES } from "./settings-search";
import {
  useBillingStatus,
  useCreateCheckout,
  useCreatePortal,
} from "./use-billing";
import { useCurrentChapter } from "./use-chapters";
import {
  useInvoices,
  useOverdueInvoices,
  useTransitionInvoiceStatus,
} from "./use-invoices";
import { useMembers } from "./use-members";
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
 * and the same words; dues stays beta-off, so the invoices row and its list
 * stay away while it is. The phone is read-only: it shows the plan, its
 * status and the chapter's invoices, and never a checkout, payment, upgrade
 * or Stripe portal control (paying outside the App Store is the owner's
 * call), only a row saying the plan is managed on the web.
 */

/** Where a chapter writes to change a plan Frapp set, or to close for good. */
export const FRAPP_TEAM_EMAIL = "team@frapp.live";

/**
 * Today's Plan and billing (#3827). Stripe's returns still land here, so the
 * request each Stripe call sends is the one today's page sends: the page
 * there runs the wait for Stripe's webhook (#860).
 */
export const BILLING_SETTINGS_PATH = "/settings?tab=billing";

/** Today's member invoices page, for what the new list doesn't do yet. */
export const BILLING_INVOICES_PATH = `${BILLING_SETTINGS_PATH}&page=invoices`;

/** Stripe's way back: Checkout's success and cancel URLs, the Portal's return. */
export function billingReturnUrl(
  origin: string,
  checkout: "success" | "cancelled" | "returned",
): string {
  return `${origin}${BILLING_SETTINGS_PATH}&checkout=${checkout}`;
}

export const PLAN_BILLING_WORDS = {
  title: "Plan and billing",
  /** For a viewer without `billing:view`, in place of the plan's reads. */
  cantOpen: "Your role can't open the chapter's plan and billing.",
  loading: "Loading the plan",
  loadFailed: "The plan didn't load",
  pro: "Pro",
  noSubscription: "No subscription",
  subscription: "Subscription",
  pastDueSince: (day: string) => `Past due since ${day}`,
  complimentary: "Turned on by Frapp. No card on file and nothing to pay.",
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
  invoices: "Member invoices",
  openInvoices: (count: number) =>
    count === 0 ? "None open" : `${count} open`,
  cancelTitle: "Cancel or close",
  nothingToCancel: "There is no subscription to cancel.",
  cancelInStripe: (action: string) =>
    `To cancel, open ${action} above. Stripe asks you to confirm before anything changes.`,
  frappTurnedOn:
    "Frapp turned this plan on, so there is nothing to cancel in Stripe. To change it, write to",
  closeBefore: "To close the chapter for good, write to",
  closeAfter: "Its history is kept, locked for editing.",
  /** The phone's one row in place of every Stripe control. */
  manageOnWeb: "Manage on the web",
  manageOnWebMeta: "Plan changes are made on the web dashboard.",
} as const;

export const PLAN_MATRIX_WORDS = {
  module: "Module",
  free: "Free",
  pro: "Pro",
  yours: "yours",
  included: (column: string) => `Included in ${column}`,
  notIncluded: (column: string) => `Not included in ${column}`,
} as const;

export const INVOICE_LIST_WORDS = {
  loading: "Loading invoices",
  loadFailed: "Couldn't load invoices",
  search: "Search invoice or member",
  searchLabel: "Search invoices or members",
  counts: (open: number, overdue: number | null, paid: number) =>
    `${open} open · ${overdue === null ? "overdue unknown" : `${overdue} overdue`} · ${paid} paid`,
  overdueUnknown: "Overdue status is unavailable right now",
  overdueFailed:
    "Couldn't load the overdue list. Overdue badges and the Overdue filter are unavailable until it recovers.",
  overdueCount: (count: number) =>
    `${count} invoice${count === 1 ? "" : "s"} past due. Members receive an overdue notification automatically.`,
  empty: "No invoices yet.",
  emptyMember: "You have no invoices.",
  noMatches: "No invoices match these filters.",
  clearFilters: "Clear filters",
  due: (day: string) => `Due ${day}`,
  send: "Send",
  markPaid: "Mark paid",
  void: "Void",
  updated: "Invoice updated",
  updatedLine: (title: string, next: string) => `${title} → ${next}.`,
  updateFailed: "Couldn't update invoice",
  updateFailedFallback: "The status didn't change. Try again in a moment.",
  /** Create, Pay and Export stay on today's page for now. */
  more: "Create, pay or export invoices",
  moreMeta: "On today's billing page",
} as const;

/** The plan the chapter is on: Pro only while it holds the subscription. */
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

/** The meta line under the plan: only facts that exist. */
export function planMeta(input: {
  status: SubscriptionStatus | null;
  pastDueSince: string | null;
  complimentary: boolean;
}): string | null {
  const parts: string[] = [];
  const lapsedOn =
    input.status === "past_due" && input.pastDueSince
      ? formatDay(input.pastDueSince)
      : null;
  if (lapsedOn) parts.push(PLAN_BILLING_WORDS.pastDueSince(lapsedOn));
  if (input.complimentary) parts.push(PLAN_BILLING_WORDS.complimentary);
  return parts.length ? parts.join(" · ") : null;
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
 * checkout, active to the Portal unless Frapp turned it on by hand (the
 * Portal refuses a chapter with no customer). An unresolved status gets
 * none: it is most likely a paying chapter behind a slow read.
 */
export function planAction(
  status: SubscriptionStatus | null,
  complimentary: boolean,
): PlanAction | null {
  if (status === null) return null;
  if (status === "active") {
    return complimentary
      ? null
      : {
          kind: "portal",
          label: PLAN_BILLING_WORDS.manage,
          main: false,
          ask: null,
        };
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
 * guesses; `none` where the read failed and says nothing about a customer.
 */
export type CancelLine =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "nothing" }
  | { kind: "stripe"; line: string }
  | { kind: "frapp" };

export function cancelLine(input: {
  status: SubscriptionStatus | null;
  customerId: string | null | undefined;
  billingRead: "pending" | "paused" | "success" | "error";
}): CancelLine {
  const { status, customerId, billingRead } = input;
  if (status === "incomplete" || status === "canceled")
    return { kind: "nothing" };
  if (billingRead === "pending") return { kind: "loading" };
  if (customerId) {
    return {
      kind: "stripe",
      line: PLAN_BILLING_WORDS.cancelInStripe(
        status === "past_due"
          ? PLAN_BILLING_WORDS.updatePayment
          : PLAN_BILLING_WORDS.manage,
      ),
    };
  }
  return billingRead === "success" ? { kind: "frapp" } : { kind: "none" };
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
 * zones, meetings, documents, backwork, reports, recruitment, dues, polls);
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

/** An amount in cents, as dollars: "$150.00". */
export function formatInvoiceAmount(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export type InvoiceStatus = "DRAFT" | "OPEN" | "PAID" | "VOID";

export type BillingInvoice = {
  id: string;
  user_id: string;
  title: string;
  description?: string | null;
  amount: number;
  status: InvoiceStatus;
  due_date: string;
  created_at?: string;
};

/** An invoice's status as a symbol: paid is done, open waits, draft and void are quiet. */
export function invoiceStatusSymbol(status: InvoiceStatus): StatusSymbolName {
  if (status === "PAID") return "done";
  if (status === "OPEN") return "waiting";
  return "excused";
}

export const INVOICE_FILTERS = [
  "all",
  "draft",
  "open",
  "overdue",
  "paid",
  "void",
] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

export const INVOICE_FILTER_WORDS: Readonly<Record<InvoiceFilter, string>> = {
  all: "All",
  draft: STATUS_LABELS.invoice.DRAFT,
  open: STATUS_LABELS.invoice.OPEN,
  overdue: STATUS_LABELS.invoice.OVERDUE,
  paid: STATUS_LABELS.invoice.PAID,
  void: STATUS_LABELS.invoice.VOID,
};

/** The list's rows for a search and a filter, newest first (today's list). */
export function filterInvoices(
  invoices: readonly BillingInvoice[],
  input: {
    search: string;
    filter: InvoiceFilter;
    overdueIds: ReadonlySet<string>;
    nameOf: (userId: string) => string;
  },
): BillingInvoice[] {
  const query = input.search.trim().toLowerCase();
  return invoices
    .filter((invoice) => {
      const status = invoice.status.toLowerCase();
      if (input.filter === "overdue") {
        if (!input.overdueIds.has(invoice.id)) return false;
      } else if (input.filter !== "all" && status !== input.filter) {
        return false;
      }
      if (!query) return true;
      return (
        invoice.title.toLowerCase().includes(query) ||
        status.includes(query) ||
        input.nameOf(invoice.user_id).toLowerCase().includes(query)
      );
    })
    .sort((a, b) => ((a.created_at ?? "") < (b.created_at ?? "") ? 1 : -1));
}

/** A row's meta line: the member (for an officer), the due day, the description. */
export function invoiceMeta(
  invoice: BillingInvoice,
  memberName: string | null,
): string {
  const due = formatDay(invoice.due_date);
  return [
    memberName,
    due ? INVOICE_LIST_WORDS.due(due) : null,
    invoice.description || null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function invoiceStatusWord(status: InvoiceStatus): string {
  return statusLabel("invoice", status);
}

const asList = <T>(value: unknown): T[] =>
  Array.isArray(value) ? (value as T[]) : [];

type BillingStatusRead = {
  subscription_status?: string;
  stripe_customer_id?: string | null;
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
 * is said only to a viewer who holds that.
 */
export function usePlanBilling(isOffline: boolean) {
  const chapter = useCurrentChapter();
  const billing = useBillingStatus();
  const permissionsRead = useMyPermissions();
  const permissions = Array.isArray(permissionsRead.data?.permissions)
    ? permissionsRead.data.permissions
    : [];
  const duesOn = !isBetaOffModule("dues");
  const invoicesRead = useInvoices(undefined, { enabled: duesOn });

  const data = chapter.data as
    | { subscription_status?: unknown; past_due_since?: string | null }
    | undefined;
  const status = isSubscriptionStatus(data?.subscription_status)
    ? data.subscription_status
    : null;
  const pastDueSince = data?.past_due_since ?? null;
  const billingData = billing.data as BillingStatusRead | undefined;
  const shownStatus = status ?? billingData?.subscription_status ?? null;
  const complimentary =
    status === "active" && billing.isSuccess && !billingData?.stripe_customer_id;
  const billingPaused = billing.isPending && billing.fetchStatus === "paused";
  const chapterPending = chapter.isPending && chapter.fetchStatus !== "idle";

  const openInvoices =
    duesOn && invoicesRead.isSuccess
      ? asList<{ status?: string }>(invoicesRead.data).filter(
          (invoice) => invoice.status === "OPEN",
        ).length
      : null;

  return {
    status,
    shownStatus,
    pastDueSince,
    complimentary,
    onPaidPlan: status === "active" || status === "past_due",
    /** Neither read has answered: the plan holds its shape. */
    loading: chapterPending && billing.isPending && !billingPaused,
    /** Both reads failed with nothing to show. */
    failed:
      chapter.isError && !data && !billing.isSuccess && !billingPaused,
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
    name: planName(status),
    meta: planMeta({ status, pastDueSince, complimentary }),
    action: planAction(status, complimentary),
    cancel: cancelLine({
      status,
      customerId: billingData?.stripe_customer_id,
      billingRead: billing.isSuccess
        ? "success"
        : billing.isError
          ? "error"
          : billingPaused
            ? "paused"
            : "pending",
    }),
    duesOn,
    openInvoices,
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

/**
 * The member invoices list's reads: the chapter's invoices (`billing:view`
 * gets them all), the server's overdue list (grace-aware, so never derived
 * here), and member names for an officer (`members:view` is asked only of
 * one who holds `billing:manage`, as today).
 */
export function useBillingInvoices() {
  const permissionsRead = useMyPermissions();
  const permissions = Array.isArray(permissionsRead.data?.permissions)
    ? permissionsRead.data.permissions
    : [];
  const canManage = can("billing:manage", permissions);
  const invoicesRead = useInvoices();
  const overdueRead = useOverdueInvoices();
  const members = useMembers({ enabled: canManage });
  const transition = useTransitionInvoiceStatus();

  const invoices = asList<BillingInvoice>(invoicesRead.data);
  const overdue = asList<{ id: string }>(overdueRead.data);
  const overdueIds = new Set(overdue.map((invoice) => invoice.id));
  const overduePaused =
    overdueRead.isPending && overdueRead.fetchStatus === "paused";
  const overdueUnknown =
    overdueRead.isError || overduePaused || overdueRead.isPending;
  const names = new Map<string, string>();
  for (const member of asList<{ user_id?: string; display_name?: unknown }>(
    members.data,
  )) {
    if (member.user_id)
      names.set(
        String(member.user_id),
        memberLabel(member.display_name, member.user_id),
      );
  }
  const nameOf = (userId: string) =>
    names.get(userId) ?? memberFallbackLabel(userId);

  return {
    canManage,
    status: invoicesRead.isSuccess
      ? ("ready" as const)
      : invoicesRead.isError
        ? ("error" as const)
        : ("loading" as const),
    error: invoicesRead.error,
    retry: () => void invoicesRead.refetch(),
    retrying: invoicesRead.isFetching,
    invoices,
    overdueIds,
    /** `null` while overdue isn't known, so no count asserts zero. */
    overdueCount: overdueUnknown
      ? null
      : invoices.filter((invoice) => overdueIds.has(invoice.id)).length,
    overdueFailed: overdueRead.isError || overduePaused,
    overdueTotal: overdue.length,
    openCount: invoices.filter((invoice) => invoice.status === "OPEN").length,
    paidCount: invoices.filter((invoice) => invoice.status === "PAID").length,
    nameOf,
    transitioningId: transition.isPending
      ? transition.variables?.id
      : undefined,
    /** Today's request: `POST /v1/invoices/:id/status` with the next status. */
    async move(
      invoice: BillingInvoice,
      next: "OPEN" | "PAID" | "VOID",
    ): Promise<string> {
      try {
        await transition.mutateAsync({ id: invoice.id, body: { status: next } });
        return `${INVOICE_LIST_WORDS.updated}. ${INVOICE_LIST_WORDS.updatedLine(invoice.title, next)}`;
      } catch (error) {
        throw new Error(
          `${INVOICE_LIST_WORDS.updateFailed}. ${errorCopy(error, INVOICE_LIST_WORDS.updateFailedFallback)}`,
        );
      }
    },
  };
}
