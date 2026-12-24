import {
  BILLING_INTERVALS,
  type BillingInterval,
  type BillingPlan,
  type BillingPortalFlow,
  type PlanCancelReason,
} from '@repo/validation';

export const BILLING_PROVIDER = 'BILLING_PROVIDER';

export interface CreateCheckoutParams {
  chapterId: string;
  /**
   * The chapter's existing Stripe customer, which the caller resolves (creating
   * one first if the chapter has none) before ever reaching this adapter.
   *
   * This is deliberately the *only* way to identify a customer here (#929).
   * `customerEmail` is only where its receipts go. Letting the adapter fall back to an
   * email is what made Stripe mint a brand-new Customer on every checkout, so a
   * chapter that already owned a subscription got a second one against a second
   * customer record, and the first was orphaned where nothing in the app could
   * see or cancel it. One field, always populated, makes that unrepresentable
   * rather than merely guarded against.
   */
  customerId: string;
  /** Set on the customer only if it has none. */
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
  /** These two pick the Price. */
  plan: BillingPlan;
  interval: BillingInterval;
}

export interface CreateCustomerParams {
  chapterId: string;
  name: string;
  /** The stored customer this Stripe account doesn't have. */
  replaces?: string;
}

export interface StartSubscriptionParams {
  chapterId: string;
  customerId: string;
  plan: BillingPlan;
  /** Stripe charges, or pauses a chapter with no card, on this date. */
  activeUntil: Date;
}

/** One credit, as Stripe is asked to give it. */
export interface FreeMonthsParams {
  /** Kept on the subscription, so asking twice gives it once. */
  creditId: string;
  until: Date;
}

export interface RestartSubscriptionParams
  extends Omit<StartSubscriptionParams, 'activeUntil'>, FreeMonthsParams {
  interval: BillingInterval;
  /** It ends on its date instead of being charged. */
  endsThen: boolean;
  /** The subscription it takes the place of. */
  replaces: string;
}

export interface CreateCustomerPortalParams {
  customerId: string;
  /** Set on the customer only if it has none. */
  customerEmail?: string;
  returnUrl: string;
  flow?: {
    kind: BillingPortalFlow;
    subscriptionId: string;
    plan: BillingPlan;
  };
}

interface BaseWebhookEvent<TType extends string, TObject> {
  id: string;
  type: TType;
  created: number;
  /**
   * The API version this payload was rendered at: the endpoint's own pin, or
   * the account default when the endpoint has none. Logged per event so the
   * live endpoint's version shows up in production logs (#3204). Null on
   * events Stripe sends without one.
   */
  api_version?: string | null;
  data: {
    object: TObject;
    /** On an `*.updated` event, the fields that changed, as they were. */
    previous_attributes?: Record<string, unknown>;
  };
}

export interface CheckoutSessionWebhookObject {
  metadata?: {
    chapter_id?: string;
  };
  subscription?: string | null;
  customer?: string | { id: string } | null;
}

/** A customer, as far as billing reads it. */
export interface CustomerWebhookObject {
  id: string;
  invoice_settings?: {
    default_payment_method?: string | { id: string } | null;
  } | null;
}

export interface SubscriptionWebhookObject {
  id: string;
  status?: string;
  // Stripe sends the customer as an id string on webhook payloads, an expanded
  // object only under explicit expansion, or null for a deleted customer —
  // normalize via customerIdFrom. Read by `findChapterBySubscription`'s
  // customer fallback (#1738).
  customer?: string | CustomerWebhookObject | null;
  default_payment_method?: string | { id: string } | null;
  /** Frapp's own notes on it (`SUBSCRIPTION_NOTES`), as text. */
  metadata?: Record<string, string> | null;
  /** The discounts its next bill takes. */
  discounts?: Array<string | { id: string }> | null;
  start_date?: number;
  trial_start?: number | null;
  // When it ends, once canceled. Stripe sets `cancel_at` for a dated end and
  // `cancel_at_period_end` for "when this period is over"; either can be the
  // one a cancel sends.
  cancel_at?: number | null;
  cancel_at_period_end?: boolean;
  /** When it did end, one canceled at once included. */
  ended_at?: number | null;
  // Since API version 2025-03-31.basil the period is on the item, not the
  // subscription (#3281). A Frapp Pro subscription has exactly one.
  items?: {
    data: Array<{
      id?: string;
      current_period_start?: number;
      current_period_end?: number;
      price?: { recurring?: { interval?: string } | null };
    }>;
  };
}

