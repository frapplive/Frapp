import Stripe from 'stripe';

/**
 * The Stripe API version every request is made with (#1022). Without one the
 * SDK picks its own, so a dependency bump could change a response's shape
 * with nothing in the diff to say so. The type allows only the version the
 * installed SDK is typed for, so a bump fails to compile here until someone
 * reads what changed and moves it.
 *
 * It says nothing about webhook payloads: those follow the endpoint's own
 * version (`docs/ops/deployment/integrations.md` § 7.1).
 */
export const STRIPE_API_VERSION = '2026-12-16.endive' as const;

export function createStripeClient(
  secretKey: string,
  options: Pick<Stripe.StripeConfig, 'timeout' | 'maxNetworkRetries'> = {},
): Stripe {
  return new Stripe(secretKey, { ...options, apiVersion: STRIPE_API_VERSION });
}
