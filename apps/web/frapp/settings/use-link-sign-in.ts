import { useState } from "react";
import {
  SIGN_IN_LINK_COPY,
  signInMethodLabel,
  type LinkableSignInMethodKey,
} from "@repo/hooks";
import { describeIdentityLinkError } from "@repo/hooks/auth-error-copy";
import { errorToast } from "@repo/ui/web/toast";
import { startWebLink } from "@/lib/auth/link-identity";
import { desktopBridge } from "@/lib/desktop/bridge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Links Google or Apple to the member's account (#2223): the page goes there
 * and comes back to Settings > Account, which says how it ended.
 */
export function useLinkSignIn() {
  const [linking, setLinking] = useState<LinkableSignInMethodKey | null>(null);

  async function link(provider: LinkableSignInMethodKey) {
    const label = signInMethodLabel(provider);
    setLinking(provider);
    let failure: unknown;
    try {
      const { error } = await startWebLink(
        createSupabaseBrowserClient(),
        provider,
        window.location.origin,
      );
      // Without an error the page is on its way to the provider.
      if (!error) return;
      failure = error;
    } catch (error) {
      failure = error;
    }
    setLinking(null);
    errorToast({
      line: `${SIGN_IN_LINK_COPY.linkFailedTitle(label)}. ${describeIdentityLinkError(failure, label)}`,
      track: "account-page: link failed title",
    });
  }

  return {
    link,
    linking,
    // The desktop app can't show Google's or Apple's page (both refuse
    // embedded windows), so Link is held there with the reason.
    unmet:
      desktopBridge() === null ? null : SIGN_IN_LINK_COPY.desktopLinkReason,
  };
}
