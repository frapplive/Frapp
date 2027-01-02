"use client";

import type { ReactNode } from "react";
import { holdFoundingChoice } from "@repo/hooks/founding";
import { stagedFiles } from "@/lib/chat/staged-files";
import { AnalyticsProvider } from "@/lib/providers/analytics-provider";
import { FrappProvider } from "@/lib/providers/frapp-client-provider";
import { NetworkProvider } from "@/lib/providers/network-provider";
import { ObservabilityIdentityProvider } from "@/lib/providers/observability-identity-provider";
import { QueryProvider } from "@/lib/providers/query-provider";
import { FacePaint } from "../face-paint";
import { ShapeStyle } from "../shape";
import { placeInThisTab } from "../start/find/kept-place";
import { useStarted } from "./use-started";

/**
 * The new Frapp's own root (#6447): everything a page under it reads from
 * context, mounted here and nowhere above. Until this existed the current
 * app's root wrapped the new tree and handed these over, which no import
 * rule could see (`spec/ui/cutover.md` § The fence).
 *
 * The session, the API client, the query client and the reporting are the
 * plumbing both apps share: one sign-in and one stored chapter serve a
 * tester who moves between the two, so they are one implementation, opened
 * to the new tree by name in the fence (`WEB_PLUMBING` in
 * `scripts/dependency-cruiser.cjs`). Everything that is drawn is the new
 * tree's own: the face paint and the member's density here,
 * the toaster and the layer host in the `Window`, the connection line in
 * the shell.
 *
 * The order is the current root's, for the same reasons: the session
 * provider needs the query client, reporting needs the session's client,
 * and the connection state sits innermost so everything under it can read
 * it.
 */
export function FrappRoot({
  account = true,
  children,
}: {
  /**
   * False on the public pages (#7422), opened with no account: nothing here
   * reads the member's own settings, whose 401 would otherwise go to the
   * rejected-session check.
   */
  account?: boolean;
  children: ReactNode;
}) {
  useStarted();
  return (
    <QueryProvider>
      <FrappProvider onAccountSwap={forgetLastAccount}>
        <ObservabilityIdentityProvider>
          <AnalyticsProvider>
            <NetworkProvider>
              <FacePaint>{children}</FacePaint>
              {/* The member's density (#6720). */}
              <ShapeStyle account={account} />
            </NetworkProvider>
          </AnalyticsProvider>
        </ObservabilityIdentityProvider>
      </FrappProvider>
    </QueryProvider>
  );
}

/**
 * What this tree keeps outside React for one account: the files still going
 * up, which would be sent as the next, the chapter picked to start, which the
 * next would found under its own name, and the search it was picked from.
 */
function forgetLastAccount() {
  stagedFiles.dropAll();
  holdFoundingChoice(null);
  placeInThisTab.write(null);
}
