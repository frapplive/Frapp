import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createStripeClient } from './stripe-client';
import {
  isStripePriceMisconfigurationError,
  shouldSkipStripePriceConsistency,
  SOLD_PRICES,
  StripePriceAccountMismatchError,
  wrongPrice,
} from './stripe-price-consistency';
import { toReportableError } from '../observability/reportable-error';

const PRICE_LIST_TIMEOUT_MS = 8_000;

@Injectable()
export class StripePriceConsistencyService implements OnModuleInit {
  private readonly logger = new Logger(StripePriceConsistencyService.name);

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    await this.assertConfiguredPrice();
  }

  /**
   * Find every plan's Prices with the configured secret. Throws
   * {@link StripePriceAccountMismatchError} when one is missing, inactive or
   * sold for another amount. Placeholder secrets return without calling
   * Stripe. Transient Stripe errors are logged and swallowed so a network blip
   * cannot cancel a deploy; `/health` liveness never calls this.
   */
  async assertConfiguredPrice(): Promise<void> {
    const secret = this.config.get<string>('STRIPE_SECRET_KEY');
    if (shouldSkipStripePriceConsistency(secret) || !secret) {
      return;
    }

    const lookupKeys = SOLD_PRICES.map(({ lookupKey }) => lookupKey);
    try {
      const stripe = createStripeClient(secret, {
        timeout: PRICE_LIST_TIMEOUT_MS,
        maxNetworkRetries: 0,
      });
      const { data } = await stripe.prices.list({
        lookup_keys: lookupKeys,
        active: true,
      });
      const wrong = wrongPrice(data);
      if (wrong) {
        const err = new StripePriceAccountMismatchError(
          wrong.lookupKey,
          wrong.reason,
          { code: wrong.code },
        );
        // caught-failure-exempt: rethrown; boot failure is captured in main.ts, a readiness 503 by AllExceptionsFilter
        this.logger.error(err.message);
        throw err;
      }
    } catch (error) {
      if (error instanceof StripePriceAccountMismatchError) {
        throw error;
      }
      if (isStripePriceMisconfigurationError(error)) {
        const reason = stripeReason(error);
        // The Stripe error rides along as `cause`, so a missing Price and a
        // revoked key stay two Sentry issues when the readiness check 503s.
        const err = new StripePriceAccountMismatchError(
          lookupKeys.join(', '),
          reason,
          { cause: toReportableError(error) },
        );
        // caught-failure-exempt: rethrown; boot failure is captured in main.ts, a readiness 503 by AllExceptionsFilter
        this.logger.error(err.message);
        throw err;
      }
      const detail =
        error instanceof Error ? error.message : 'unknown Stripe error';
      this.logger.warn(
        `Stripe price consistency check skipped after a transient error (${detail}); not refusing boot`,
      );
    }
  }
}

function stripeReason(error: unknown): string {
  if (!error || typeof error !== 'object') return 'Stripe rejected the Price';
  const candidate = error as { code?: unknown; message?: unknown };
  const code =
    typeof candidate.code === 'string' ? candidate.code : 'unknown_code';
  const message =
    typeof candidate.message === 'string' ? candidate.message : 'no message';
  return `${code}: ${message}`;
}
