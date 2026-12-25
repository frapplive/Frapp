import { BILLING_INTERVALS, BILLING_PLANS } from '@repo/validation';

/**
 * Fail-closed Stripe Price / account consistency.
 *
 * Checkout finds each plan's Prices by lookup key (`BILLING_PLANS`), and an
 * account without them (a new sandbox, a key from an old org) would boot and
 * then fail at a chapter's checkout — FRAPP-API-4. Reading them with
 * `STRIPE_SECRET_KEY` is the gate mocked billing tests cannot provide.
 * Canonical footgun:
 * `docs/internal/environment/ENV_REFERENCE.md` § Core App Secrets.
 *
 * Skip only the placeholder secrets this repo already uses when it does not
 * talk to Stripe (CI image boot, E2E, OpenAPI export, cloud sandbox, unit
 * fixtures). A real-looking `sk_test_` / `sk_live_` is validated even in
 * development.
 */

export const STRIPE_PRICE_ACCOUNT_MISMATCH_MESSAGE =
  "STRIPE_SECRET_KEY's Stripe account must hold every plan's Prices — see frapp-internal/services/stripe.mdx";

/**
 * Exact secrets the repo plants so Nest can boot without Stripe. Keep in lockstep
 * with `apps/api/test/setup-e2e.ts`, `.github/workflows/ci.yml` (docker /health),
 * `scripts/cloud-sandbox-up.sh`, `scripts/check-api-contract-drift.mjs`, and
 * `stripe.service.spec.ts`.
 */
const PLACEHOLDER_STRIPE_SECRETS = new Set([
  'sk_test_dummy',
  'sk_test_ci_not_real',
  'sk_test_placeholder_cloud_sandbox',
  'placeholder_value',
  'test_secret_key',
]);

const PLACEHOLDER_SECRET_MARKERS = [
  'dummy',
  'placeholder',
  'not_real',
] as const;

/** Every Price the app sells. */
export const SOLD_PRICES = Object.values(BILLING_PLANS).flatMap(({ prices }) =>
  BILLING_INTERVALS.map((interval) => ({ interval, ...prices[interval] })),
);

/** What this check reads off a Stripe Price. */
export interface PriceFacts {
  lookup_key: string | null;
  unit_amount: number | null;
  currency: string;
  recurring: { interval: string; interval_count: number } | null;
}

/**
 * The first Price the account doesn't hold as the app sells it, or null when
 * all are right. The amount is checked because the app
 * prints `BILLING_PLANS` beside the button and Stripe charges its own.
 */
export function wrongPrice(prices: readonly PriceFacts[]): {
  lookupKey: string;
  code: 'price_missing' | 'price_differs';
  reason: string;
} | null {
  for (const { interval, cents, lookupKey } of SOLD_PRICES) {
    const price = prices.find((p) => p.lookup_key === lookupKey);
    if (!price) {
      return {
        lookupKey,
        code: 'price_missing',
        reason: 'no active Price has this lookup key',
      };
    }
    if (
      price.unit_amount !== cents ||
      price.currency !== 'usd' ||
      price.recurring?.interval !== interval ||
      price.recurring.interval_count !== 1
    ) {
      return {
        lookupKey,
        code: 'price_differs',
        reason: `the app sells ${cents} usd cents every ${interval}, Stripe has ${price.unit_amount} ${price.currency} every ${price.recurring?.interval_count ?? 0} ${price.recurring?.interval ?? 'one time'}`,
      };
    }
  }
  return null;
}

export class StripePriceAccountMismatchError extends Error {
  /**
   * Which misconfiguration this is, when no Stripe error says so (`cause`).
   *
   * The readiness 503 reports this error as its cause, and every variant is
   * thrown from one method, so Sentry's grouping sees the same class over the
   * same frames. `errorFingerprint` keys on `code` and on the Stripe error in
   * `cause` to keep a missing Price, a revoked key and an inactive Price apart
   * (#2131). The message already names the fault for a human.
   */
  readonly code?: string;

  constructor(
    lookupKey: string,
    reason: string,
    options: { cause?: unknown; code?: string } = {},
  ) {
    super(
      `${STRIPE_PRICE_ACCOUNT_MISMATCH_MESSAGE} (${reason}; lookup key ${lookupKey})`,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = 'StripePriceAccountMismatchError';
    if (options.code !== undefined) this.code = options.code;
  }

  /**
   * A fixed, non-secret name for the fault, safe for a public response body
   * (`/health/ready`, #2999): this error's own `code`, else the Stripe error
   * code or API type in `cause` (`resource_missing`, `api_key_expired`,
   * `authentication_error`), else `misconfigured`. Those tell an operator
   * whether to fix the Price or rotate the key. The message is never
   * public: it holds Stripe's raw text, which for
   * a revoked key names its type and last four characters.
   */
  get category(): string {
    if (this.code !== undefined) return this.code;
    for (const field of ['code', 'rawType', 'type'] as const) {
      const value = stripeErrorField(this.cause, field);
      if (value && STRIPE_CATEGORY_SHAPE.test(value)) return value;
    }
    return 'misconfigured';
  }
}

/**
 * Stripe's error codes and API types are lowercase snake_case enums. Anything
 * else (a class name, free text from a shim) falls through to `misconfigured`
 * rather than reaching a public body.
 */
const STRIPE_CATEGORY_SHAPE = /^[a-z][a-z_]{0,63}$/;

export function shouldSkipStripePriceConsistency(
  secret: string | undefined | null,
): boolean {
  if (typeof secret !== 'string') return true;
  const trimmed = secret.trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_STRIPE_SECRETS.has(trimmed)) return true;

  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_SECRET_MARKERS.some((marker) => lower.includes(marker))) {
    return true;
  }

  return !/^sk_(test|live)_/.test(trimmed);
}

function stripeErrorField(
  error: unknown,
  field: 'code' | 'type' | 'rawType' | 'name',
): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const value = (error as Record<string, unknown>)[field];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Misconfiguration, not a Stripe blip: wrong/missing Price, inactive Price's
 * retrieve still succeeds — callers handle `active` separately — or a secret
 * that Stripe will not authenticate.
 *
 * Reads `rawType` as well as `type`. stripe-node's `StripeError` constructor
 * does `this.type = type || this.constructor.name` and keeps the API's own
 * value on `rawType`, so a real 401 arrives as `type: 'StripeAuthenticationError'`
 * and the `authentication_error` comparison below never matched. Rotating
 * `STRIPE_SECRET_KEY` in Stripe without updating Infisical was therefore
 * classified transient by both boot guards: "not refusing boot", deploy green,
 * every Stripe call 401ing at runtime — the failure this predicate exists to
 * make loud. Both spellings are checked because `rawType` is stripe-node's and
 * a hand-built error object in a test or a fetch shim may only set `type`.
 */
const MISCONFIGURATION_ERROR_TYPES = new Set([
  'authentication_error',
  'invalid_request_error',
  // Class names, for the same errors as stripe-node actually constructs them.
  'StripeAuthenticationError',
  'StripePermissionError',
  'StripeInvalidRequestError',
]);

export function isStripePriceMisconfigurationError(error: unknown): boolean {
  const code = stripeErrorField(error, 'code');
  if (code === 'resource_missing') return true;
  for (const field of ['rawType', 'type'] as const) {
    const value = stripeErrorField(error, field);
    if (value && MISCONFIGURATION_ERROR_TYPES.has(value)) return true;
  }
  return false;
}
