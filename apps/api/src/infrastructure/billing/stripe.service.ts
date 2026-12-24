import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import {
  BILLING_PLANS,
  CARD_DECLINED_MESSAGE,
  halfOffMonthCents,
  type BillingInterval,
  type BillingPlan,
  type PlanCancelReason,
} from '@repo/validation';
import { createStripeClient } from './stripe-client';
import {
  chargeIdFromLatestCharge,
  customerIdFrom,
  isEndedSubscription,
  SUBSCRIPTION_NOTES,
  type IBillingProvider,
  type CreateCheckoutParams,
  type CreateCustomerParams,
  type CreateCustomerPortalParams,
  type CreatePaymentIntentParams,
  type FreeMonthsParams,
  type RestartSubscriptionParams,
  type StartSubscriptionParams,
  type PaymentIntentResult,
  type SubscriptionWebhookObject,
  type WebhookEvent,
} from '#domain/adapters/billing.interface';
import { InvalidInputError } from '#domain/errors/domain-error';

/** Whether a subscription is one a chapter still has, paid for or not yet. */
function isLive(status: string): boolean {
  return status !== 'incomplete' && !isEndedSubscription(status);
}

/**
 * The half price month, as Stripe holds it. An amount and not a percent, so a
 * chapter that then goes yearly saves half a month and not half a year.
 */
const HALF_OFF_COUPONS = {
  pro: 'frapp_half_off_month',
  council: 'frapp_council_half_off_month',
} as const satisfies Record<BillingPlan, string>;

/** Stripe's words for why, which its own reports group by. */
const CANCEL_FEEDBACK = {
  too_expensive: 'too_expensive',
  not_using: 'unused',
  missing_something: 'missing_features',
  switching: 'switched_service',
} as const satisfies Record<
  PlanCancelReason,
  Stripe.SubscriptionUpdateParams.CancellationDetails['feedback']
>;

const seconds = (at: Date) => Math.floor(at.getTime() / 1000);

function isMissing(error: unknown): boolean {
  return (
    error instanceof Stripe.errors.StripeInvalidRequestError &&
    error.code === 'resource_missing'
  );
}

@Injectable()
export class StripeBillingService implements IBillingProvider {
  private readonly logger = new Logger(StripeBillingService.name);
  private readonly stripe: Stripe;
  private readonly webhookSecret: string;

  constructor(private readonly config: ConfigService) {
    const secretKey = config.getOrThrow<string>('STRIPE_SECRET_KEY');
    this.webhookSecret = config.getOrThrow<string>('STRIPE_WEBHOOK_SECRET');
    this.stripe = createStripeClient(secretKey);
  }

  async createCustomer({
    chapterId,
    name,
    replaces,
  }: CreateCustomerParams): Promise<string> {
    const customer = await this.stripe.customers.create(
      { name, metadata: { chapter_id: chapterId } },
      // The sweep and a press, or two presses, can make one at once.
      {
        idempotencyKey: ['chapter-customer', chapterId, replaces]
          .filter(Boolean)
          .join('-'),
      },
    );
    return customer.id;
  }

  /** Where Stripe sends receipts, for a customer that has no email yet. */
  private async setEmailIfNone(
    customerId: string,
    email: string,
  ): Promise<void> {
    const customer = await this.stripe.customers.retrieve(customerId);
    if (customer.deleted || customer.email) return;
    await this.stripe.customers.update(customerId, { email });
  }

  async startSubscription(
    params: StartSubscriptionParams,
  ): Promise<SubscriptionWebhookObject> {
    const { data } = await this.stripe.subscriptions.list({
      customer: params.customerId,
      limit: 100,
    });
    const open = data.find(({ status }) => isLive(status));
    if (open) return this.withCustomer(open.id);
    const price = await this.price(params.plan, 'month');
    return this.stripe.subscriptions.create(
      {
        customer: params.customerId,
        items: [{ price: price.id }],
        // Stripe's name for "charge nothing before this date".
        trial_end: Math.floor(params.activeUntil.getTime() / 1000),
        trial_settings: { end_behavior: { missing_payment_method: 'pause' } },
        metadata: { chapter_id: params.chapterId },
        expand: ['customer'],
      },
      // Two replicas can start the same chapter at once.
      { idempotencyKey: `start-subscription-${params.customerId}` },
    );
  }

