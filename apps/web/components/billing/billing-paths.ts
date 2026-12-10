/**
 * Where billing lives on web: the Plan and billing row of Chapter settings
 * (#3827). `/billing` is only a redirect now, so Stripe's return URLs point
 * here directly rather than bouncing through it. The path and Stripe's way
 * back are defined once, in `@repo/hooks/plan-billing-settings`, which the
 * new Settings (3F10) sends the same requests from.
 */
import { BILLING_SETTINGS_PATH } from "@repo/hooks/plan-billing-settings";

export {
  BILLING_SETTINGS_PATH,
  billingReturnUrl,
} from "@repo/hooks/plan-billing-settings";

/**
 * The pages Plan and billing's rows open (#6031): the plan table, and the
 * chapter's member invoices while dues is on. Each has a way back to the page.
 */
export const BILLING_SETTINGS_PAGES = ["plan", "invoices"] as const;
export type BillingSettingsPage = (typeof BILLING_SETTINGS_PAGES)[number];

export function isBillingSettingsPage(
  value: string | null | undefined,
): value is BillingSettingsPage {
  return (BILLING_SETTINGS_PAGES as readonly string[]).includes(value ?? "");
}

/** One of Plan and billing's own pages. */
export function billingSettingsPagePath(page: BillingSettingsPage): string {
  return `${BILLING_SETTINGS_PATH}&page=${page}`;
}

/**
 * Routes What's new stands down on, because Stripe and the chapter wizard
 * land there: a modal over the plan panel would cover its "Complete checkout"
 * and its activation wait. Plan and billing is a tab of `/settings`, and the
 * host reads only the pathname (it sits in the shell, outside any Suspense
 * boundary `useSearchParams` would need), so the whole Chapter settings route
 * is quiet. It opens on the next page instead. `/billing` stays for the
 * moment before its redirect runs.
 */
export const CHECKOUT_LANDING_PATHNAMES = ["/billing", "/settings"] as const;
