import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import Stripe from 'stripe';
import { StripePriceConsistencyService } from './stripe-price-consistency.service';
import { StripePriceAccountMismatchError } from './stripe-price-consistency';

jest.mock('stripe');

const StripeCtor = Stripe as unknown as jest.Mock;

const REAL_SECRET = 'sk_test_consistency_gate_ok';
const MONTHLY = {
  lookup_key: 'frapp_pro_monthly',
  unit_amount: 39_00,
  currency: 'usd',
  recurring: { interval: 'month', interval_count: 1 },
};
const YEARLY = {
  lookup_key: 'frapp_pro_yearly',
  unit_amount: 390_00,
  currency: 'usd',
  recurring: { interval: 'year', interval_count: 1 },
};
const COUNCIL = [
  { ...MONTHLY, lookup_key: 'frapp_council_monthly', unit_amount: 99_00 },
  { ...YEARLY, lookup_key: 'frapp_council_yearly', unit_amount: 990_00 },
];

describe('StripePriceConsistencyService', () => {
  const list = jest.fn();
  let warn: jest.SpyInstance;
  let errorLog: jest.SpyInstance;

  beforeEach(() => {
    list.mockReset();
    StripeCtor.mockReset();
    StripeCtor.mockImplementation(() => ({
      prices: { list },
    }));
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    errorLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function serviceWith(secret: string): StripePriceConsistencyService {
    const config = {
      get: jest.fn((key: string) =>
        key === 'STRIPE_SECRET_KEY' ? secret : undefined,
      ),
    } as unknown as ConfigService;
    return new StripePriceConsistencyService(config);
  }

  it('does not call Stripe when the secret is a placeholder', async () => {
    const service = serviceWith('sk_test_ci_not_real');

    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect(StripeCtor).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });

  it('passes when the account sells every Price as the app does', async () => {
    list.mockResolvedValue({ data: [...COUNCIL, YEARLY, MONTHLY] });
    const service = serviceWith(REAL_SECRET);

    await expect(service.assertConfiguredPrice()).resolves.toBeUndefined();
    expect(StripeCtor).toHaveBeenCalledWith(
      REAL_SECRET,
      expect.objectContaining({
        timeout: 8_000,
        maxNetworkRetries: 0,
      }),
    );
    expect(list).toHaveBeenCalledWith({
      lookup_keys: [
        'frapp_pro_monthly',
        'frapp_pro_yearly',
        'frapp_council_monthly',
        'frapp_council_yearly',
      ],
      active: true,
    });
  });

  it("refuses boot, keeping Stripe's reason, when Stripe rejects the read", async () => {
    list.mockRejectedValue({
      code: 'resource_missing',
      type: 'invalid_request_error',
      message: 'No such price',
      param: 'id',
    });
    const service = serviceWith(REAL_SECRET);

    const thrown = await service
      .onModuleInit()
      .catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(StripePriceAccountMismatchError);
    // The Stripe error rides on `cause`, normalized, so the readiness 503 can
    // tell this fault from a revoked key in Sentry (#2131).
    expect((thrown as Error).cause).toMatchObject({
      name: 'NonErrorThrowable',
      code: 'resource_missing',
    });
    // The public /health/ready body names only this (#2999).
    expect((thrown as StripePriceAccountMismatchError).category).toBe(
      'resource_missing',
    );
    // With the body reduced to that category, this log line is where the
    // lookup keys and Stripe's own reason survive, next to the request id.
    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining('frapp_pro_monthly, frapp_pro_yearly'),
    );
    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining('resource_missing: No such price'),
    );
  });

  it.each([
    ['is missing or inactive', [MONTHLY], 'price_missing'],
    [
      'costs something else than the app says',
      [MONTHLY, { ...YEARLY, unit_amount: 400_00 }],
      'price_differs',
    ],
  ])('refuses boot when a Price %s', async (_label, data, code) => {
    list.mockResolvedValue({ data });
    const service = serviceWith(REAL_SECRET);

    const thrown = await service
      .assertConfiguredPrice()
      .catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(StripePriceAccountMismatchError);
    // No Stripe error to carry, so the variant is named by `code` instead.
    expect(thrown).toMatchObject({ code });
    expect((thrown as Error).cause).toBeUndefined();
    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining('lookup key frapp_pro_yearly'),
    );
  });

  it('does not refuse boot on a transient Stripe error', async () => {
    list.mockRejectedValue({
      type: 'api_error',
      name: 'StripeConnectionError',
      message: 'stripe is unreachable',
    });
    const service = serviceWith(REAL_SECRET);

    await expect(service.assertConfiguredPrice()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
