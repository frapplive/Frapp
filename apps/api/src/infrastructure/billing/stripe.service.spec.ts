import { ConfigService } from '@nestjs/config';
import { STRIPE_API_VERSION } from './stripe-client';
import { StripeBillingService } from './stripe.service';
import {
  chargeIdFromLatestCharge,
  declineReasonFromLastPaymentError,
  type CreateCheckoutParams,
} from '#domain/adapters/billing.interface';
import Stripe from 'stripe';

jest.mock('stripe');

/**
 * The automocked Stripe constructor keeps `errors.*` as (mocked) classes, so
 * `instanceof` in the service still matches — but the mock constructor sets no
 * fields, hence the explicit `code` assignment.
 */
const stripeInvalidRequestError = (code?: string): Error => {
  const error = new Stripe.errors.StripeInvalidRequestError({
    type: 'invalid_request_error',
    message: 'No such payment_intent',
  } as never) as Error & { code?: string };
  error.code = code;
  return error;
};

describe('StripeBillingService', () => {
  let service: StripeBillingService;
  let configService: ConfigService;
  let stripeMock: jest.Mocked<Stripe>;

  beforeEach(() => {
    configService = {
      getOrThrow: jest.fn((key: string) => {
        if (key === 'STRIPE_SECRET_KEY') return 'test_secret_key';
        if (key === 'STRIPE_WEBHOOK_SECRET') return 'test_webhook_secret';
        throw new Error(`Unexpected config key: ${key}`);
      }),
    } as any;

    service = new StripeBillingService(configService);
    stripeMock = (service as any).stripe;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
    expect(configService.getOrThrow).toHaveBeenCalledWith('STRIPE_SECRET_KEY');
    expect(configService.getOrThrow).toHaveBeenCalledWith(
      'STRIPE_WEBHOOK_SECRET',
    );
  });

  it('pins the API version, so an SDK bump alone never changes a request (#1022)', () => {
    expect(Stripe).toHaveBeenCalledWith(
      'test_secret_key',
      expect.objectContaining({ apiVersion: STRIPE_API_VERSION }),
    );
  });

  describe('createCustomer', () => {
    it.each([
      ['its first one', undefined, 'chapter-customer-ch-1'],
      ['a replacement', 'cus_gone', 'chapter-customer-ch-1-cus_gone'],
    ])(
      'makes %s under one key per chapter, so two at once get the same',
      async (_label, replaces, idempotencyKey) => {
        stripeMock.customers = {
          create: jest.fn().mockResolvedValue({ id: 'cus_123' }),
        } as any;

        expect(
          await service.createCustomer({
            chapterId: 'ch-1',
            name: 'Alpha',
            replaces,
          }),
        ).toBe('cus_123');
        expect(stripeMock.customers.create).toHaveBeenCalledWith(
          { name: 'Alpha', metadata: { chapter_id: 'ch-1' } },
          { idempotencyKey },
        );
      },
    );
  });

  /** Stripe's Prices, as the lookup key filter returns them. */
  const mockPrices = () => {
    stripeMock.prices = {
      list: jest.fn(({ lookup_keys: [key] }: { lookup_keys: string[] }) =>
        Promise.resolve({ data: [{ id: `price_for_${key}` }] }),
      ),
    } as any;
  };

  describe('createCheckoutSession', () => {
    const params: CreateCheckoutParams = {
      chapterId: 'chapter-123',
      customerId: 'cus_existing',
      customerEmail: 'treasurer@example.com',
      plan: 'pro',
      interval: 'month',
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    };
    const url = 'https://checkout.stripe.com/c/pay/cs_test_123';

    beforeEach(() => {
      mockPrices();
      stripeMock.customers = {
        retrieve: jest.fn().mockResolvedValue({ email: null }),
        update: jest.fn(),
      } as any;
      stripeMock.checkout = {
        sessions: {
          create: jest.fn().mockResolvedValue({ url }),
          list: jest.fn().mockResolvedValue({ data: [] }),
          expire: jest.fn().mockResolvedValue({}),
        },
      } as any;
    });

    const sent = () =>
      (stripeMock.checkout.sessions.create as jest.Mock).mock.calls[0][0];

    it('opens a checkout for the chapter and returns its url', async () => {
      expect(await service.createCheckoutSession(params)).toBe(url);
      // Never `customer_email`: given an email
      // Stripe mints another Customer, which is how one chapter came to have
      // two customers and two live subscriptions (#929).
      expect(sent()).toEqual({
        mode: 'subscription',
        customer: 'cus_existing',
        line_items: [{ price: 'price_for_frapp_pro_monthly', quantity: 1 }],
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
        metadata: { chapter_id: params.chapterId },
      });
    });

    it('sells the year at the yearly Price', async () => {
      await service.createCheckoutSession({ ...params, interval: 'year' });

      expect(sent().line_items).toEqual([
        { price: 'price_for_frapp_pro_yearly', quantity: 1 },
      ]);
    });

    it('closes the checkouts left open first, so two tabs never make two plans', async () => {
      (stripeMock.checkout.sessions.list as jest.Mock).mockResolvedValue({
        data: [{ id: 'cs_old' }],
      });

      await service.createCheckoutSession(params);

      expect(stripeMock.checkout.sessions.list).toHaveBeenCalledWith(
        expect.objectContaining({ customer: 'cus_existing', status: 'open' }),
      );
      expect(stripeMock.checkout.sessions.expire).toHaveBeenCalledWith(
        'cs_old',
      );
    });

    it('opens none when the one left open was just paid', async () => {
      (stripeMock.checkout.sessions.list as jest.Mock).mockResolvedValue({
        data: [{ id: 'cs_old' }],
      });
      (stripeMock.checkout.sessions.expire as jest.Mock).mockRejectedValue(
        new Error(
          'Only Checkout Sessions with a status of open can be expired',
        ),
      );

      await expect(service.createCheckoutSession(params)).rejects.toThrow();
      expect(stripeMock.checkout.sessions.create).not.toHaveBeenCalled();
    });

    it('fails, naming the lookup key, when Stripe has no such Price', async () => {
      (stripeMock.prices.list as jest.Mock).mockResolvedValue({ data: [] });

      await expect(service.createCheckoutSession(params)).rejects.toThrow(
        'frapp_pro_monthly',
      );
    });
  });

  describe('hasLiveSubscription', () => {
    it.each([
      ['active', true],
      ['trialing', true],
      ['past_due', true],
      ['paused', true],
      ['incomplete', false],
      ['incomplete_expired', false],
      ['canceled', false],
    ])('a customer whose only subscription is %s: %s', async (status, live) => {
      stripeMock.subscriptions = {
        list: jest.fn().mockResolvedValue({ data: [{ status }] }),
      } as any;

      expect(await service.hasLiveSubscription('cus_123')).toBe(live);
    });
  });

  describe('the subscription a chapter starts with (#8877)', () => {
    const activeUntil = new Date('2027-09-01T04:00:00.000Z');
    const params = {
      chapterId: 'chapter-123',
      customerId: 'cus_1',
      plan: 'pro' as const,
      activeUntil,
    };
    const opened = { id: 'sub_new', status: 'trialing' };

    beforeEach(() => {
      mockPrices();
      stripeMock.subscriptions = {
        list: jest.fn().mockResolvedValue({ data: [] }),
        create: jest.fn().mockResolvedValue(opened),
        retrieve: jest.fn().mockResolvedValue({
          id: 'sub_1',
          status: 'trialing',
          items: { data: [{ id: 'si_1' }] },
        }),
        update: jest.fn().mockResolvedValue(opened),
        resume: jest.fn().mockResolvedValue({}),
      } as any;
      stripeMock.invoices = {
        list: jest.fn().mockResolvedValue({ data: [{ id: 'in_1' }] }),
        pay: jest.fn().mockResolvedValue({}),
      } as any;
    });

    it('takes no card, charges nothing before the date and pauses without one', async () => {
      expect(await service.startSubscription(params)).toBe(opened);
      expect(stripeMock.subscriptions.create).toHaveBeenCalledWith(
        {
          customer: 'cus_1',
          items: [{ price: 'price_for_frapp_pro_monthly' }],
          trial_end: activeUntil.getTime() / 1000,
          trial_settings: {
            end_behavior: { missing_payment_method: 'pause' },
          },
          metadata: { chapter_id: 'chapter-123' },
          expand: ['customer'],
        },
        { idempotencyKey: 'start-subscription-cus_1' },
      );
    });

    it("opens a council's at the council's price", async () => {
      await service.startSubscription({ ...params, plan: 'council' });
      expect(stripeMock.subscriptions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          items: [{ price: 'price_for_frapp_council_monthly' }],
        }),
        expect.anything(),
      );
    });

    it('answers with the one the customer already has', async () => {
      (stripeMock.subscriptions.list as jest.Mock).mockResolvedValue({
        data: [
          { id: 'sub_old', status: 'canceled' },
          { id: 'sub_1', status: 'trialing' },
        ],
      });

      expect(await service.startSubscription(params)).toMatchObject({
        id: 'sub_1',
      });
      expect(stripeMock.subscriptions.create).not.toHaveBeenCalled();
    });

    it.each([
      ['trialing', { proration_behavior: 'none' }],
      // Stripe refuses the setting on a paused one (seen in test mode).
      ['paused', {}],
    ])('changes the interval of a %s one', async (status, sent) => {
      await service.setInterval(
        { id: 'sub_1', status, items: { data: [{ id: 'si_1' }] } },
        'pro',
        'year',
      );

      expect(stripeMock.subscriptions.update).toHaveBeenCalledWith('sub_1', {
        items: [{ id: 'si_1', price: 'price_for_frapp_pro_yearly' }],
        ...sent,
        expand: ['customer'],
      });
    });

    it('resumes a paused one and pays the invoice that makes', async () => {
      (stripeMock.invoices.list as jest.Mock)
        .mockResolvedValueOnce({ data: [] })
        .mockResolvedValueOnce({ data: [{ id: 'in_new' }] });
      (stripeMock.subscriptions.retrieve as jest.Mock).mockResolvedValueOnce({
        id: 'sub_1',
        status: 'paused',
      });

      await service.collect('sub_1');

      expect(stripeMock.subscriptions.resume).toHaveBeenCalledWith('sub_1');
      expect(stripeMock.invoices.pay).toHaveBeenCalledWith('in_new');
    });

    it('pays the invoice a declined card left, without resuming twice', async () => {
      await service.collect('sub_1');

      expect(stripeMock.subscriptions.resume).not.toHaveBeenCalled();
      expect(stripeMock.invoices.pay).toHaveBeenCalledWith('in_1');
    });

    it('charges nothing when the bill was just paid', async () => {
      (stripeMock.invoices.list as jest.Mock).mockResolvedValueOnce({
        data: [],
      });
      (stripeMock.subscriptions.retrieve as jest.Mock).mockResolvedValueOnce({
        id: 'sub_1',
        status: 'active',
      });

      expect(await service.collect('sub_1')).toMatchObject({
        status: 'active',
      });
      expect(stripeMock.subscriptions.resume).not.toHaveBeenCalled();
      expect(stripeMock.invoices.pay).not.toHaveBeenCalled();
    });

    it("moves a checkout's card to the customer, and leaves one without alone", async () => {
      stripeMock.customers = { update: jest.fn() } as any;
      const bare = { id: 'sub_1', customer: { id: 'cus_1' } };
      expect(await service.moveCardToCustomer(bare)).toBe(bare);
      expect(stripeMock.customers.update).not.toHaveBeenCalled();

      await service.moveCardToCustomer({
        ...bare,
        default_payment_method: 'pm_1',
      });
      expect(stripeMock.customers.update).toHaveBeenCalledWith('cus_1', {
        invoice_settings: { default_payment_method: 'pm_1' },
      });
      expect(stripeMock.subscriptions.update).toHaveBeenCalledWith('sub_1', {
        default_payment_method: '',
        expand: ['customer'],
      });
    });

    it('answers with the subscription when the card is declined, and fails when Stripe does', async () => {
      const pay = stripeMock.invoices.pay as jest.Mock;
      pay.mockRejectedValueOnce(
        new Stripe.errors.StripeCardError({ type: 'card_error' } as never),
      );
      expect(await service.collect('sub_1')).toMatchObject({
        id: 'sub_1',
      });

      const outage = new Error('connection reset');
      pay.mockRejectedValueOnce(outage);
      await expect(service.collect('sub_1')).rejects.toBe(outage);
    });
  });

  describe('getSubscription', () => {
    it('is null for one Stripe does not have', async () => {
      stripeMock.subscriptions = {
        retrieve: jest
          .fn()
          .mockRejectedValue(stripeInvalidRequestError('resource_missing')),
      } as any;

      expect(await service.getSubscription('sub_gone')).toBeNull();
    });

    it('fails when Stripe does, so the webhook is sent again', async () => {
      const error = new Error('connection reset');
      stripeMock.subscriptions = {
        retrieve: jest.fn().mockRejectedValue(error),
      } as any;

      await expect(service.getSubscription('sub_123')).rejects.toBe(error);
    });
  });

  describe('createCustomerPortalSession', () => {
    const params = {
      customerId: 'cus_123',
      returnUrl: 'https://example.com/account',
    };
    const url = 'https://billing.stripe.com/p/session/test_123';

    beforeEach(() => {
      mockPrices();
      stripeMock.billingPortal = {
        sessions: { create: jest.fn().mockResolvedValue({ url }) },
      } as any;
      stripeMock.subscriptions = {
        retrieve: jest
          .fn()
          .mockResolvedValue({ items: { data: [{ id: 'si_1' }] } }),
      } as any;
    });

    const sent = () =>
      (stripeMock.billingPortal.sessions.create as jest.Mock).mock.calls[0][0];

    it("opens on the portal's own page without a flow", async () => {
      expect(await service.createCustomerPortalSession(params)).toBe(url);
      expect(sent()).toEqual({
        customer: 'cus_123',
        return_url: params.returnUrl,
      });
    });

    it.each([
      ['has none', null, 1],
      ['has one', 'first@example.com', 0],
    ])(
      'keeps the email given when the customer %s',
      async (_l, email, calls) => {
        stripeMock.customers = {
          retrieve: jest.fn().mockResolvedValue({ email }),
          update: jest.fn(),
        } as any;

        await service.createCustomerPortalSession({
          ...params,
          customerEmail: 'treasurer@example.com',
        });

        expect(stripeMock.customers.update).toHaveBeenCalledTimes(calls);
      },
    );

    it.each([
      ['update_card' as const, { type: 'payment_method_update' }],
      [
        'cancel' as const,
        {
          type: 'subscription_cancel',
          subscription_cancel: { subscription: 'sub_1' },
        },
      ],
      [
        'go_yearly' as const,
        {
          type: 'subscription_update_confirm',
          subscription_update_confirm: {
            subscription: 'sub_1',
            items: [
              { id: 'si_1', price: 'price_for_frapp_pro_yearly', quantity: 1 },
            ],
          },
        },
      ],
    ])('opens %s and comes back to Frapp after it', async (kind, flow) => {
      await service.createCustomerPortalSession({
        ...params,
        flow: { kind, subscriptionId: 'sub_1', plan: 'pro' },
      });

      expect(sent().flow_data).toEqual({
        ...flow,
        after_completion: {
          type: 'redirect',
          redirect: { return_url: params.returnUrl },
        },
      });
    });
  });

  describe('createPaymentIntent', () => {
    it('should create a payment intent with automatic payment methods and map the result', async () => {
      const params = {
        amount: 5000,
        currency: 'usd',
        metadata: {
          invoice_id: 'inv_123',
          chapter_id: 'chap_123',
          user_id: 'user_123',
        },
        idempotencyKey: 'invoice-pay-inv_123-first',
      };

      stripeMock.paymentIntents = {
        create: jest.fn().mockResolvedValue({
          id: 'pi_123',
          status: 'requires_payment_method',
          client_secret: 'pi_123_secret_abc',
          latest_charge: null,
        }),
        retrieve: jest.fn(),
      } as any;

      const result = await service.createPaymentIntent(params);

      // The idempotency key rides in the request-options argument, not the body.
      expect(stripeMock.paymentIntents.create).toHaveBeenCalledWith(
        {
          amount: params.amount,
          currency: params.currency,
          metadata: params.metadata,
          automatic_payment_methods: { enabled: true },
        },
        { idempotencyKey: 'invoice-pay-inv_123-first' },
      );
      expect(result).toEqual({
        id: 'pi_123',
        status: 'requires_payment_method',
        clientSecret: 'pi_123_secret_abc',
        latestChargeId: null,
      });
    });
  });

  describe('getPaymentIntent', () => {
    it('should retrieve a payment intent and keep a string latest_charge as-is', async () => {
      stripeMock.paymentIntents = {
        create: jest.fn(),
        retrieve: jest.fn().mockResolvedValue({
          id: 'pi_123',
          status: 'succeeded',
          client_secret: 'pi_123_secret_abc',
          latest_charge: 'ch_123',
        }),
      } as any;

      const result = await service.getPaymentIntent('pi_123');

      expect(stripeMock.paymentIntents.retrieve).toHaveBeenCalledWith('pi_123');
      expect(result).toEqual({
        id: 'pi_123',
        status: 'succeeded',
        clientSecret: 'pi_123_secret_abc',
        latestChargeId: 'ch_123',
      });
    });

    it('should map an expanded latest_charge object to its id', async () => {
      stripeMock.paymentIntents = {
        create: jest.fn(),
        retrieve: jest.fn().mockResolvedValue({
          id: 'pi_123',
          status: 'succeeded',
          client_secret: 'pi_123_secret_abc',
          latest_charge: { id: 'ch_456' },
        }),
      } as any;

      const result = await service.getPaymentIntent('pi_123');

      expect(result?.latestChargeId).toBe('ch_456');
    });

    it('should map a null latest_charge to null', async () => {
      stripeMock.paymentIntents = {
        create: jest.fn(),
        retrieve: jest.fn().mockResolvedValue({
          id: 'pi_123',
          status: 'requires_payment_method',
          client_secret: 'pi_123_secret_abc',
          latest_charge: null,
        }),
      } as any;

      const result = await service.getPaymentIntent('pi_123');

      expect(result?.latestChargeId).toBeNull();
    });

    it('should map a missing latest_charge to null', async () => {
      stripeMock.paymentIntents = {
        create: jest.fn(),
        retrieve: jest.fn().mockResolvedValue({
          id: 'pi_123',
          status: 'requires_payment_method',
          client_secret: 'pi_123_secret_abc',
        }),
      } as any;

      const result = await service.getPaymentIntent('pi_123');

      expect(result?.latestChargeId).toBeNull();
    });

    it('should return null when Stripe reports the intent as resource_missing', async () => {
      stripeMock.paymentIntents = {
        create: jest.fn(),
        retrieve: jest
          .fn()
          .mockRejectedValue(stripeInvalidRequestError('resource_missing')),
      } as any;

      // A permanently unknown id means "mint a fresh one", not an outage — so
      // the caller must not see a throw here.
      await expect(service.getPaymentIntent('pi_gone')).resolves.toBeNull();
    });

    it('should rethrow an invalid-request error that is not resource_missing', async () => {
      const error = stripeInvalidRequestError('parameter_invalid_empty');
      stripeMock.paymentIntents = {
        create: jest.fn(),
        retrieve: jest.fn().mockRejectedValue(error),
      } as any;

      await expect(service.getPaymentIntent('pi_123')).rejects.toBe(error);
    });

    it('should rethrow transport/API errors so callers can surface an outage', async () => {
      const error = new Error('connection reset');
      stripeMock.paymentIntents = {
        create: jest.fn(),
        retrieve: jest.fn().mockRejectedValue(error),
      } as any;

      await expect(service.getPaymentIntent('pi_123')).rejects.toBe(error);
    });
  });

  describe('cancelPaymentIntent', () => {
    it('should cancel the intent', async () => {
      stripeMock.paymentIntents = {
        cancel: jest.fn().mockResolvedValue({ id: 'pi_123' }),
      } as any;

      await service.cancelPaymentIntent('pi_123');

      expect(stripeMock.paymentIntents.cancel).toHaveBeenCalledWith('pi_123');
    });

    it('should warn about, but swallow, an invalid-request error (already terminal or unknown)', async () => {
      stripeMock.paymentIntents = {
        cancel: jest
          .fn()
          .mockRejectedValue(
            stripeInvalidRequestError('payment_intent_unexpected_state'),
          ),
      } as any;
      const warnSpy = jest
        .spyOn((service as any).logger, 'warn')
        .mockImplementation(() => {});

      // Nothing left to cancel must not fail the caller's void transition.
      await expect(
        service.cancelPaymentIntent('pi_123'),
      ).resolves.toBeUndefined();

      // `payment_intent_unexpected_state` also covers an intent that is
      // `processing` — money in flight against an invoice being closed — so
      // silence here would hide a real reconciliation case.
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('pi_123'));
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('payment_intent_unexpected_state'),
      );

      warnSpy.mockRestore();
    });

    it('should name the missing code in the warning when Stripe sends none', async () => {
      stripeMock.paymentIntents = {
        cancel: jest.fn().mockRejectedValue(stripeInvalidRequestError()),
      } as any;
      const warnSpy = jest
        .spyOn((service as any).logger, 'warn')
        .mockImplementation(() => {});

      await expect(
        service.cancelPaymentIntent('pi_123'),
      ).resolves.toBeUndefined();

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('unknown code'),
      );

      warnSpy.mockRestore();
    });

    it('should rethrow non-invalid-request errors without warning', async () => {
      const error = new Error('connection reset');
      stripeMock.paymentIntents = {
        cancel: jest.fn().mockRejectedValue(error),
      } as any;
      const warnSpy = jest
        .spyOn((service as any).logger, 'warn')
        .mockImplementation(() => {});

      await expect(service.cancelPaymentIntent('pi_123')).rejects.toBe(error);

      // A transport failure is not "nothing left to cancel" — it propagates to
      // the caller's best-effort handler instead of being logged away here.
      expect(warnSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });
  });

  describe('chargeIdFromLatestCharge', () => {
    it('returns a string latest_charge unchanged', () => {
      expect(chargeIdFromLatestCharge('ch_123')).toBe('ch_123');
    });

    it('unwraps an expanded charge object to its id', () => {
      expect(chargeIdFromLatestCharge({ id: 'ch_456' })).toBe('ch_456');
    });

    it('maps null and undefined to null', () => {
      expect(chargeIdFromLatestCharge(null)).toBeNull();
      expect(chargeIdFromLatestCharge(undefined)).toBeNull();
    });
  });

  describe('declineReasonFromLastPaymentError', () => {
    it('prefers message, then decline_code, then code', () => {
      expect(
        declineReasonFromLastPaymentError({
          message: 'Your card was declined.',
          decline_code: 'generic_decline',
          code: 'card_declined',
        }),
      ).toBe('Your card was declined.');
      expect(
        declineReasonFromLastPaymentError({
          decline_code: 'insufficient_funds',
          code: 'card_declined',
        }),
      ).toBe('insufficient_funds');
      expect(declineReasonFromLastPaymentError({ code: 'card_declined' })).toBe(
        'card_declined',
      );
    });

    it('returns null for missing or blank payloads', () => {
      expect(declineReasonFromLastPaymentError(null)).toBeNull();
      expect(declineReasonFromLastPaymentError(undefined)).toBeNull();
      expect(declineReasonFromLastPaymentError({ message: '   ' })).toBeNull();
    });

    it('caps an oversized Stripe message', () => {
      const reason = declineReasonFromLastPaymentError({
        message: 'x'.repeat(200),
      });
      expect(reason).toHaveLength(181);
      expect(reason?.endsWith('…')).toBe(true);
    });
  });

  describe('constructWebhookEvent', () => {
    it('should construct and map a webhook event', () => {
      const payload = Buffer.from('test_payload');
      const signature = 'test_signature';

      const mockStripeEvent = {
        id: 'evt_123',
        type: 'checkout.session.completed',
        created: 1234567890,
        api_version: '2026-08-26.dahlia',
        data: {
          object: { foo: 'bar' },
        },
      };

      stripeMock.webhooks = {
        constructEvent: jest.fn().mockReturnValue(mockStripeEvent),
      } as any;

      const result = service.constructWebhookEvent(payload, signature);

      expect(result).toEqual({
        id: mockStripeEvent.id,
        type: mockStripeEvent.type,
        created: mockStripeEvent.created,
        // Carried through so each delivery can log its payload version (#3204).
        api_version: '2026-08-26.dahlia',
        data: {
          object: mockStripeEvent.data.object,
        },
      });
      expect(stripeMock.webhooks.constructEvent).toHaveBeenCalledWith(
        payload,
        signature,
        'test_webhook_secret',
      );
    });
  });

  describe('canceling, half off and summer off (#8877)', () => {
    const live = { id: 'sub_1', status: 'active' };
    const update = jest.fn();
    const cancel = jest.fn();
    const coupons = { retrieve: jest.fn(), create: jest.fn() };
    const expand = ['customer'];
    const june = new Date('2028-06-01T10:00:00.000Z');
    const august = new Date('2028-08-01T10:00:00.000Z');

    beforeEach(() => {
      stripeMock.subscriptions = { update, cancel } as any;
      stripeMock.coupons = coupons as any;
    });

    it.each([
      [
        'at the end of what is paid',
        'period_end' as const,
        { cancel_at_period_end: true },
      ],
      [
        'on the day a summer off moved',
        { paidThrough: june },
        {
          cancel_at_period_end: true,
          trial_end: june.getTime() / 1000,
          proration_behavior: 'none',
          metadata: { summer_off_from: '' },
        },
      ],
    ])('cancels %s', async (_name, at, sent) => {
      await service.cancelSubscription(live, { at, reason: 'not_using' });
      expect(update).toHaveBeenCalledWith('sub_1', {
        ...sent,
        cancellation_details: { feedback: 'unused' },
        expand,
      });
    });

    it('cancels at once', async () => {
      await service.cancelSubscription(live, { at: 'now' });
      expect(cancel).toHaveBeenCalledWith('sub_1', { expand });
      expect(update).not.toHaveBeenCalled();
    });

    it('takes back either kind of cancel', async () => {
      await service.keepSubscription({ ...live, cancel_at_period_end: true });
      await service.keepSubscription({ ...live, cancel_at: 1 });
      expect(update.mock.calls).toEqual([
        ['sub_1', { cancel_at_period_end: false, expand }],
        ['sub_1', { cancel_at: '', expand }],
      ]);
    });

    it('charges nothing over a summer off, and no part of a month', async () => {
      await service.setSummerOff(live, { from: june, until: august });
      await service.setSummerOff(live, { giveUp: 'now' });
      expect(update.mock.calls).toEqual([
        [
          'sub_1',
          {
            trial_end: august.getTime() / 1000,
            proration_behavior: 'none',
            metadata: { summer_off_from: june.getTime() / 1000 },
            expand,
          },
        ],
        [
          'sub_1',
          {
            trial_end: 'now',
            proration_behavior: 'none',
            metadata: { summer_off_from: '' },
            payment_behavior: 'error_if_incomplete',
            expand,
          },
        ],
      ]);
    });

    it('says so when the card is declined on coming back', async () => {
      update.mockRejectedValueOnce(
        new Stripe.errors.StripeCardError({
          type: 'card_error',
          message: 'Your card was declined.',
        }),
      );
      await expect(
        service.setSummerOff(live, { giveUp: 'now' }),
      ).rejects.toThrow('The card was declined.');
    });

    it('keeps a discount somebody gave the chapter in Stripe', async () => {
      await service.takeHalfOff({ ...live, discounts: ['di_1'] }, 'pro');
      expect(update).toHaveBeenLastCalledWith(
        'sub_1',
        expect.objectContaining({
          discounts: [{ discount: 'di_1' }, { coupon: 'frapp_half_off_month' }],
        }),
      );
    });

    it('makes the half off coupon the first time it is taken', async () => {
      coupons.retrieve.mockRejectedValueOnce(
        stripeInvalidRequestError('resource_missing'),
      );
      await service.takeHalfOff(live, 'pro');
      await service.takeHalfOff(live, 'pro');
      expect(coupons.create).toHaveBeenCalledTimes(1);
      expect(coupons.create).toHaveBeenCalledWith(
        expect.objectContaining({ amount_off: 1950, duration: 'once' }),
        expect.anything(),
      );
      expect(update).toHaveBeenLastCalledWith('sub_1', {
        discounts: [{ coupon: 'frapp_half_off_month' }],
        metadata: { half_off_at: expect.any(Number) },
        expand,
      });
    });

    it("takes half of a council's own month off", async () => {
      coupons.retrieve.mockRejectedValueOnce(
        stripeInvalidRequestError('resource_missing'),
      );
      await service.takeHalfOff(live, 'council');
      expect(coupons.create).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'frapp_council_half_off_month',
          amount_off: 4950,
        }),
        expect.anything(),
      );
    });

    it('moves the date for free months, once a credit', async () => {
      const until = new Date('2028-10-01T10:00:00.000Z');
      const given = { creditId: 'credit-1', until };
      await service.addFreeMonths({ ...live, cancel_at: 5 }, given);
      await service.addFreeMonths(
        { ...live, metadata: { last_credit: 'credit-1' } },
        given,
      );
      expect(update.mock.calls).toEqual([
        [
          'sub_1',
          {
            trial_end: until.getTime() / 1000,
            proration_behavior: 'none',
            // A cancel set for a day moves with it.
            cancel_at: until.getTime() / 1000,
            metadata: { last_credit: 'credit-1', replaces: '' },
            expand,
          },
        ],
      ]);
    });

    it('opens one new subscription for a credit, then ends the old one', async () => {
      const list = jest.fn().mockResolvedValue({ data: [] });
      const create = jest.fn().mockResolvedValue({ id: 'sub_2' });
      const retrieve = jest.fn();
      const voidInvoice = jest.fn();
      stripeMock.subscriptions = { list, create, retrieve, cancel } as any;
      stripeMock.checkout = {
        sessions: { list: jest.fn().mockResolvedValue({ data: [] }) },
      } as any;
      stripeMock.prices = {
        list: jest.fn().mockResolvedValue({
          data: [{ id: 'price_1', lookup_key: 'frapp_pro_year' }],
        }),
      } as any;
      stripeMock.invoices = {
        list: jest.fn().mockResolvedValue({ data: [{ id: 'in_1' }] }),
        voidInvoice,
      } as any;
      const params = {
        chapterId: 'ch-1',
        customerId: 'cus_1',
        plan: 'pro' as const,
        interval: 'year' as const,
        creditId: 'credit-1',
        until: august,
        endsThen: true,
        replaces: 'sub_1',
      };

      await service.restartSubscription(params);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          trial_end: august.getTime() / 1000,
          cancel_at_period_end: true,
          metadata: {
            chapter_id: 'ch-1',
            last_credit: 'credit-1',
            replaces: 'sub_1',
          },
        }),
        { idempotencyKey: 'credit-credit-1' },
      );

      // A second try finds it.
      list.mockResolvedValue({
        data: [
          {
            id: 'sub_2',
            status: 'trialing',
            metadata: { last_credit: 'credit-1' },
          },
        ],
      });
      retrieve.mockResolvedValueOnce({ id: 'sub_2', status: 'trialing' });
      await service.restartSubscription(params);
      expect(create).toHaveBeenCalledTimes(1);

      retrieve.mockResolvedValueOnce({ id: 'sub_1', status: 'past_due' });
      await service.retireSubscription('sub_1');
      retrieve.mockResolvedValueOnce({ id: 'sub_1', status: 'canceled' });
      await service.retireSubscription('sub_1');
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(voidInvoice).toHaveBeenCalledWith('in_1');
    });

    it('voids what an ended plan still owes', async () => {
      stripeMock.invoices = {
        list: jest.fn().mockResolvedValue({ data: [{ id: 'in_1' }] }),
        voidInvoice: jest.fn(),
      } as any;
      await service.voidOpenBills('sub_1');
      expect(stripeMock.invoices.voidInvoice).toHaveBeenCalledWith('in_1');
    });
  });
});