/** What a subscription says about money and dates, as `chapters` stores it. */
export interface SubscriptionTerms {
  billing_interval: BillingInterval | null;
  current_period_end: string | null;
  subscription_ends_at: string | null;
  first_charge_pending: boolean;
  summer_off_from: string | null;
  half_off_next: boolean;
  /** Left out where the subscription doesn't say. */
  card_on_file?: boolean;
  /** Left out by one that never took it: the chapter's earlier one may have. */
  half_off_at?: string;
}

/**
 * What Frapp writes on a Stripe subscription, because Stripe has no word for
 * it: when a summer off begins and when the half price month was taken, both
 * in Unix seconds, the last credit that moved its date, and the subscription
 * it was opened in place of.
 */
export const SUBSCRIPTION_NOTES = {
  summerOffFrom: 'summer_off_from',
  halfOffAt: 'half_off_at',
  lastCredit: 'last_credit',
  replaces: 'replaces',
} as const;

/**
 * Whether Stripe has a card to charge. A card saved in the portal is the
 * customer's and one saved in checkout is the subscription's, so a payload
 * that names its customer by id only can say yes and never no.
 */
function cardOnFile(
  subscription: SubscriptionWebhookObject,
): boolean | undefined {
  if (subscription.default_payment_method) return true;
  const { customer } = subscription;
  if (!customer || typeof customer === 'string') return undefined;
  return Boolean(customer.invoice_settings?.default_payment_method);
}

/**
 * The terms a Stripe subscription carries. One without its item says nothing
 * about them, so it changes nothing rather than clearing what is stored.
 *
 * Every chapter's subscription opens with no charge until a date, which Stripe
 * calls a trial (#8877). `first_charge_pending` is that opening stretch, still
 * running or paused at its end: free months given later start a new trial, so
 * theirs doesn't begin with the subscription.
 */
export function subscriptionTerms(
  subscription: SubscriptionWebhookObject,
): Partial<SubscriptionTerms> {
  const iso = (seconds: number | null | undefined) =>
    seconds ? new Date(seconds * 1000).toISOString() : null;
  const item = subscription.items?.data[0];
  if (!item) return {};
  const interval = item.price?.recurring?.interval;
  const periodEnd = iso(item.current_period_end);
  const card = cardOnFile(subscription);
  const note = (key: string) => iso(Number(subscription.metadata?.[key]));
  const halfOffAt = note(SUBSCRIPTION_NOTES.halfOffAt);
  const paidBy = BILLING_INTERVALS.find((known) => known === interval) ?? null;
  return {
    billing_interval: paidBy,
    current_period_end: periodEnd,
    subscription_ends_at:
      iso(subscription.ended_at) ??
      iso(subscription.cancel_at) ??
      (subscription.cancel_at_period_end ? periodEnd : null),
    first_charge_pending:
      (subscription.status === 'trialing' ||
        subscription.status === 'paused') &&
      subscription.trial_start === subscription.start_date,
    // A year covers every month, so one that went yearly has no summer off.
    summer_off_from:
      paidBy === 'month' ? note(SUBSCRIPTION_NOTES.summerOffFrom) : null,
    // Any other discount is somebody's work in Stripe, not this offer.
    half_off_next:
      halfOffAt !== null && (subscription.discounts?.length ?? 0) > 0,
    ...(card === undefined ? {} : { card_on_file: card }),
    ...(halfOffAt ? { half_off_at: halfOffAt } : {}),
  };
}

/** Stripe's statuses for a subscription that is over and can't come back. */
export function isEndedSubscription(status: string | undefined): boolean {
  return status === 'canceled' || status === 'incomplete_expired';
}

/**
 * The `invoice.*` webhook object, as far as the billing handler reads it.
 *
 * Since API version 2025-03-31.basil Stripe puts the subscription id at
 * `parent.subscription_details.subscription` and no longer sends a top-level
 * `subscription` (#3204). A webhook payload follows its endpoint's own
 * `api_version`, or the account default when that is null, never the SDK's
 * pinned version, so the shape here is set in the Stripe dashboard, not in
 * code. Which version each endpoint receives:
 * `frapp-internal/services/stripe.mdx`.
 */
