import { BILLING_SETTINGS_PATH } from "@repo/validation";

/**
 * Plan and billing's addresses, with no React and no reads, so both the new
 * Settings (`./plan-billing-settings`, which re-exports these) and today's
 * web (`apps/web/components/billing/billing-paths.ts`) use the one copy.
 */

/**
 * Today's Plan and billing (#3827). Stripe's returns land here, so the
 * request each Stripe call sends is the one today's page sends; with the new
 * app on, the address opens the new Plan and billing with `checkout` carried
 * (`settings-old-links.ts`), and either page runs the wait for Stripe's
 * webhook (#860; `./checkout-return`).
 */
export { BILLING_SETTINGS_PATH };

/**
 * Stripe's way back: Checkout's success and cancel URLs, the Portal's return
 * from paying (`returned`) and from anything else (`changed`).
 */
export function billingReturnUrl(
  origin: string,
  checkout: "success" | "cancelled" | "returned" | "changed",
): string {
  return `${origin}${BILLING_SETTINGS_PATH}&checkout=${checkout}`;
}