  async setInterval(
    subscription: SubscriptionWebhookObject,
    plan: BillingPlan,
    interval: BillingInterval,
  ): Promise<SubscriptionWebhookObject> {
    const price = await this.price(plan, interval);
    return this.stripe.subscriptions.update(subscription.id, {
      items: [{ id: subscription.items?.data[0]?.id, price: price.id }],
      // Stripe refuses this setting on a paused subscription, which has
      // nothing to prorate anyway.
      ...(subscription.status === 'paused'
        ? {}
        : { proration_behavior: 'none' }),
      expand: ['customer'],
    });
  }

  async collect(subscriptionId: string): Promise<SubscriptionWebhookObject> {
    let invoice = await this.openInvoice(subscriptionId);
    if (!invoice) {
      const current = await this.withCustomer(subscriptionId);
      if (current.status !== 'paused') return current;
      await this.stripe.subscriptions.resume(subscriptionId);
      invoice = await this.openInvoice(subscriptionId);
    }
    if (invoice?.id) {
      try {
        await this.stripe.invoices.pay(invoice.id);
      } catch (error) {
        if (!(error instanceof Stripe.errors.StripeCardError)) throw error;
        this.logger.warn(
          `Subscription ${subscriptionId} still owes its last bill: the card was declined (${error.code})`,
        );
      }
    }
    return this.withCustomer(subscriptionId);
  }

  async takeHalfOff(
    { id, discounts }: SubscriptionWebhookObject,
    plan: BillingPlan,
  ): Promise<SubscriptionWebhookObject> {
    await this.ensureHalfOffCoupon(plan);
    return this.stripe.subscriptions.update(id, {
      // This list replaces the one it has, and somebody may have given it
      // another discount in Stripe.
      discounts: [
        ...(discounts ?? []).map((given) => ({
          discount: typeof given === 'string' ? given : given.id,
        })),
        { coupon: HALF_OFF_COUPONS[plan] },
      ],
      metadata: { [SUBSCRIPTION_NOTES.halfOffAt]: seconds(new Date()) },
      expand: ['customer'],
    });
  }

  private async ensureHalfOffCoupon(plan: BillingPlan): Promise<void> {
    const id = HALF_OFF_COUPONS[plan];
    try {
      await this.stripe.coupons.retrieve(id);
    } catch (error) {
      if (!isMissing(error)) throw error;
      await this.stripe.coupons.create(
        {
          id,
          name: 'Half off one month',
          amount_off: halfOffMonthCents(plan),
          currency: 'usd',
          duration: 'once',
        },
        // Two officers can be the first at once.
        { idempotencyKey: id },
      );
    }
  }

