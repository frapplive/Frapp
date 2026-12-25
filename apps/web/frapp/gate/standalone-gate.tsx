"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useStarted } from "../root/use-started";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { FrappRoot } from "../root/frapp-root";

/**
 * The root and gate of the new Frapp's pages outside the shell
 * (`app/(frapp)/(standalone)/`): Start a council, and joining (`/join`,
 * `/welcome`; Cutover 4.2, #6560), and the council review
 * (`app/(frapp)/(open)/`, #8756).
 *
 * Signed in, it is the new tree's root, as every other page has. Signed
 * out, the page draws with nothing of an account read: sign-in, and an
 * invite link, which the proxy lets through to `/join` so the invite's
 * house shows before sign-in (`isInviteVisit` in `proxy.ts`); every other
 * address here the proxy signs in first. What a signed-out visitor sees here
 * is the invite card (public, token-scoped, `POST /v1/invites/details`): on a
 * live link, the members' faces and initials in the house, and the sharer's
 * first name, last initial and office; never a member's full name.
 */
export function StandaloneGate({ children }: { children: ReactNode }) {
  // Here, not only in the root below: the session can take its time.
  useStarted();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const { auth } = createSupabaseBrowserClient();
    void auth
      .getSession()
      .then(({ data }) => {
        if (live) setSignedIn(Boolean(data.session));
      })
      .catch(() => {
        if (live) setSignedIn(false);
      });
    // A code by email signs this page in where it stands.
    const { data } = auth.onAuthStateChange((_event, session) => {
      if (live) setSignedIn(Boolean(session));
    });
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
  }, []);

  if (signedIn === null) return null;
  // One root either way, so signing in doesn't start the page again.
  return <FrappRoot account={signedIn}>{children}</FrappRoot>;
}
