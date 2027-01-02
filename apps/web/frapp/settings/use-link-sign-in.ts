import { useState } from "react";
import {
  SIGN_IN_LINK_COPY,
  signInMethodLabel,
  type LinkableSignInMethodKey,
} from "@repo/hooks";
import { describeIdentityLinkError } from "@repo/hooks/auth-error-copy";
import { errorToast, toast } from "@repo/ui/web/toast";
import { startWebLink } from "@/lib/auth/link-identity";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useSignInLinkReturn } from "@/lib/linked-apps/returns";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const TRACK = "account-page: link failed title";
const failedLine = (label: string, error: unknown) =>
  `${SIGN_IN_LINK_COPY.linkFailedTitle(label)}. ${describeIdentityLinkError(error, label)}`;

/**
 * Links Google or Apple to the member's account (#2223): the page goes there
 * and comes back to where Link was pressed. A page that offers it calls
 * `useLinkSignInReturn` too, which says how it ended.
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
        new URL(window.location.href),
      );
      // Without an error the page is on its way to the provider.
      if (!error) return;
      failure = error;
    } catch (error) {
      failure = error;
    }
    setLinking(null);
    errorToast({ line: failedLine(label, failure), track: TRACK });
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

/** Says, once, how a Link that just came back to this page ended. */
export function useLinkSignInReturn() {
  useSignInLinkReturn(({ label, failure }) =>
    (failure ? errorToast : toast)({
      line: failure
        ? failedLine(label, { code: failure })
        : SIGN_IN_LINK_COPY.linked(label),
      track: TRACK,
    }),
  );
}