  async setSummerOff(
    { id }: SubscriptionWebhookObject,
    change: { from: Date; until: Date } | { giveUp: Date | 'now' },
  ): Promise<SubscriptionWebhookObject> {
    const [next, note] =
      'from' in change
        ? [change.until, seconds(change.from)]
        : [change.giveUp, ''];
    try {
      return await this.stripe.subscriptions.update(id, {
        // Stripe's name for "charge nothing before this date".
        trial_end: next === 'now' ? next : seconds(next),
        proration_behavior: 'none',
        metadata: { [SUBSCRIPTION_NOTES.summerOffFrom]: note },
        // A declined card changes nothing, so the summer off goes on and the
        // chapter owes nothing.
        ...(next === 'now'
          ? { payment_behavior: 'error_if_incomplete' as const }
          : {}),
        expand: ['customer'],
      });
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeCardError)) throw error;
      throw new InvalidInputError(CARD_DECLINED_MESSAGE);
    }
  }

  async addFreeMonths(
    subscription: SubscriptionWebhookObject,
    { creditId, until }: FreeMonthsParams,
  ): Promise<SubscriptionWebhookObject> {
    if (subscription.metadata?.[SUBSCRIPTION_NOTES.lastCredit] === creditId) {
      return subscription;
    }
    const { id, cancel_at, cancel_at_period_end } = subscription;
    return this.stripe.subscriptions.update(id, {
      // Stripe's name for "charge nothing before this date".
      trial_end: seconds(until),
      proration_behavior: 'none',
      // One canceled for the end of its period moves by itself.
      ...(cancel_at && !cancel_at_period_end
        ? { cancel_at: seconds(until) }
        : {}),
      metadata: {
        [SUBSCRIPTION_NOTES.lastCredit]: creditId,
        [SUBSCRIPTION_NOTES.replaces]: '',
      },
      expand: ['customer'],
    });
  }

  async findRestarted(
    customerId: string,
    creditId: string,
  ): Promise<string | null> {
    const { data } = await this.stripe.subscriptions.list({
      customer: customerId,
      limit: 100,
    });
    const opened = data.find(
      ({ status, metadata }) =>
        isLive(status) && metadata[SUBSCRIPTION_NOTES.lastCredit] === creditId,
    );
    return opened?.id ?? null;
  }

  async restartSubscription({
    chapterId,
    customerId,
    plan,
    interval,
    creditId,
    until,
    endsThen,
    replaces,
  }: RestartSubscriptionParams): Promise<SubscriptionWebhookObject> {
    // Found by its note and not by an idempotency key: the date moves with
    // each try, and Stripe refuses a key that comes back with another date.
    const opened = await this.findRestarted(customerId, creditId);
    if (opened) return this.withCustomer(opened);
    // One an officer left open would start a second plan beside this one.
    await this.closeOpenCheckouts(customerId);
    const price = await this.price(plan, interval);
    return this.stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: price.id }],
      trial_end: seconds(until),
      trial_settings: { end_behavior: { missing_payment_method: 'pause' } },
      cancel_at_period_end: endsThen,
      metadata: {
        chapter_id: chapterId,
        [SUBSCRIPTION_NOTES.lastCredit]: creditId,
        [SUBSCRIPTION_NOTES.replaces]: replaces,
      },
      expand: ['customer'],
    });
  }

  async retireSubscription(subscriptionId: string): Promise<void> {
    const { status } = await this.stripe.subscriptions.retrieve(subscriptionId);
    if (!isEndedSubscription(status)) {
      await this.stripe.subscriptions.cancel(subscriptionId);
    }
    await this.voidOpenBills(subscriptionId);
  }

  async cancelSubscription(
    { id }: SubscriptionWebhookObject,
    {
      at,
      reason,
    }: {
      at: 'now' | 'period_end' | { paidThrough: Date };
      reason?: PlanCancelReason;
    },
  ): Promise<SubscriptionWebhookObject> {
    const cancellation_details = reason
      ? { feedback: CANCEL_FEEDBACK[reason] }
      : undefined;
    if (at === 'now') {
      return this.stripe.subscriptions.cancel(id, {
        cancellation_details,
        expand: ['customer'],
      });
    }
    return this.stripe.subscriptions.update(id, {
      cancel_at_period_end: true,
      cancellation_details,
      ...(at === 'period_end'
        ? {}
        : {
            trial_end: seconds(at.paidThrough),
            proration_behavior: 'none',
            metadata: { [SUBSCRIPTION_NOTES.summerOffFrom]: '' },
          }),
      expand: ['customer'],
    });
  }

  async keepSubscription({
    id,
    cancel_at_period_end,
  }: SubscriptionWebhookObject): Promise<SubscriptionWebhookObject> {
    return this.stripe.subscriptions.update(id, {
      ...(cancel_at_period_end
        ? { cancel_at_period_end: false }
        : { cancel_at: '' }),
      expand: ['customer'],
    });
  }

  async voidOpenBills(subscriptionId: string): Promise<void> {
    const { data } = await this.stripe.invoices.list({
      subscription: subscriptionId,
      status: 'open',
      limit: 100,
    });
    for (const { id } of data) {
      if (id) await this.stripe.invoices.voidInvoice(id);
    }
  }

  async moveCardToCustomer(
    subscription: SubscriptionWebhookObject,
  ): Promise<SubscriptionWebhookObject> {
    const card = subscription.default_payment_method;
    const customer = customerIdFrom(subscription.customer);
    if (!card || !customer) return subscription;
    await this.stripe.customers.update(customer, {
      invoice_settings: {
        default_payment_method: typeof card === 'string' ? card : card.id,
      },
    });
    return this.stripe.subscriptions.update(subscription.id, {
      default_payment_method: '',
      expand: ['customer'],
    });
  }

  /** The newest bill still owed. */
  private async openInvoice(
    subscription: string,
  ): Promise<Stripe.Invoice | undefined> {
    const { data } = await this.stripe.invoices.list({
      subscription,
      status: 'open',
      limit: 1,
    });
    return data[0];
  }

  private withCustomer(subscriptionId: string): Promise<Stripe.Subscription> {
    return this.stripe.subscriptions.retrieve(subscriptionId, {
      expand: ['customer'],
    });
  }

  async createCheckoutSession(params: CreateCheckoutParams): Promise<string> {
    const price = await this.price(params.plan, params.interval);
    await this.setEmailIfNone(params.customerId, params.customerEmail);
    await this.closeOpenCheckouts(params.customerId);
    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      // The chapter's own customer, never `customer_email` (#929). Stripe mints
      // a fresh Customer for an email it is given, so passing one here meant a
      // repeat checkout could not be recognised as the same chapter — the
      // second subscription landed on a second customer and the first was
      // orphaned.
      customer: params.customerId,
      line_items: [{ price: price.id, quantity: 1 }],
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      metadata: { chapter_id: params.chapterId },
    });
    return session.url!;
  }

  /** The active Price the app sells this at, by its lookup key. */
  private async price(
    plan: BillingPlan,
    interval: BillingInterval,
  ): Promise<Stripe.Price> {
    const { lookupKey } = BILLING_PLANS[plan].prices[interval];
    const { data } = await this.stripe.prices.list({
      lookup_keys: [lookupKey],
      active: true,
    });
    if (!data[0]) {
      throw new Error(`Stripe has no active Price for ${lookupKey}`);
    }
    return data[0];
  }

  /**
   * One that was just paid can't be closed: Stripe refuses, and so does this,
   * because opening another would bill the chapter twice.
   */
  private async closeOpenCheckouts(customerId: string): Promise<void> {
    const { data } = await this.stripe.checkout.sessions.list({
      customer: customerId,
      status: 'open',
      limit: 100,
    });
    for (const session of data) {
      await this.stripe.checkout.sessions.expire(session.id);
    }
  }

  async hasLiveSubscription(customerId: string): Promise<boolean> {
    // Without a status Stripe leaves out only the canceled ones.
    const { data } = await this.stripe.subscriptions.list({
      customer: customerId,
      limit: 100,
    });
    return data.some(({ status }) => isLive(status));
  }

  async getSubscription(
    subscriptionId: string,
  ): Promise<SubscriptionWebhookObject | null> {
    try {
      return await this.withCustomer(subscriptionId);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async createCustomerPortalSession(
    params: CreateCustomerPortalParams,
  ): Promise<string> {
    if (params.customerEmail) {
      await this.setEmailIfNone(params.customerId, params.customerEmail);
    }
    const session = await this.stripe.billingPortal.sessions.create({
      customer: params.customerId,
      return_url: params.returnUrl,
      ...(params.flow
        ? {
            flow_data: {
              ...(await this.portalFlow(params.flow)),
              after_completion: {
                type: 'redirect',
                redirect: { return_url: params.returnUrl },
              },
            },
          }
        : {}),
    });
    return session.url;
  }

  private async portalFlow({
    kind,
    subscriptionId: subscription,
    plan,
  }: NonNullable<CreateCustomerPortalParams['flow']>): Promise<
    Pick<
      Stripe.BillingPortal.SessionCreateParams.FlowData,
      'type' | 'subscription_cancel' | 'subscription_update_confirm'
    >
  > {
    if (kind === 'update_card') return { type: 'payment_method_update' };
    if (kind === 'cancel') {
      return {
        type: 'subscription_cancel',
        subscription_cancel: { subscription },
      };
    }
    const [current, yearly] = await Promise.all([
      this.stripe.subscriptions.retrieve(subscription),
      this.price(plan, 'year'),
    ]);
    return {
      type: 'subscription_update_confirm',
      subscription_update_confirm: {
        subscription,
        items: [
          { id: current.items.data[0].id, price: yearly.id, quantity: 1 },
        ],
      },
    };
  }

  async createPaymentIntent(
    params: CreatePaymentIntentParams,
  ): Promise<PaymentIntentResult> {
    const intent = await this.stripe.paymentIntents.create(
      {
        amount: params.amount,
        currency: params.currency,
        metadata: params.metadata,
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: params.idempotencyKey },
    );
    return this.toPaymentIntentResult(intent);
  }

  async getPaymentIntent(
    paymentIntentId: string,
  ): Promise<PaymentIntentResult | null> {
    try {
      const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
      return this.toPaymentIntentResult(intent);
    } catch (error) {
      // A permanently unknown id (key/account migration, restored data) is a
      // "mint a fresh intent" signal, not an outage — surface it as null so
      // callers don't loop on a misleading 503.
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async cancelPaymentIntent(paymentIntentId: string): Promise<void> {
    try {
      await this.stripe.paymentIntents.cancel(paymentIntentId);
    } catch (error) {
      // Already succeeded/canceled, or unknown to this account — nothing left
      // to cancel, so don't fail the caller's transition. Still surface it:
      // `payment_intent_unexpected_state` also covers an intent that is
      // `processing`, i.e. money in flight against an invoice being closed —
      // silence there would hide a real reconciliation case.
      if (error instanceof Stripe.errors.StripeInvalidRequestError) {
        if (error.code === 'resource_missing') {
          // The account has no such intent (e.g. an id stored under an old
          // key) — there is provably no money in flight, so don't dilute the
          // reconciliation signal below.
          this.logger.debug(
            `PaymentIntent ${paymentIntentId} not found while canceling; nothing to cancel`,
          );
          return;
        }
        this.logger.warn(
          `PaymentIntent ${paymentIntentId} could not be canceled (${error.code ?? 'unknown code'}): ${error.message} — if it was mid-payment, the charge may still settle`,
        );
        return;
      }
      throw error;
    }
  }

  private toPaymentIntentResult(
    intent: Stripe.PaymentIntent,
  ): PaymentIntentResult {
    return {
      id: intent.id,
      status: intent.status,
      clientSecret: intent.client_secret,
      latestChargeId: chargeIdFromLatestCharge(intent.latest_charge),
    };
  }

  constructWebhookEvent(payload: Buffer, signature: string): WebhookEvent {
    const event = this.stripe.webhooks.constructEvent(
      payload,
      signature,
      this.webhookSecret,
    );

    return {
      id: event.id,
      type: event.type,
      created: event.created,
      api_version: event.api_version ?? null,
      data: {
        object: event.data.object as unknown as Record<string, unknown>,
        ...(event.data.previous_attributes
          ? {
              previous_attributes: event.data.previous_attributes,
            }
          : {}),
      },
    };
  }
}