export interface InvoiceWebhookObject {
  id?: string;
  parent?: {
    type?: string;
    subscription_details?: {
      // An id string on webhook payloads; an expanded object only under
      // explicit expansion.
      subscription?: string | { id: string } | null;
    } | null;
  } | null;
  /**
   * Pre-Basil payloads only. Kept as a read fallback on purpose: the live
   * endpoint shows 2026-08-26.dahlia, but whether that is a pin or the
   * account default isn't recorded (frapp-internal/services/stripe.mdx),
   * and reading one extra field costs nothing.
   */
  subscription?: string | { id: string } | null;
  customer?: string | { id: string } | null;
  /** Integer cents. */
  amount_paid?: number;
}

/**
 * The subscription a paid invoice belongs to, from the Basil-and-later
 * `parent.subscription_details` first, then the pre-Basil top-level field.
 * Null for an invoice no subscription generated (a one-off or quote invoice).
 */
export function invoiceSubscriptionId(
  invoice: InvoiceWebhookObject,
): string | null {
  return stripeRefId(
    invoice.parent?.subscription_details?.subscription ?? invoice.subscription,
  );
}

/**
 * Normalize a Stripe object reference: an id string on webhook payloads, an
 * expanded object only under explicit expansion, or null.
 */
function stripeRefId(
  ref: string | { id: string } | null | undefined,
): string | null {
  return typeof ref === 'string' ? ref : (ref?.id ?? null);
}

/** Normalize a Stripe `customer` reference (id, expanded object, or null). */
export function customerIdFrom(
  customer: string | { id: string } | null | undefined,
): string | null {
  return stripeRefId(customer);
}

export interface PaymentIntentLastPaymentError {
  message?: string | null;
  decline_code?: string | null;
  code?: string | null;
}

export interface PaymentIntentWebhookObject {
  id: string;
  metadata?: {
    invoice_id?: string;
    chapter_id?: string;
    user_id?: string;
  };
  // Stripe sends a charge id, an expanded charge object, or null depending on
  // payload expansion — normalize via chargeIdFromLatestCharge.
  latest_charge?: string | { id: string } | null;
  amount?: number;
  last_payment_error?: PaymentIntentLastPaymentError | null;
}

/** Normalize Stripe's `latest_charge` (id, expanded object, or null). */
export function chargeIdFromLatestCharge(
  latestCharge: string | { id: string } | null | undefined,
): string | null {
  return stripeRefId(latestCharge);
}

/** Cap so a Stripe decline string cannot blow a notification body. */
const DECLINE_REASON_MAX_LENGTH = 180;

/**
 * Member-facing decline text from a `payment_intent.payment_failed` payload.
 * Prefers Stripe's `message` (already written for the cardholder) over codes.
 */
export function declineReasonFromLastPaymentError(
  lastPaymentError: PaymentIntentLastPaymentError | null | undefined,
): string | null {
  const raw = [
    lastPaymentError?.message,
    lastPaymentError?.decline_code,
    lastPaymentError?.code,
  ]
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .find((value) => value.length > 0);
  if (!raw) return null;
  return raw.length > DECLINE_REASON_MAX_LENGTH
    ? `${raw.slice(0, DECLINE_REASON_MAX_LENGTH)}…`
    : raw;
}

export type WebhookEvent =
  | BaseWebhookEvent<'checkout.session.completed', CheckoutSessionWebhookObject>
  | BaseWebhookEvent<'customer.subscription.updated', SubscriptionWebhookObject>
  | BaseWebhookEvent<'customer.subscription.deleted', SubscriptionWebhookObject>
  | BaseWebhookEvent<'customer.updated', CustomerWebhookObject>
  | BaseWebhookEvent<'invoice.paid', InvoiceWebhookObject>
  | BaseWebhookEvent<'payment_intent.succeeded', PaymentIntentWebhookObject>
  | BaseWebhookEvent<
      'payment_intent.payment_failed',
      PaymentIntentWebhookObject
    >
  | BaseWebhookEvent<string, Record<string, unknown>>;

export interface CreatePaymentIntentParams {
  amount: number; // integer cents
  currency: string;
  metadata: {
    invoice_id: string;
    chapter_id: string;
    user_id: string;
  };
  // Provider-side dedupe: concurrent create calls with the same key return
  // the same intent instead of minting (and charging) twice.
  idempotencyKey: string;
}

export interface PaymentIntentResult {
  id: string;
  status: string;
  clientSecret: string | null;
  latestChargeId: string | null;
}

