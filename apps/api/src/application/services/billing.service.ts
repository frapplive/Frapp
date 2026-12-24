import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BILLING_PROVIDER,
  chargeIdFromLatestCharge,
  declineReasonFromLastPaymentError,
  customerIdFrom,
  invoiceSubscriptionId,
  isEndedSubscription,
  subscriptionTerms,
  type IBillingProvider,
  type WebhookEvent,
  type CheckoutSessionWebhookObject,
  type CustomerWebhookObject,
  type SubscriptionWebhookObject,
  type InvoiceWebhookObject,
  type PaymentIntentWebhookObject,
  type SubscriptionTerms,
} from '#domain/adapters/billing.interface';
import { HANDLED_WEBHOOK_EVENT_TYPES } from '../../infrastructure/billing/stripe-webhook-events';
import { FinancialInvoiceService } from './financial-invoice.service';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
  type SubscriptionWebhookPatch,
  type AppliedSubscriptionWebhook,
} from '#domain/repositories/chapter.repository.interface';
import type {
  Chapter,
  SubscriptionStatus,
} from '#domain/entities/chapter.entity';
import { STRIPE_WEBHOOK_EVENT_REPOSITORY } from '#domain/repositories/stripe-webhook-event.repository.interface';
import type { IStripeWebhookEventRepository } from '#domain/repositories/stripe-webhook-event.repository.interface';
import {
  billingPlanOf,
  worksUntil,
  type BillingInterval,
  type BillingPlan,
  type BillingPortalFlow,
  type PlanOffer,
  type SummerOffState,
} from '@repo/validation';
import { AnalyticsService } from './analytics.service';
import {
  BillingReminderService,
  type BillingContact,
} from './billing-reminder.service';
import { ActivationService } from './activation.service';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { toReportableError } from '../../infrastructure/observability/reportable-error';
import {
  billingDay,
  dayOf,
  firstChargeAt,
  lastBillingDay,
} from '#domain/utils/billing-day';
import {
  cancelTakesEffect,
  planOffer,
  summerOff,
} from '#domain/utils/plan-offers';
import { pseudonymizeChapterId } from '../../infrastructure/observability/pseudonyms';
import { reportSwallowed } from '../../infrastructure/observability/report-swallowed';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  InvalidInputError,
  NotFoundError,
  UnavailableError,
  ServerError,
} from '#domain/errors/domain-error';

/** What Plan and billing reads. */
export type ChapterBillingStatus = Pick<
  Chapter,
  'subscription_status' | 'stripe_customer_id' | 'subscription_id'
> & {
  billing_start: NonNullable<Chapter['billing_start']> | null;
  founding_number: number | null;
  /** Which plan it pays for, and so its price. */
  plan: BillingPlan;
  /** The last day before Stripe charges, pauses or ends it, `YYYY-MM-DD`. */
  active_through: string | null;
  billing_interval: BillingInterval | null;
  card_on_file: boolean;
  /** Still on the days it started with, or paused at their end. */
  first_charge_pending: boolean;
  /** The day Stripe charges next, `YYYY-MM-DD`; null when it won't. */
  next_charge_on: string | null;
  /** The last day of a plan that was canceled, `YYYY-MM-DD`. */
  ends_on: string | null;
  /** The day an unpaid chapter goes chat only, `YYYY-MM-DD`. */
  works_until: string | null;
  /** The next charge is the half price one. */
  half_off_next: boolean;
  /** The summer off it took or can take, first and last day `YYYY-MM-DD`. */
  summer_off: {
    state: SummerOffState;
    from: string;
    back_on: string;
    /** Free months follow it, so coming back early charges nothing. */
    free_after: boolean;
  } | null;
  /** What the cancel screen offers instead. */
  offer: PlanOffer | null;
  /** The last day if it is canceled now, `YYYY-MM-DD`; null when at once. */
  cancel_ends_on: string | null;
  contact: BillingContact | null;
};

export interface CreateCheckoutInput {
  chapterId: string;
  customerEmail: string;
  interval: BillingInterval;
  successUrl: string;
  cancelUrl: string;
}

export interface CreatePortalInput {
  chapterId: string;
  returnUrl: string;
  /** Where Stripe sends receipts, kept only if the chapter has none yet. */
  customerEmail?: string;
  flow?: BillingPortalFlow;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The event types with side effects, and therefore the only ones worth
 * deduplicating (FRA-23). Anything else is logged and dropped before the
 * database is touched, so a shared Stripe account's unrelated traffic does not
 * accumulate claim rows. Keep in sync with the switch in `handleWebhookEvent`.
 *
 * Defined in `infrastructure/billing/stripe-webhook-events.ts` so the boot-time
 * endpoint check reads the same list without importing this service.
 */

/**
 * How long a claim may sit in `processing` before another delivery may take it
 * over. Only reached when a worker died mid-handler; a healthy handler
 * finishes in well under a second. Stripe's own retry cadence starts at
 * minutes, so this never races a normal redelivery.
 */
const WEBHOOK_CLAIM_STALE_SECONDS = 300;

/**
 * Silence after reporting one unresolvable chapter reference, so routine
 * cross-environment webhook traffic cannot bury the occurrence that means money
 * moved. Matches `auth-failure-spike.ts`'s window for the same reason.
 */
const UNKNOWN_REF_REPORT_COOLDOWN_MS = 15 * 60_000;

/**
 * Hard cap on tracked references. Unbounded, this map would grow with every
 * distinct unknown id a foreign account sends — the detector becoming the leak
 * it exists to report, exactly as `auth-failure-spike.ts` warns.
 */
const MAX_TRACKED_UNKNOWN_REFS = 500;

/**
 * Stripe `resource_missing` aimed at Checkout Session `customer` — the stored
 * `stripe_customer_id` is not on the configured account (key/account mismatch,
 * deleted customer). Price/product misses use a different `param` and must stay
 * 503s.
 *
 * Duck-typed on purpose: this layer talks to `IBillingProvider`, not the Stripe
 * SDK, so `instanceof Stripe.errors.StripeInvalidRequestError` is not a
 * boundary we own. `code` + (`param === 'customer'` or the SDK's "No such
 * customer" prose) is the contract the Node SDK actually throws.
 */
function isUnknownStripeCustomerError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    code?: unknown;
    param?: unknown;
    message?: unknown;
  };
  if (candidate.code !== 'resource_missing') return false;
  if (candidate.param === 'customer') return true;
  return (
    typeof candidate.message === 'string' &&
    /no such customer/i.test(candidate.message)
  );
}

/**
 * Whether a chapter still needs the Stripe subscription it starts with. One
 * that was canceled comes back through checkout instead, and one on us or
 * made for tests is never billed.
 */
function awaitsSubscription(
  chapter: Chapter,
): chapter is Chapter & { current_period_end: string } {
  return (
    !chapter.subscription_id &&
    chapter.subscription_status === 'active' &&
    !chapter.synthetic &&
    chapter.billing_start !== undefined &&
    chapter.billing_start !== 'on_us' &&
    Boolean(chapter.current_period_end)
  );
}

/** Whether the stored copy says what Stripe says. Dates compare as instants. */
function sameTerms(
  chapter: Chapter,
  terms: Partial<SubscriptionTerms>,
): boolean {
  const at = (value: string | null | undefined) =>
    value ? Date.parse(value) : null;
  return (
    Object.keys(terms).length === 0 ||
    (terms.billing_interval === (chapter.billing_interval ?? null) &&
      at(terms.current_period_end) === at(chapter.current_period_end) &&
      at(terms.subscription_ends_at) === at(chapter.subscription_ends_at) &&
      terms.first_charge_pending === (chapter.first_charge_pending ?? false) &&
      (terms.card_on_file === undefined ||
        terms.card_on_file === (chapter.card_on_file ?? false)) &&
      at(terms.summer_off_from) === at(chapter.summer_off_from) &&
      terms.half_off_next === (chapter.half_off_next ?? false) &&
      (terms.half_off_at === undefined ||
        at(terms.half_off_at) === at(chapter.half_off_at)))
  );
}

