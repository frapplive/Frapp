"use client";

import React from "react";
import { MemberAvatarPaintContext, memberAvatarPaintByHue } from "@repo/hooks";
import { memberAvatarTint } from "@repo/theme/member-avatar-tint";
import { QueryProvider } from "@/lib/providers/query-provider";
import { FrappProvider } from "@/lib/providers/frapp-client-provider";
import { NetworkProvider } from "@/lib/providers/network-provider";
import { AnalyticsProvider } from "@/lib/providers/analytics-provider";
import { ObservabilityIdentityProvider } from "@/lib/providers/observability-identity-provider";
import { endBulkSessions } from "@/lib/backwork-bulk/session";

/*
 * No theme provider: Signet is dark-only (`spec/ui/brand-identity.md` §1), so
 * the `next-themes` light/dark/system machinery left with the #920 reskin.
 * The single `:root` block in `packages/theme/src/signet.css` is the theme.
 */
/**
 * The legacy tree's paint for a member with no photo: the member's hue at 14%
 * over the card. `@repo/hooks` says whose face it is and reads no theme, so
 * each UI tree hands it its own paint (#6515). The new tree has its own root
 * since #6447 and mounts its own paint there (`frapp/root/frapp-root.tsx`);
 * this one is mounted for the current app only (`app/current-app-root.tsx`).
 */
const LEGACY_MEMBER_AVATAR_PAINT = memberAvatarPaintByHue(memberAvatarTint);

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <MemberAvatarPaintContext value={LEGACY_MEMBER_AVATAR_PAINT}>
      <AppProvidersInner>{children}</AppProvidersInner>
    </MemberAvatarPaintContext>
  );
}

/**
 * Every bulk backwork upload batch but the new account's: the page may
 * already have made one for it in this commit, and that one stays. It is this
 * root's to end, not the session provider's, which the new Frapp's root also
 * mounts and which must not lead to this app's UI (#6447).
 */
function endBulkBatchesOfOtherAccounts(authUserId: string | null): void {
  endBulkSessions({ except: authUserId });
}

function AppProvidersInner({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <FrappProvider onAccountSwap={endBulkBatchesOfOtherAccounts}>
        {/* Inside FrappProvider because it needs the authenticated client;
            it renders no UI, so its position is otherwise immaterial. */}
        <ObservabilityIdentityProvider>
          <AnalyticsProvider>
            <NetworkProvider>{children}</NetworkProvider>
          </AnalyticsProvider>
        </ObservabilityIdentityProvider>
      </FrappProvider>
    </QueryProvider>
  );
}
