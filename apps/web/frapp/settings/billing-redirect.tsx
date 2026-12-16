"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMyPermissions } from "@repo/hooks";
import { BILLING_SETTINGS_PATH } from "@repo/hooks/billing-paths";
import {
  oldSettingsWebLink,
  oldSettingsWebPath,
} from "@repo/hooks/settings-old-links";
import { can } from "@repo/validation";

/**
 * Plan and billing in the new Settings, where today's Chapter settings
 * address for it opens (`BILLING_SETTINGS_PATH`, as `flip-map.ts`'s
 * `settingsTarget` reads it).
 */
function billingPagePath(): string {
  const query = Object.fromEntries(
    new URL(BILLING_SETTINGS_PATH, "https://frapp.invalid").searchParams,
  );
  const link = oldSettingsWebLink(query);
  return link && link.to !== "today" ? oldSettingsWebPath(link) : "/settings";
}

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
  const page = billingPagePath();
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
  return null;
}