export interface IBillingProvider {
  /** Asked twice for one chapter at once, it answers with the same customer. */
  createCustomer(params: CreateCustomerParams): Promise<string>;
  /**
   * Opens a chapter's subscription with no card: nothing is charged until its
   * date, and with still no card then Stripe pauses it instead of billing.
   * Asked twice, it answers with the first one.
   */
  startSubscription(
    params: StartSubscriptionParams,
  ): Promise<SubscriptionWebhookObject>;
  /** Changes how often it pays, with no charge and the date left alone. */
  setInterval(
    subscription: SubscriptionWebhookObject,
    plan: BillingPlan,
    interval: BillingInterval,
  ): Promise<SubscriptionWebhookObject>;
  /**
   * Charges the customer's card for what the subscription owes today, starting
   * one that was paused first. A declined card leaves the bill open for the
   * next one, which is an answer and not a failure.
   */
  collect(subscriptionId: string): Promise<SubscriptionWebhookObject>;
  /** Takes half off its next month's bill, once. */
  takeHalfOff(
    subscription: SubscriptionWebhookObject,
    plan: BillingPlan,
  ): Promise<SubscriptionWebhookObject>;
  /**
   * Takes a summer off, charging nothing until `until`; or gives one up, back
   * to the date it was paid through, or charging the card `now`.
   */
  setSummerOff(
    subscription: SubscriptionWebhookObject,
    change: { from: Date; until: Date } | { giveUp: Date | 'now' },
  ): Promise<SubscriptionWebhookObject>;
  /**
   * Charges nothing until `until`, once for each credit. The half price month
   * it holds, or a cancel that waits for its date, moves along.
   */
  addFreeMonths(
    subscription: SubscriptionWebhookObject,
    params: FreeMonthsParams,
  ): Promise<SubscriptionWebhookObject>;
  /**
   * Opens a new subscription for a chapter whose own is paused, unpaid or
   * over: Stripe moves no date on one of those. Asked twice for one credit, it
   * answers with the first.
   */
  restartSubscription(
    params: RestartSubscriptionParams,
  ): Promise<SubscriptionWebhookObject>;
  /** The live subscription a restart for this credit opened, by its id. */
  findRestarted(customerId: string, creditId: string): Promise<string | null>;
  /** Ends one that was replaced, and voids what it owes. */
  retireSubscription(subscriptionId: string): Promise<void>;
  /**
   * Cancels it: at the end of what is paid for, on `paidThrough` when a summer
   * off moved that date, or at once.
   */
  cancelSubscription(
    subscription: SubscriptionWebhookObject,
    params: {
      at: 'now' | 'period_end' | { paidThrough: Date };
      reason?: PlanCancelReason;
    },
  ): Promise<SubscriptionWebhookObject>;
  /** Takes back a cancel that hasn't happened yet. */
  keepSubscription(
    subscription: SubscriptionWebhookObject,
  ): Promise<SubscriptionWebhookObject>;
  /** Voids what an ended subscription still owes, so no card pays it later. */
  voidOpenBills(subscriptionId: string): Promise<void>;
  /**
   * Makes the card a checkout saved on the subscription the customer's. Stripe
   * charges a subscription's own card first, so one left there would go on
   * being charged after the chapter changed its card in the portal.
   */
  moveCardToCustomer(
    subscription: SubscriptionWebhookObject,
  ): Promise<SubscriptionWebhookObject>;
  /**
   * Opens a checkout and closes any other the chapter left open, so two
   * officers can't both finish one.
   */
  createCheckoutSession(params: CreateCheckoutParams): Promise<string>;
  /** Whether the customer holds a subscription Stripe still bills. */
  hasLiveSubscription(customerId: string): Promise<boolean>;
  /** With its customer expanded. Null when Stripe has no such subscription. */
  getSubscription(
    subscriptionId: string,
  ): Promise<SubscriptionWebhookObject | null>;
  createCustomerPortalSession(
    params: CreateCustomerPortalParams,
  ): Promise<string>;
  createPaymentIntent(
    params: CreatePaymentIntentParams,
  ): Promise<PaymentIntentResult>;
  /** Null when the intent no longer exists at the provider (e.g. key/account
   * migration) — callers treat that as "mint a fresh one", not an outage. */
  getPaymentIntent(
    paymentIntentId: string,
  ): Promise<PaymentIntentResult | null>;
  /** Best-effort cancel so an outstanding client secret can no longer be
   * confirmed. Already-terminal intents are treated as success. */
  cancelPaymentIntent(paymentIntentId: string): Promise<void>;
  constructWebhookEvent(payload: Buffer, signature: string): WebhookEvent;
}
