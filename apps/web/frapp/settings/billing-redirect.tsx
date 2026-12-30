"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useMyPermissions } from "@repo/hooks";
import { BILLING_SETTINGS_PATH } from "@repo/hooks/billing-paths";
import { oldSettingsAddressTarget } from "@repo/hooks/settings-old-links";
import { can } from "@repo/validation";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * Where `/billing` sends a viewer in the new Frapp (#7918), as today's
 * `components/billing/billing-redirect.tsx` does, which the flip deletes:
 *
 * - **`billing:view`**: Plan and billing, with a Stripe return's
 *   `?checkout=` carried to its activation wait.
 * - **Anyone else**: chat. Member invoices have no front end (Paul,
 *   2026-12-14, #7928).
 * - **Permissions that failed to load**: Plan and billing, which fails open
 *   on unknown permissions and says what it can't read, where guessing
 *   "member" would hide the plan from a treasurer.
 *
 * Client-side because the permission set is a client read.
 */
export function billingRedirectTarget(
  permissions: readonly string[] | undefined,
  failed: boolean,
  checkout: string | null,
): string {
  if (!failed && !can("billing:view", permissions ?? [])) return "/chat";
  // Plan and billing, where today's Chapter settings address for it opens.
  const page = oldSettingsAddressTarget(BILLING_SETTINGS_PATH) ?? "/settings";
  if (!checkout) return page;
  return `${page}${page.includes("?") ? "&" : "?"}checkout=${encodeURIComponent(checkout)}`;
}

export function BillingRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const permissions = useMyPermissions();
  const checkout = searchParams.get("checkout");
  useEffect(() => {
    if (permissions.isPending) return;
    router.replace(
      billingRedirectTarget(
        permissions.data?.permissions,
        permissions.isError,
        checkout,
      ),
    );
  }, [
    checkout,
    permissions.data,
    permissions.isError,
    permissions.isPending,
    router,
  ]);
  return <BillingWait />;
}

/** As today's: a loading shape while permissions load, never a blank pane. */
export function BillingWait() {
  return (
    <Skeleton label="Loading Plan and billing">
      <SkeletonRow lead="none" />
      <SkeletonRow lead="none" />
    </Skeleton>
  );
}
