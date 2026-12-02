"use client";

import React from "react";
import { MemberAvatarPaintContext, memberAvatarPaintByHue } from "@repo/hooks";
import { memberAvatarTint } from "@repo/theme/member-avatar-tint";
import { QueryProvider } from "@/lib/providers/query-provider";
import { FrappProvider } from "@/lib/providers/frapp-client-provider";
import { NetworkProvider } from "@/lib/providers/network-provider";
import { AnalyticsProvider } from "@/lib/providers/analytics-provider";
import { ObservabilityIdentityProvider } from "@/lib/providers/observability-identity-provider";

/*
 * No theme provider: Signet is dark-only (`spec/ui/brand-identity.md` §1), so
 * the `next-themes` light/dark/system machinery left with the #920 reskin.
 * The single `:root` block in `packages/theme/src/signet.css` is the theme.
 */
/**
 * The legacy tree's paint for a member with no photo: the member's hue at 14%
 * over the card. `@repo/hooks` says whose face it is and reads no theme, so
 * each UI tree hands it its own paint (#6515). This root still wraps the new
 * tree (`spec/ui/cutover.md` § What the switch shows in Stage 0), which mounts
 * its own paint over this one in `app/(frapp)/x/layout.tsx`
 * (`frapp/face-paint.tsx`).
 */
const LEGACY_MEMBER_AVATAR_PAINT = memberAvatarPaintByHue(memberAvatarTint);

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <MemberAvatarPaintContext value={LEGACY_MEMBER_AVATAR_PAINT}>
      <AppProvidersInner>{children}</AppProvidersInner>
    </MemberAvatarPaintContext>
  );
}

function AppProvidersInner({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <FrappProvider>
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