/**
 * Now, in the whole seconds Stripe stamps its events with. Taken before a call
 * to Stripe, so an event that lands during it still counts as newer.
 */
export function stripeNow(): string {
  return new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
}

const ALREADY_SUBSCRIBED =
  'Chapter already has an active subscription. Manage it from the billing portal.';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  /** Last Sentry report per unresolvable reference — see `shouldReportUnknownRef`. */
  private readonly unknownRefReportedAt = new Map<string, number>();

  constructor(
    @Inject(BILLING_PROVIDER)
    private readonly billingProvider: IBillingProvider,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(STRIPE_WEBHOOK_EVENT_REPOSITORY)
    private readonly webhookEventRepo: IStripeWebhookEventRepository,
    private readonly reminders: BillingReminderService,
    private readonly analytics: AnalyticsService,
    private readonly financialInvoiceService: FinancialInvoiceService,
    private readonly activation: ActivationService,
  ) {}

  async getChapterBillingStatus(
    chapterId: string,
  ): Promise<ChapterBillingStatus> {
    const [chapter, contact] = await Promise.all([
      this.chapterRepo.findById(chapterId),
      this.reminders.contactOf(chapterId).catch((error: unknown) => {
        // One row on the page: the plan still shows without it.
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'billing-contact',
          message: `Could not read chapter ${chapterId}'s billing contact`,
          error,
        });
        return null;
      }),
    ]);
    if (!chapter) {
      throw new NotFoundError('Chapter not found');
    }

    return { ...this.planOf(chapter), contact };
  }

  private planOf(chapter: Chapter): Omit<ChapterBillingStatus, 'contact'> {
    const endsAt = chapter.subscription_ends_at ?? null;
    const now = new Date();
    const summer = summerOff(chapter, now);
    return {
      subscription_status: chapter.subscription_status,
      stripe_customer_id: chapter.stripe_customer_id,
      subscription_id: chapter.subscription_id,
      billing_start: chapter.billing_start ?? null,
      founding_number: chapter.founding_number ?? null,
      plan: billingPlanOf(chapter),
      active_through: lastBillingDay(chapter.current_period_end),
      billing_interval: chapter.billing_interval ?? null,
      card_on_file: chapter.card_on_file ?? false,
      first_charge_pending:
        awaitsSubscription(chapter) || (chapter.first_charge_pending ?? false),
      next_charge_on: endsAt ? null : billingDay(chapter.current_period_end),
      ends_on: lastBillingDay(endsAt),
      works_until: billingDay(worksUntil(chapter)?.toISOString()),
      half_off_next: chapter.half_off_next ?? false,
      summer_off: summer && {
        state: summer.state,
        from: dayOf(summer.from),
        back_on: dayOf(summer.ends),
        free_after: summer.free_months > 0,
      },
      offer: planOffer(chapter, now),
      cancel_ends_on: lastBillingDay(
        cancelTakesEffect(chapter, now)?.toISOString(),
      ),
    };
  }

  /**
   * Opens the Stripe subscription a chapter starts with (#8877): no card,
   * active until the date the database gave it. From then on the date is
   * Stripe's and `chapters` holds a copy. The sweep calls this for every
   * chapter that has none, and a press that needs one calls it first, so a
   * chapter never waits on Stripe to open.
   */
  async startSubscription(chapter: Chapter): Promise<Chapter> {
    if (!awaitsSubscription(chapter)) return chapter;
    // One whose date passed before Stripe could be reached gets the hour
    // Stripe needs, and is then charged or paused like any other.
    const activeUntil = new Date(
      Math.max(
        firstChargeAt(chapter.current_period_end).getTime(),
        Date.now() + 60 * 60_000,
      ),
    );
    const start = async (customerId: string) =>
      this.billingProvider.startSubscription({
        chapterId: chapter.id,
        customerId,
        plan: billingPlanOf(chapter),
        activeUntil,
      });
    const subscription = await this.withCustomer(chapter, start);
    const claimed = await this.chapterRepo.claimSubscriptionId(
      chapter.id,
      subscription.id,
      null,
      subscriptionTerms(subscription),
    );
    // Lost to another replica, which stored the same subscription.
    return claimed ?? (await this.chapterRepo.findById(chapter.id)) ?? chapter;
  }

  /** Opens a subscription for every chapter that has none yet. */
  async startMissingSubscriptions(): Promise<{
    started: number;
    failed: number;
  }> {
    const chapters = await this.chapterRepo.findAwaitingSubscription();
    let failed = 0;
    for (const chapter of chapters) {
      try {
        // Read again: a press may have started it since the list was read.
        const current = await this.chapterRepo.findById(chapter.id);
        if (current) await this.startSubscription(current);
      } catch (error) {
        failed += 1;
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'billing-start-subscription',
          message: `Failed to start a subscription for chapter ${chapter.id}; the next sweep tries again`,
          error,
        });
      }
    }
    return { started: chapters.length - failed, failed };
  }

  /**
   * Reads every chapter's subscription back from Stripe and corrects a copy
   * that no longer matches, so an event Stripe never delivered costs a day at
   * most. A correction is reported, because it means one was lost.
   */
  async checkSubscriptions(): Promise<{ corrected: number; failed: number }> {
    let corrected = 0;
    let failed = 0;
    for (const { id } of await this.chapterRepo.findBilled()) {
      try {
        if (await this.checkSubscription(id)) corrected += 1;
      } catch (error) {
        failed += 1;
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'billing-check-subscription',
          message: `Could not check chapter ${id}'s subscription against Stripe; tomorrow's check tries again`,
          error,
        });
      }
    }
    return { corrected, failed };
  }

  private async checkSubscription(chapterId: string): Promise<boolean> {
    const readAt = stripeNow();
    const chapter = await this.chapterRepo.findById(chapterId);
    if (!chapter?.subscription_id) return false;
    let live = await this.billingProvider.getSubscription(
      chapter.subscription_id,
    );
    if (!live) {
      throw new ServerError(
        `Stripe has no subscription ${chapter.subscription_id}`,
      );
    }
    // Paused with a card means the event that said a card was added is lost.
    if (live.status === 'paused' && subscriptionTerms(live).card_on_file) {
      live = await this.billingProvider.collect(live.id);
    }
    if (!(await this.storeSubscription(chapter, live, readAt))) return false;
    reportCaughtFailure(this.logger, {
      level: 'warning',
      site: 'billing-copy-corrected',
      message: `Chapter ${chapter.id}'s copy of its subscription was out of date (${chapter.subscription_status}, now ${live.status}); a Stripe event was lost`,
      error: new Error('A Stripe subscription event was lost'),
    });
    return true;
  }

  statusOf(live: SubscriptionWebhookObject): SubscriptionStatus {
    const status = this.mapStripeStatus(live.status ?? '');
    if (!status) {
      throw new ServerError(
        `Unknown Stripe subscription status: ${live.status}`,
      );
    }
    return status;
  }

  /**
   * Stores what Stripe just answered, as its webhook will say again. False
   * where the copy already says it, or a newer event got there first.
   */
  async storeSubscription(
    chapter: Chapter,
    live: SubscriptionWebhookObject,
    readAt: string,
  ): Promise<boolean> {
    const status = this.statusOf(live);
    const terms = subscriptionTerms(live);
    if (status === 'canceled') {
      if (chapter.subscription_status === 'canceled') return false;
      terms.subscription_ends_at ??= chapter.subscription_ends_at ?? readAt;
    }
    if (status === chapter.subscription_status && sameTerms(chapter, terms)) {
      return false;
    }
    const applied = await this.chapterRepo.applySubscriptionWebhook(
      chapter.id,
      readAt,
      {
        subscription_status: status,
        ...terms,
        past_due_since: status === 'past_due' ? readAt : null,
      },
    );
    if (!applied) return false;
    await this.afterStatusChange(applied);
    return true;
  }

  /**
   * Monthly or yearly, before the first charge. Nothing is charged and the
   * date stays. After it, a switch costs money, so it goes through Stripe's
   * own page, which says how much.
   */
  async setInterval(
    chapterId: string,
    interval: BillingInterval,
  ): Promise<ChapterBillingStatus> {
    const chapter = await this.chapterRepo.findById(chapterId);
    if (!chapter) {
      throw new NotFoundError('Chapter not found');
    }
    try {
      const current = await this.startSubscription(chapter);
      if (!current.subscription_id || !current.first_charge_pending) {
        throw new InvalidInputError(
          'Change how this chapter pays from the billing portal.',
        );
      }
      // Asked of Stripe, because the first charge may be made before its
      // webhook says so here, and a switch after it is not free.
      const live = await this.billingProvider.getSubscription(
        current.subscription_id,
      );
      if (!live || !subscriptionTerms(live).first_charge_pending) {
        throw new InvalidInputError(
          'Change how this chapter pays from the billing portal.',
        );
      }
      const subscription = await this.billingProvider.setInterval(
        live,
        billingPlanOf(chapter),
        interval,
      );
      await this.chapterRepo.update(chapterId, subscriptionTerms(subscription));
      return await this.getChapterBillingStatus(chapterId);
    } catch (error) {
      if (error instanceof InvalidInputError) throw error;
      throw this.stripeUnavailable(
        `Failed to change how chapter ${chapterId} pays`,
        error,
      );
    }
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<string> {
    const chapter = await this.chapterRepo.findById(input.chapterId);
    if (!chapter) {
      throw new NotFoundError('Chapter not found');
    }

    // refuse-new (#929, owner-approved 2026-08-20). A chapter that already owns
    // a *live* subscription recovers through the Customer Portal, which updates
    // that subscription in place. Minting a second one here would double-bill
    // the chapter indefinitely and orphan the first where nothing in the app
    // can surface or cancel it.
    //
    // `canceled` is deliberately *not* refused. A canceled subscription is
    // terminal at Stripe — mapStripeStatus folds both `canceled` and
    // `incomplete_expired` into it — so the Portal cannot resume it and
    // checkout is the chapter's only way back. There is also nothing live left
    // to orphan, and the customer reuse below keeps a returning chapter on one
    // continuous customer instead of forking a second billing history.
    //
    // These refusals ride in `message` alone: they were written while the
    // filter dropped `code` (#1020), and giving them codes is weighed in #2995.
    // Both strings are stable and distinct so a client can map them to the
    // portal.
    //
    // A chapter that never paid is `active` too, and adds its card in the
    // portal: it has a subscription from the start (#8877).
    if (chapter.subscription_status === 'active') {
      throw new InvalidInputError(ALREADY_SUBSCRIBED);
    }

    if (chapter.subscription_status === 'past_due') {
      throw new InvalidInputError(
        'Chapter subscription is past due, not cancelled. Update the payment ' +
          'method from the billing portal — starting a new checkout would ' +
          'create a second subscription and bill the chapter twice.',
      );
    }

    // A synthetic chapter (#7640) is never billed. The database refuses it a
    // `stripe_customer_id` too, but only after Stripe made the customer, so
    // this stops it first, and outside the `try` below, whose catch answers
    // every error as a Stripe outage.
    if (chapter.synthetic) {
      throw new InvalidInputError('This chapter cannot be billed.');
    }

    if (chapter.billing_start === 'on_us') {
      throw new InvalidInputError('This chapter has nothing to pay.');
    }

    let checkoutUrl: string;
    try {
      // The customer is resolved *before* the session and always passed down.
      // The adapter has no email fallback (#929), so there is no path on which
      // Stripe mints a Customer of its own.
      checkoutUrl = await this.withCustomer(chapter, async (customerId) => {
        // Another officer may have just paid, before the webhook says so here.
        if (await this.billingProvider.hasLiveSubscription(customerId)) {
          throw new InvalidInputError(ALREADY_SUBSCRIBED);
        }
        return this.billingProvider.createCheckoutSession({
          chapterId: input.chapterId,
          customerId,
          customerEmail: input.customerEmail,
          plan: billingPlanOf(chapter),
          interval: input.interval,
          successUrl: input.successUrl,
          cancelUrl: input.cancelUrl,
        });
      });
    } catch (error) {
      if (error instanceof InvalidInputError) throw error;
      throw this.stripeUnavailable(
        `Failed to create checkout session for chapter ${input.chapterId}`,
        error,
      );
    }

    // Funnel step 6 (#267): intent to pay. Recorded only once Stripe has
    // actually issued the session — a provider failure throws above and must
    // not read as a chapter that reached checkout. This is the step whose gap
    // against step 7 measures checkout abandonment, so counting never-rendered
    // sessions would understate it.
    //
    // Deliberately *outside* the try: `record` swallows its own failures today,
    // but if that ever stopped being true, a telemetry error inside this catch
    // would turn a successfully-created Stripe session into a 503 and orphan
    // it, while the treasurer retries into a second session. Telemetry does not
    // belong inside a payment path's error handling.
    await this.activation.record(
      input.chapterId,
      'activation-checkout-started',
    );

    return checkoutUrl;
  }

  /**
   * Runs a Stripe call with the chapter's customer, making one if it has none.
   *
   * FRAPP-API-4: a leftover `stripe_customer_id` from another Stripe account
   * (or a deleted customer) is `resource_missing`. It is cleared, one is made,
   * and the call runs once more. A missing Price is a different `param` and
   * still fails, and so does a second miss.
   */
  private async withCustomer<T>(
    chapter: Chapter,
    call: (customerId: string) => Promise<T>,
  ): Promise<T> {
    const stored = chapter.stripe_customer_id;
    if (!stored) {
      return call(await this.mintAndPersistCustomer(chapter));
    }
    try {
      return await call(stored);
    } catch (error) {
      if (!isUnknownStripeCustomerError(error)) throw error;
      this.logger.warn(
        `Stored Stripe customer ${stored} is unknown on this Stripe account; clearing and minting a replacement for chapter ${chapter.id}`,
      );
      await this.chapterRepo.update(chapter.id, { stripe_customer_id: null });
      return call(await this.mintAndPersistCustomer(chapter, stored));
    }
  }

  private async mintAndPersistCustomer(
    chapter: Chapter,
    replaces?: string,
  ): Promise<string> {
    const customerId = await this.billingProvider.createCustomer({
      chapterId: chapter.id,
      name: chapter.name,
      replaces,
    });
    await this.chapterRepo.update(chapter.id, {
      stripe_customer_id: customerId,
    });
    return customerId;
  }

  /**
   * What a failed Stripe call answers with. `cause` is the channel that
   * reaches Sentry: AllExceptionsFilter captures this 503 and LinkedErrors
   * follows `Error.cause`. `extra` on `captureException` would be dropped by
   * `beforeSend` (allowlist).
   */
  stripeUnavailable(message: string, error: unknown): UnavailableError {
    // caught-failure-exempt: rethrown as a 503 with cause; AllExceptionsFilter reports the 5xx
    logThrowable(this.logger, 'error', message, error);
    return new UnavailableError('Billing service is temporarily unavailable', {
      cause: toReportableError(error),
    });
  }

  async createPortalSession(input: CreatePortalInput): Promise<string> {
    const found = await this.chapterRepo.findById(input.chapterId);
    if (!found) {
      throw new NotFoundError('Chapter not found');
    }

    try {
      const chapter = await this.startSubscription(found);
      if (!chapter.stripe_customer_id) {
        throw new InvalidInputError(
          'Chapter has no billing account. Complete checkout first.',
        );
      }
      if (input.flow && !chapter.subscription_id) {
        throw new InvalidInputError('Chapter has no subscription to change.');
      }
      const url = await this.billingProvider.createCustomerPortalSession({
        customerId: chapter.stripe_customer_id,
        customerEmail: input.customerEmail,
        returnUrl: input.returnUrl,
        ...(input.flow && chapter.subscription_id
          ? {
              flow: {
                kind: input.flow,
                subscriptionId: chapter.subscription_id,
                plan: billingPlanOf(chapter),
              },
            }
          : {}),
      });
      // Adding the first card is how a chapter that starts with a
      // subscription sets out to pay (funnel step 6).
      if (input.flow === 'update_card' && chapter.first_charge_pending) {
        await this.activation.record(chapter.id, 'activation-checkout-started');
      }
      return url;
    } catch (error) {
      if (error instanceof InvalidInputError) throw error;
      throw this.stripeUnavailable(
        `Failed to create portal session for chapter ${input.chapterId}`,
        error,
      );
    }
  }

  /**
   * Idempotency is durable (FRA-23): the event id is claimed in
   * `stripe_webhook_events` *before* any side effect runs, so a redelivery
   * after a deploy, crash, or onto a second instance is skipped rather than
   * re-applied. This is deliberately at-least-once — a claim that survives its
   * handler's crash is retried after the stale lease rather than dropped,
   * because losing a billing event is worse than re-applying one.
   *
   * Distinct from FRA-242's `last_stripe_webhook_at` ordering mark, which
   * treats a same-second redelivery as fresh and so cannot dedup on its own.
   */
  async handleWebhookEvent(event: WebhookEvent): Promise<void> {
    if (!HANDLED_WEBHOOK_EVENT_TYPES.has(event.type)) {
      this.logger.debug(`Unhandled webhook event type: ${event.type}`);
      return;
    }

    const claim = await this.webhookEventRepo.claim(
      event.id,
      event.type,
      WEBHOOK_CLAIM_STALE_SECONDS,
    );

    if (claim.outcome === 'already_processed') {
      this.logger.debug(`Skipping already-processed event ${event.id}`);
      return;
    }

    if (claim.outcome === 'in_flight') {
      // Another instance is mid-handler. Deliberately 503 rather than ack:
      // acking would tell Stripe the event is delivered while its outcome is
      // still unknown, and if that worker then fails, nothing would ever retry
      // it — a silently dropped billing event, which is exactly what the
      // at-least-once posture above exists to prevent. Stripe's retry finds
      // either `already_processed` (acked) or a failed/stale claim (re-taken).
      this.logger.warn(
        `Deferring ${event.type} ${event.id}: another worker holds the claim`,
      );
      throw new UnavailableError(
        'Webhook event is already being processed; retry shortly',
      );
    }

    this.logger.log(
      `Processing webhook event: ${event.type} (${event.id}, API version ` +
        `${event.api_version ?? 'not sent'}), attempt ${claim.attempts}`,
    );

    try {
      switch (event.type) {
        case 'checkout.session.completed':
          await this.handleCheckoutCompleted(event);
          break;
        case 'customer.subscription.updated':
          await this.handleSubscriptionUpdated(event);
          break;
        case 'customer.subscription.deleted':
          await this.handleSubscriptionDeleted(event);
          break;
        case 'customer.updated':
          await this.handleCustomerUpdated(event);
          break;
        case 'invoice.paid':
          await this.handleInvoicePaid(event);
          break;
        case 'payment_intent.succeeded':
          await this.handlePaymentIntentSucceeded(event);
          break;
        case 'payment_intent.payment_failed':
          await this.handlePaymentIntentFailed(event);
          break;
        default:
          // Unreachable while the switch and HANDLED_WEBHOOK_EVENT_TYPES agree.
          reportCaughtFailure(this.logger, {
            level: 'error',
            site: 'billing-webhook-unhandled-claimed-type',
            message:
              `Claimed ${event.id} but no handler for type ${event.type} — ` +
              'HANDLED_WEBHOOK_EVENT_TYPES is out of sync with the switch',
          });
      }
    } catch (error) {
      await this.releaseFailedClaim(event, error);
      // Rethrow so the controller 5xxs and Stripe retries, as before.
      throw error;
    }

    await this.webhookEventRepo.markProcessed(event.id);
  }

  /**
   * Record the failure and leave the event immediately re-claimable (AC-4).
   * Never masks the handler's error: a bookkeeping failure here is logged, and
   * the row simply stays `processing` until its lease expires.
   */
  private async releaseFailedClaim(
    event: WebhookEvent,
    error: unknown,
  ): Promise<void> {
    const message = toReportableError(error).message;
    try {
      await this.webhookEventRepo.markFailed(event.id, message);
    } catch (markError) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'billing-webhook-mark-failed',
        message:
          `Failed to record webhook failure for ${event.id}; the claim will be ` +
          `retried after its lease expires`,
        error: markError,
      });
    }
  }

  private async handleCheckoutCompleted(event: WebhookEvent): Promise<void> {
    const session = event.data.object as CheckoutSessionWebhookObject;
    const chapterId = session.metadata?.chapter_id;
    const subscriptionId = session.subscription;
    const sessionCustomerId = customerIdFrom(session.customer);

    if (!chapterId) {
      this.logger.warn(
        `checkout.session.completed missing chapter_id in metadata: ${event.id}`,
      );
      return;
    }

    // Same guard as the payment-intent path: a foreign integration's non-UUID
    // metadata would otherwise reach a uuid-typed column and 500, which Stripe
    // retries for days.
    if (!UUID_PATTERN.test(chapterId)) {
      this.logger.warn(
        `checkout.session.completed with non-UUID chapter_id (${chapterId}): ${event.id} — ignoring foreign session`,
      );
      return;
    }

    const chapter = await this.chapterRepo.findById(chapterId);
    if (!chapter) {
      this.reportUnknownChapterCheckout(event, chapterId, session);
      return;
    }

    // The session doesn't carry the plan or its dates, and the event that does
    // (`customer.subscription.created`) can arrive after this one and be
    // dropped as older. So they are read from Stripe; when it can't answer,
    // this fails and Stripe sends the event again. The card is moved here,
    // before anything is dropped as old, because no other event moves it.
    let subscription: SubscriptionWebhookObject | null = null;
    if (subscriptionId) {
      subscription = await this.billingProvider.getSubscription(subscriptionId);
      if (!subscription || isEndedSubscription(subscription.status)) {
        this.logger.warn(
          `Chapter ${chapterId} completed checkout for subscription ` +
            `${subscriptionId}, which has already ended; nothing to apply`,
        );
        return;
      }
      subscription =
        await this.billingProvider.moveCardToCustomer(subscription);
    }

    // FRA-242: ignore a redelivered/late checkout that predates a newer event
    // (e.g. Stripe retries an old checkout after the API restart cleared the
    // in-memory idempotency set, when the subscription has since moved on).
    if (this.isStaleWebhook(chapter, event, 'checkout.session.completed')) {
      await this.recordOvertakenCheckoutMilestone(chapter, subscriptionId);
      return;
    }

    // AC-3 (#929): never *silently* discard a reference to another
    // subscription. With the checkout guard in place this should now be
    // reachable only for a `canceled` chapter resubscribing — where the prior
    // subscription is terminal and replacing the reference is correct — or for
    // a caller that raced the guard. Either way the incoming subscription is
    // the one now billing the chapter and must be stored: dropping the write
    // would leave the chapter paying for a subscription the app cannot see,
    // which is the worse failure. So the reconciliation signal is a loud log,
    // not a refusal.
    if (
      subscriptionId &&
      chapter.subscription_id &&
      subscriptionId !== chapter.subscription_id
    ) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'billing-checkout-replaced-subscription',
        message:
          `Chapter ${chapterId} completed checkout for subscription ` +
          `${subscriptionId} while still referencing ${chapter.subscription_id}. ` +
          'Replacing the stored reference — verify in Stripe that ' +
          `${chapter.subscription_id} is not still live and billing, and cancel ` +
          'it there if it is.',
      });
    }

    // The same signal for the customer. After #929 the session's customer is
    // the one we sent, so a mismatch here means the chapter has somehow
    // acquired a second customer record — exactly the condition this issue
    // exists to prevent, and worth surfacing rather than absorbing.
    if (
      sessionCustomerId &&
      chapter.stripe_customer_id &&
      sessionCustomerId !== chapter.stripe_customer_id
    ) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'billing-checkout-second-customer',
        message:
          `Chapter ${chapterId} completed checkout under customer ` +
          `${sessionCustomerId} while referencing ${chapter.stripe_customer_id}. ` +
          'A second customer record exists for this chapter; reconcile in Stripe.',
      });
    }

    // Sparse identity: omit a key rather than send JSON null. The RPC treats
    // a present null as CLEAR, and `claimSubscriptionId` does not stamp
    // `last_stripe_webhook_at` — a checkout that won the time CAS with
    // `subscription_id: null` would wipe a rival's claim (#731).
    const patch: SubscriptionWebhookPatch = {
      subscription_status: 'active',
    };
    if (subscription) {
      patch.subscription_id = subscription.id;
      Object.assign(patch, subscriptionTerms(subscription));
    }
    if (sessionCustomerId) {
      patch.stripe_customer_id = sessionCustomerId;
    }

    const applied = await this.commitSubscriptionWebhook(
      chapter,
      event,
      'checkout.session.completed',
      patch,
    );
    if (!applied) {
      // Concurrent delivery stamped a newer mark after the in-memory check.
      // Same tail as the sequential stale path: record the conversion when
      // this checkout's subscription already owns the chapter.
      await this.recordOvertakenCheckoutMilestone(chapter, subscriptionId);
      return;
    }

    // Funnel step 7 (#267) — the conversion this whole funnel exists to
    // measure. The stale-webhook and non-existent-chapter guards above have
    // already returned, and the milestone table's unique key absorbs Stripe's
    // redeliveries, so a chapter converts exactly once no matter how many times
    // Stripe replays the event.
    await this.activation.record(chapterId, 'activation-checkout-completed');

    await this.afterStatusChange(applied);
    this.logger.log(`Chapter ${chapterId} activated via checkout`);
  }

  /**
   * Report a `checkout.session.completed` whose chapter this database does not
   * have (#1710).
   *
   * **Why this still acks instead of throwing.** Throwing is what buys a Stripe
   * retry — `handleWebhookEvent`'s catch arm says so in as many words — and a
   * retry is useless *on this path*, because both ways it is reachable are
   * terminal:
   *
   *  - **Cross-environment delivery, the reachable one.** Local dev and staging
   *    share one Stripe test-mode account (`ENV_REFERENCE.md` § `STRIPE_SECRET_KEY`:
   *    *"Same as staging"*), and Stripe fans every test-mode event out to every
   *    registered endpoint in that account. So a staging checkout reaches a
   *    developer's `stripe listen`, and a local checkout reaches the staging
   *    endpoint. The `chapter_id` is a real UUID from the *other* environment's
   *    database, so the non-UUID guard above cannot catch it, and the row will
   *    never appear here however many times Stripe redelivers.
   *  - **A row removed out of band.** There is no delete path to reach it with —
   *    `IChapterRepository` has no `delete`, nothing in `apps/api/src` deletes
   *    from `chapters`, and no migration drops the table — so this can only come
   *    from manual database intervention, which a redelivery cannot repair
   *    either.
   *
   * Both are properties of *this* handler, which resolves the chapter from
   * `metadata.chapter_id` written at checkout creation. They do **not**
   * generalise to the subscription-resolved handlers, whose unknown-reference
   * branch is reached only by expected traffic now that the checkout race is
   * resolved through the customer — see `findChapterBySubscription` (#1738).
   *
   * The spec's old remedy ("upsert logic … retry naturally") was never built
   * and would be wrong here if it were: upserting would mint a chapter row out
   * of a foreign environment's event.
   *
   * **Why it is louder than the `warn` it replaces.** Acking is right; being
   * *quiet* about it was the defect. The same branch also covers "a paid
   * checkout completed and the chapter was never activated", and at `warn` that
   * was indistinguishable from the benign cross-environment case. A swallowed
   * failure has to report itself, which is what `reportSwallowed` is for.
   */
  private reportUnknownChapterCheckout(
    event: WebhookEvent,
    chapterId: string,
    session: CheckoutSessionWebhookObject,
  ): void {
    this.reportUnknownChapterRef({
      event,
      kind: 'checkout_unknown_chapter',
      refKey: `checkout:${chapterId}`,
      chapterId,
      detail:
        `chapter ${chapterId} (subscription ${session.subscription ?? 'none'}, ` +
        `customer ${customerIdFrom(session.customer) ?? 'none'}) — nothing was activated`,
      benignCause:
        'this event belongs to another environment sharing this Stripe account',
      realCause:
        'a checkout was paid for a chapter this database cannot see — reconcile it in Stripe',
    });
  }

  /**
   * The reporting seam for "a live Stripe object names a chapter this database
   * cannot resolve".
   *
   * **Only the checkout path reports.** `findChapterBySubscription`
   * deliberately does not call this — see its docblock — so do not read this as
   * covering the subscription-resolved handlers. Since #1738 the transient miss
   * on that path is resolved through the customer rather than reported, and
   * what still falls through (a superseded reference, a foreign subscription)
   * is expected traffic. The seam stays because a second caller is cheap to add
   * if a genuinely alertable case appears there.
   *
   * **The cooldown is load-bearing, not tidiness.** Local dev and staging share
   * a Stripe test-mode account *and* a Sentry DSN (`ENV_REFERENCE.md`: both are
   * "Same as staging"), so routine local billing work reports into the same
   * `frapp-api` project as the real thing. Without a cooldown a developer's
   * afternoon of test checkouts buries the one occurrence that means money
   * moved, and an operator who mutes the issue mutes the signal this exists to
   * raise. Same reasoning, and the same 15-minute window, as
   * `auth-failure-spike.ts`: *"one sustained attack reports once rather than
   * thousands of times."*
   *
   * The per-chapter Sentry tag is what makes distinct chapters distinguishable
   * rather than collapsing into one issue keyed on a constant message. It is
   * hashed **here**, for the reason `AllExceptionsFilter.reportToSentry` gives:
   * the scrubber drops a raw UUID in `event.user.id` rather than hashing it, so
   * hashing at the source is what keeps the tag correlatable with the 5xx
   * events already tagged `chapter`.
   *
   * Inherits `auth-failure-spike.ts`'s limits, and they are acceptable for the
   * same reason: the map is in-memory, so it is per-instance and lost on
   * restart, and it is bounded, so a churn of unknown references evicts rather
   * than growing without limit. Under-reporting a duplicate is fine; the log
   * line below is the complete record and is emitted every time.
   */
  private reportUnknownChapterRef(params: {
    event: WebhookEvent;
    kind: 'checkout_unknown_chapter';
    refKey: string;
    /**
     * Required, not optional: the chapter tag is what keeps occurrences from
     * collapsing into one Sentry issue keyed on the constant message, and the
     * one caller that legitimately had no chapter to name is gone. A future
     * caller without one should make that explicit rather than silently
     * dropping the tag.
     */
    chapterId: string;
    detail: string;
    benignCause: string;
    realCause: string;
  }): void {
    const { event, kind, refKey, chapterId, detail } = params;

    // Emitted on every occurrence — this is the forensic record, and only the
    // Sentry alert is rate-limited. "marked processed" rather than "Stripe will
    // not redeliver": `markProcessed` runs after this returns and can itself
    // fail, in which case Stripe does retry.
    // caught-failure-exempt: reported by reportSwallowed below, with a per-ref cooldown
    this.logger.error(
      `${event.type} names a chapter this database does not have: ${detail} ` +
        `(event ${event.id}). The event is marked processed, so Stripe will ` +
        `not retry it once this response returns 2xx. If ${params.benignCause}, ` +
        `that is expected and no action is needed. Otherwise ${params.realCause}.`,
    );

    if (!this.shouldReportUnknownRef(refKey)) return;

    // Never let a reporting failure change the webhook's outcome: the ack is
    // the correct result with or without Sentry.
    reportSwallowed(this.logger, `${kind} ${event.id}`, () => {
      const chapterHash = pseudonymizeChapterId(chapterId);
      return {
        message: `${event.type} for a chapter this database does not have`,
        level: 'error',
        tags: {
          billing_event: kind,
          stripe_event_type: event.type,
          stripe_event_id: event.id,
          ...(chapterHash ? { chapter: chapterHash } : {}),
        },
        fingerprint: ['billing-unknown-chapter', kind],
      };
    });
  }

  /** True when this reference has not been reported inside the cooldown. */
  private shouldReportUnknownRef(refKey: string): boolean {
    const now = Date.now();
    const last = this.unknownRefReportedAt.get(refKey);
    if (last !== undefined && now - last < UNKNOWN_REF_REPORT_COOLDOWN_MS) {
      return false;
    }

    // Re-insert so iteration order stays least-recently-reported first, which
    // is what makes the eviction below drop the coldest entry rather than an
    // arbitrary one.
    this.unknownRefReportedAt.delete(refKey);
    if (this.unknownRefReportedAt.size >= MAX_TRACKED_UNKNOWN_REFS) {
      const oldest = this.unknownRefReportedAt.keys().next();
      if (!oldest.done) this.unknownRefReportedAt.delete(oldest.value);
    }
    this.unknownRefReportedAt.set(refKey, now);
    return true;
  }

  private async handleSubscriptionUpdated(event: WebhookEvent): Promise<void> {
    const subscription = event.data.object as SubscriptionWebhookObject;
    if (!subscription.id) {
      this.logger.warn(
        `customer.subscription.updated missing subscription id: ${event.id}`,
      );
      return;
    }
    const chapter = await this.findChapterBySubscription(
      subscription.id,
      customerIdFrom(subscription.customer),
    );
    if (!chapter) return;

    if (!subscription.status) {
      this.logger.warn(
        `customer.subscription.updated missing subscription status: ${event.id}`,
      );
      return;
    }

    const newStatus = this.mapStripeStatus(subscription.status);
    if (!newStatus) {
      this.logger.warn(
        `Unknown Stripe subscription status: ${subscription.status}`,
      );
      return;
    }

    // FRA-242: an older/retried delivery must not overwrite a newer status.
    if (this.isStaleWebhook(chapter, event, 'customer.subscription.updated')) {
      return;
    }

    // FRA-109: maintain the past_due grace clock. Always send a stamp on a
    // past_due apply; the RPC ignores a non-null value when the *live* row is
    // already past_due, so the clock starts only on a real into-past_due
    // transition of the committed row — including when this handler's snapshot
    // still thought it was repeating after a concurrent cancel cleared it
    // (#1979). Clear the clock whenever the mapped status leaves past_due.
    // Anchor the timestamp to Stripe `event.created` (Unix seconds), not
    // processing time, so a delayed/retried delivery can't extend the 3-day
    // grace window.
    const patch: SubscriptionWebhookPatch = {
      subscription_status: newStatus,
      ...subscriptionTerms(subscription),
    };
    if (newStatus === 'past_due') {
      patch.past_due_since = this.eventCreatedAt(event);
    } else {
      patch.past_due_since = null;
    }

    const applied = await this.commitSubscriptionWebhook(
      chapter,
      event,
      'customer.subscription.updated',
      patch,
    );
    if (!applied) return;

    await this.afterStatusChange(applied);

    this.logger.log(
      `Chapter ${chapter.id} subscription updated to ${newStatus}`,
    );
  }

  private async handleSubscriptionDeleted(event: WebhookEvent): Promise<void> {
    const subscription = event.data.object as SubscriptionWebhookObject;
    if (!subscription.id) {
      this.logger.warn(
        `customer.subscription.deleted missing subscription id: ${event.id}`,
      );
      return;
    }
    const chapter = await this.findChapterBySubscription(
      subscription.id,
      customerIdFrom(subscription.customer),
    );
    if (!chapter) return;

    // Stripe would go on trying the card for a bill left open.
    await this.billingProvider.voidOpenBills(subscription.id);

    // FRA-242: an older/retried delivery must not overwrite a newer status.
    if (this.isStaleWebhook(chapter, event, 'customer.subscription.deleted')) {
      return;
    }

    const applied = await this.commitSubscriptionWebhook(
      chapter,
      event,
      'customer.subscription.deleted',
      {
        subscription_status: 'canceled',
        past_due_since: null,
        subscription_ends_at: this.eventCreatedAt(event),
        first_charge_pending: false,
      },
    );
    if (!applied) return;

    await this.afterStatusChange(applied);

    this.logger.log(`Chapter ${chapter.id} subscription canceled`);
  }

  /**
   * A card saved in Stripe's portal belongs to the customer, so no
   * subscription event says so (#8877). The subscription is read back from
   * Stripe, and what it owes is charged now: a chapter paused for having no
   * card starts, and one whose card was declined pays that bill. Stripe would
   * leave the first paused and try the second again days later.
   */
  private async handleCustomerUpdated(event: WebhookEvent): Promise<void> {
    const { object, previous_attributes: before } = event.data;
    // Any other change to a customer has nothing for a chapter.
    if (!before || !('invoice_settings' in before)) return;
    const customer = object as CustomerWebhookObject;
    const chapter = await this.chapterRepo.findByCustomerId(customer.id);
    if (!chapter?.subscription_id) {
      this.logger.debug(
        `customer.updated ${event.id}: no chapter with a subscription for ${customer.id}`,
      );
      return;
    }

    let subscription = await this.billingProvider.getSubscription(
      chapter.subscription_id,
    );
    if (!subscription || isEndedSubscription(subscription.status)) return;
    const owes = ['past_due', 'unpaid', 'paused'].includes(
      subscription.status ?? '',
    );
    if (owes && subscriptionTerms(subscription).card_on_file) {
      subscription = await this.billingProvider.collect(subscription.id);
    }
    const newStatus = this.mapStripeStatus(subscription.status ?? '');
    if (!newStatus) {
      this.logger.warn(
        `Unknown Stripe subscription status: ${subscription.status}`,
      );
      return;
    }

    // What was just read is newer than any event applied so far, so it goes
    // on under the later of the two times rather than being dropped as old.
    const mark = Date.parse(chapter.last_stripe_webhook_at ?? '') / 1000;
    const readAt = { ...event, created: Math.max(event.created, mark || 0) };
    const applied = await this.commitSubscriptionWebhook(
      chapter,
      readAt,
      'customer.updated',
      {
        subscription_status: newStatus,
        ...subscriptionTerms(subscription),
        past_due_since:
          newStatus === 'past_due' ? this.eventCreatedAt(event) : null,
      },
    );
    if (!applied) {
      throw new UnavailableError(
        'A newer Stripe event was applied meanwhile; retry shortly',
      );
    }
    await this.afterStatusChange(applied);
  }

  private async handleInvoicePaid(event: WebhookEvent): Promise<void> {
    const invoice = event.data.object as InvoiceWebhookObject;
    const subscriptionId = invoiceSubscriptionId(invoice);
    if (!subscriptionId) {
      // A one-off or quote invoice has no chapter subscription to apply. Logged
      // rather than silent: until #3204 every Basil-shaped invoice.paid took
      // this branch, and nothing showed it.
      this.logger.warn(
        `invoice.paid ${event.id} names no subscription ` +
          `(parent type: ${invoice.parent?.type ?? 'none'}); nothing to apply`,
      );
      return;
    }

    const chapter = await this.findChapterBySubscription(
      subscriptionId,
      customerIdFrom(invoice.customer),
    );
    if (!chapter) return;

    // Money moved, whatever order its events arrive in (funnel step 7). The
    // bill Stripe writes for free days is for nothing, and is not a payment.
    if ((invoice.amount_paid ?? 0) > 0) {
      await this.activation.record(chapter.id, 'activation-checkout-completed');
    }

    // FRA-242: a stale invoice payment must not reactivate a chapter whose
    // subscription has since moved to a newer past_due/canceled state.
    if (this.isStaleWebhook(chapter, event, 'invoice.paid')) {
      return;
    }

    // Advance the ordering mark on every non-stale payment — even a renewal that
    // doesn't change status — so a later out-of-order dunning event that
    // predates this payment can't downgrade the chapter (FRA-242). `activate_if`
    // is evaluated against the row at UPDATE time, not this snapshot: a paid
    // invoice lifts `past_due` (dunning recovery) and `incomplete` (the first
    // invoice of a checkout whose `invoice.paid` overtook its own
    // `checkout.session.completed`, #1738) and leaves every other status,
    // including a concurrent `canceled`, untouched.
    const applied = await this.commitSubscriptionWebhook(
      chapter,
      event,
      'invoice.paid',
      (chapter.subscription_status === 'canceled'
        ? await this.returnedToPaying(subscriptionId)
        : null) ?? { activate_if: ['past_due', 'incomplete'] },
    );
    if (!applied) return;
    await this.afterStatusChange(applied);
  }

  /**
   * What to store for a canceled chapter that a payment names: active, where
   * Stripe says that subscription is live, because it came back through a
   * checkout whose own event is still on its way. Otherwise null: a last bill
   * paid on a subscription that is over changes nothing.
   */
  private async returnedToPaying(
    subscriptionId: string,
  ): Promise<SubscriptionWebhookPatch | null> {
    const live = await this.billingProvider.getSubscription(subscriptionId);
    if (!live || this.mapStripeStatus(live.status ?? '') !== 'active') {
      return null;
    }
    return {
      subscription_status: 'active',
      past_due_since: null,
      ...subscriptionTerms(live),
    };
  }

  /**
   * Member dues payment confirmed (FRA-15). The PaymentIntent's metadata is
   * written only by our pay endpoint and arrives inside a signature-verified
   * event, so it is the authoritative invoice reference. Idempotency lives in
   * the apply_invoice_payment CAS, not the chapter-level staleness mark —
   * that mark orders *subscription* state and would misorder unrelated
   * member payments.
   */
  private async handlePaymentIntentSucceeded(
    event: WebhookEvent,
  ): Promise<void> {
    const intent = event.data.object as PaymentIntentWebhookObject;
    const ref = this.memberInvoiceRefFromIntent(event, intent);
    if (!ref) return;

    await this.financialInvoiceService.applyStripePaymentSuccess({
      invoiceId: ref.invoiceId,
      chapterId: ref.chapterId,
      paymentIntentId: intent.id,
      chargeId: chargeIdFromLatestCharge(intent.latest_charge),
    });
  }

  /**
   * Member dues payment declined (#717). Invoice status stays OPEN — the pay
   * endpoint reuses a `requires_payment_method` intent, so the member can retry.
   * The failure is recorded on the invoice (#3460) so a dues screen's pending
   * hold can end. Officers are not notified: a card decline is the payer's
   * business.
   */
  private async handlePaymentIntentFailed(event: WebhookEvent): Promise<void> {
    const intent = event.data.object as PaymentIntentWebhookObject;
    const ref = this.memberInvoiceRefFromIntent(event, intent);
    if (!ref) return;

    await this.financialInvoiceService.notifyStripePaymentFailure({
      invoiceId: ref.invoiceId,
      chapterId: ref.chapterId,
      paymentIntentId: intent.id,
      failedAt: new Date(event.created * 1000).toISOString(),
      declineReason: declineReasonFromLastPaymentError(
        intent.last_payment_error,
      ),
    });
  }

  /**
   * Shared UUID guard for member-invoice PaymentIntents. Foreign metadata on a
   * shared Stripe account must not reach uuid-typed queries (22P02 → 500 →
   * Stripe retries for days). Missing metadata is a subscription checkout's
   * intent, not ours.
   */
  private memberInvoiceRefFromIntent(
    event: WebhookEvent,
    intent: PaymentIntentWebhookObject,
  ): { invoiceId: string; chapterId: string } | null {
    const invoiceId = intent.metadata?.invoice_id;
    const chapterId = intent.metadata?.chapter_id;

    if (!invoiceId || !chapterId) {
      this.logger.debug(`${event.type} without invoice metadata: ${event.id}`);
      return null;
    }

    if (!UUID_PATTERN.test(invoiceId) || !UUID_PATTERN.test(chapterId)) {
      this.logger.warn(
        `${event.type} with non-UUID invoice metadata (invoice_id: ${invoiceId}, chapter_id: ${chapterId}): ${event.id} — ignoring foreign intent`,
      );
      return null;
    }

    return { invoiceId, chapterId };
  }

  /**
   * Resolve the chapter a subscription-shaped event belongs to.
   *
   * **The primary key is `subscription_id`, and it has a gap (#1738).** That
   * column is written by `handleCheckoutCompleted`, and Stripe guarantees no
   * ordering between `checkout.session.completed` and the subscription events
   * for the same checkout. An event that overtakes its own checkout therefore
   * finds no row by subscription — and acking it there would lose that status
   * transition permanently, because Stripe never redelivers an acked event.
   *
   * **The fallback is the customer, and it works because of write order.**
   * `createCheckoutSession` resolves the Stripe customer and persists
   * `stripe_customer_id` *before* the session is created, so the column is
   * populated in exactly the ordering that leaves `subscription_id` empty. The
   * subscription and invoice payloads both carry `customer`, and the column is
   * `unique`, so the lookup is exact.
   *
   * The fallback is refused **while the chapter's stored subscription is
   * live** (`active` or `past_due` — exactly the statuses `createCheckoutSession`
   * refuses to open a second checkout for). A live chapter pointing at a
   * *different* subscription is the superseded-reference case:
   * `handleCheckoutCompleted` overwrites `subscription_id` when a canceled
   * chapter resubscribes and tells the operator to cancel the old subscription
   * in Stripe, which emits `customer.subscription.deleted` for the old id.
   * Resolving *that* through the customer would cancel the chapter's live
   * subscription — so it stays acked and unresolved, by design.
   *
   * A chapter whose stored subscription is **not** live (`canceled`, or an
   * `incomplete` leftover) is the mirror image: the only way its customer
   * acquires a different subscription is the resubscribe checkout the product
   * offers it, so an event for a new id is that checkout's own subscription
   * event overtaking it — the same race as the first checkout, one row later.
   * The reference is overwritten and the transition applied. An event for the
   * *stored* id never reaches this branch at all; `findBySubscriptionId` above
   * resolves it directly. The same-id live case can still land here if checkout
   * commits between those two lookups — that is already ours and is returned,
   * not refused.
   *
   * **The resolved reference is claimed immediately**, and the write is a
   * compare-and-set (`claimSubscriptionId`): it updates only while the stored
   * `subscription_id` is still the one this read saw (null, or a non-live
   * leftover) and the chapter is not live. Two events racing the same empty
   * (or canceled) row cannot both apply — the loser updates zero rows, reloads
   * by its own subscription id, and continues only when that id owns the
   * chapter; otherwise it acks as superseded. The claim is not left for the
   * checkout. If the overtaking event's `created` is later than the checkout's
   * — a slow or retried checkout delivery — the checkout is then dropped as
   * stale by `isStaleWebhook`, and without this write nothing would ever
   * record which subscription bills the chapter, and
   * `getChapterBillingStatus` would report none.
   *
   * **What remains at `warn`, and why it still raises no Sentry event.** With
   * the race resolved, the unresolvable branch is reached by two things: the
   * superseded reference above (expected — the product instructs the flow that
   * produces it) and a subscription genuinely foreign to this database
   * (cross-environment delivery on the shared test-mode account, see
   * `reportUnknownChapterCheckout`). Both are correctly acked and neither is a
   * lost transition, so alerting here would page on expected traffic.
   */
  private async findChapterBySubscription(
    subscriptionId: string,
    customerId: string | null,
  ): Promise<Chapter | null> {
    const bySubscription =
      await this.chapterRepo.findBySubscriptionId(subscriptionId);
    if (bySubscription) return bySubscription;

    if (!customerId) {
      this.logger.warn(
        `No chapter found for subscription: ${subscriptionId} (event carried no customer to fall back on)`,
      );
      return null;
    }

    const byCustomer = await this.chapterRepo.findByCustomerId(customerId);
    if (!byCustomer) {
      this.logger.warn(
        `No chapter found for subscription: ${subscriptionId} (customer ${customerId} is unknown here — foreign subscription, acked)`,
      );
      return null;
    }

    if (byCustomer.subscription_id === subscriptionId) {
      // Checkout (or a sibling event) wrote this id between our miss-by-sub
      // lookup and the customer fallback. Already ours — do not treat it as a
      // superseded reference, and do not try to claim a live row.
      return byCustomer;
    }

    const storedIsLive =
      byCustomer.subscription_status === 'active' ||
      byCustomer.subscription_status === 'past_due';
    if (byCustomer.subscription_id && storedIsLive) {
      this.logger.warn(
        `No chapter found for subscription: ${subscriptionId} (customer ${customerId} is chapter ` +
          `${byCustomer.id}, which references live subscription ${byCustomer.subscription_id} — ` +
          'superseded reference, acked)',
      );
      return null;
    }

    // Asked of Stripe before the id is stored: a late event for a
    // subscription that is already over would read as a chapter that pays.
    const current = await this.billingProvider.getSubscription(subscriptionId);
    if (!current || isEndedSubscription(current.status)) {
      this.logger.warn(
        `No chapter found for subscription: ${subscriptionId} (customer ${customerId} is chapter ` +
          `${byCustomer.id}, and the subscription has already ended — acked)`,
      );
      return null;
    }

    this.logger.log(
      `Resolved subscription ${subscriptionId} to chapter ${byCustomer.id} via customer ` +
        `${customerId}: the event overtook its own checkout.session.completed` +
        (byCustomer.subscription_id
          ? ` (replacing non-live reference ${byCustomer.subscription_id}).`
          : '.') +
        ' Claiming the reference.',
    );

    const claimed = await this.chapterRepo.claimSubscriptionId(
      byCustomer.id,
      subscriptionId,
      byCustomer.subscription_id,
      subscriptionTerms(current),
    );
    if (claimed) return claimed;

    // Lost the race: another event claimed this chapter. Continue only when
    // that claim was for *this* subscription (two deliveries of the same sub);
    // a different winner is a superseded reference and must not apply.
    const winner = await this.chapterRepo.findBySubscriptionId(subscriptionId);
    if (winner) return winner;

    this.logger.warn(
      `No chapter found for subscription: ${subscriptionId} (customer ${customerId} is chapter ` +
        `${byCustomer.id}, which lost the subscription_id claim — superseded, acked)`,
    );
    return null;
  }

  /**
   * After a change is stored: a chapter that owes, or whose plan is over,
   * hears right away, whatever the hour, and the move is recorded. The previous status is the one the database held under
   * its lock (#1979), so two deliveries of one change record it once.
   */
  private async afterStatusChange(
    applied: AppliedSubscriptionWebhook,
  ): Promise<void> {
    const from = applied.previous_subscription_status;
    if (from == null || from === applied.subscription_status) return;
    await this.analytics.trackForChapter('billing-status-changed', applied.id, {
      from,
      to: applied.subscription_status,
    });
    await this.reminders.sendFor(applied);
  }

  /** Stripe `event.created` (Unix seconds) as an ISO timestamp. */
  private eventCreatedAt(event: WebhookEvent): string {
    return new Date(event.created * 1000).toISOString();
  }

  /**
   * Conversion milestone for a checkout that lost the ordering race (#1738 /
   * #731). A subscription event for THIS checkout may have claimed
   * `subscription_id` and advanced the mark; status is already right, and the
   * only remaining debt is the uniquely-keyed `activation-checkout-completed`
   * row. Reloads before comparing: a lost CAS means this handler's in-memory
   * chapter is the *pre-rival* snapshot (`subscription_id` still null), and
   * comparing that would skip funnel step 7 while still `markProcessed`.
   */
  private async recordOvertakenCheckoutMilestone(
    chapter: Chapter,
    subscriptionId: string | null | undefined,
  ): Promise<void> {
    if (!subscriptionId) return;
    const latest = (await this.chapterRepo.findById(chapter.id)) ?? chapter;
    if (latest.subscription_id === subscriptionId) {
      await this.activation.record(latest.id, 'activation-checkout-completed');
    }
  }

  /**
   * Compare-and-set a subscription webhook onto the chapter (#731). Returns
   * null when a concurrent delivery already stamped a newer mark — the caller
   * must not notify or otherwise act as if the write landed. Sequential
   * staleness is filtered by `isStaleWebhook` before this runs; this is the
   * concurrent guard.
   */
  private async commitSubscriptionWebhook(
    chapter: Chapter,
    event: WebhookEvent,
    eventType: string,
    patch: SubscriptionWebhookPatch,
  ): Promise<AppliedSubscriptionWebhook | null> {
    const applied = await this.chapterRepo.applySubscriptionWebhook(
      chapter.id,
      this.eventCreatedAt(event),
      patch,
    );
    if (!applied) {
      this.logger.warn(
        `Ignoring concurrent/stale ${eventType} ${event.id} for chapter ` +
          `${chapter.id} (apply_subscription_webhook lost the CAS)`,
      );
    }
    return applied;
  }

  /**
   * Timestamp-aware ordering (spec/behavior/billing.md, FRA-242): returns true —
   * and logs — when this event predates the last subscription webhook applied to
   * the chapter, so the caller must ignore it. Sequential fast path — the
   * concurrent guard is `apply_subscription_webhook`. Every applied subscription
   * webhook stamps `last_stripe_webhook_at` with its `event.created`, so the
   * mark is the newest applied event's time. Two events sharing the same Stripe
   * second are treated as not-stale (applied in delivery order) since sub-second
   * order is unknowable.
   */
  private isStaleWebhook(
    chapter: Chapter,
    event: WebhookEvent,
    eventType: string,
  ): boolean {
    const last = chapter.last_stripe_webhook_at;
    if (last && event.created * 1000 < new Date(last).getTime()) {
      this.logger.warn(
        `Ignoring out-of-order ${eventType} ${event.id} for chapter ` +
          `${chapter.id} (event ${this.eventCreatedAt(event)} older than ` +
          `last applied ${last})`,
      );
      return true;
    }
    return false;
  }

  private mapStripeStatus(stripeStatus: string): SubscriptionStatus | null {
    const mapping: Record<string, SubscriptionStatus> = {
      active: 'active',
      past_due: 'past_due',
      canceled: 'canceled',
      unpaid: 'past_due',
      incomplete: 'incomplete',
      incomplete_expired: 'canceled',
      trialing: 'active',
      paused: 'past_due',
    };
    return mapping[stripeStatus] ?? null;
  }
}
