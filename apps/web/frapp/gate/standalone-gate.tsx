"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { PreviewGate } from "../preview-gate";
import { FrappRoot } from "../root/frapp-root";

/**
 * The root and gate of the new Frapp's pages outside the shell
 * (`app/(frapp)/(standalone)/x/`): Start a council, and joining (`/join`,
 * `/welcome`; Cutover 4.2, #6560).
 *
 * Signed in, it is the new tree's root and the preview switch, as every
 * other page has. Signed out, the switch can't be read (it lives on the
 * account), so the page draws on the cookie alone with nothing of an
 * account read: the one signed-out visit that reaches a page here is an
 * invite link, which the proxy lets through to `/join` so the invite's
 * house shows before sign-in (`isInviteVisit` in `proxy.ts`); every other
 * address here the proxy signs in first. What a signed-out visitor sees here
 * is the invite card (public, token-scoped, `POST /v1/invites/details`): on a
 * live link, the members' faces and initials in the house, and the sharer's
 * first name, last initial and office; never a member's full name.
 */
export function StandaloneGate({
  preview = true,
  children,
}: {
  /**
   * False on a page served to every browser (`OPEN_ROUTES` in
   * `frapp/preview.js`, the bid page): signed in, it reads the account but
   * never asks the switch, whose refusal would send the member to an
   * address today's app has no page at.
   */
  preview?: boolean;
  children: ReactNode;
}) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void createSupabaseBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        if (live) setSignedIn(Boolean(data.session));
      })
      .catch(() => {
        if (live) setSignedIn(false);
      });
    return () => {
      live = false;
    };
  }, []);

  if (signedIn === null) return null;
  if (!signedIn) return <FrappRoot account={false}>{children}</FrappRoot>;
  if (!preview) return <FrappRoot>{children}</FrappRoot>;
  return (
    <FrappRoot>
      <PreviewGate>{children}</PreviewGate>
    </FrappRoot>
  );
}
