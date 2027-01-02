"use client";

import { Suspense, useEffect } from "react";
import {
  IDENTITY_COLLISION_COPY,
  isIdentityCollisionError,
} from "@repo/hooks/auth-error-copy";
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import {
  DESKTOP_AUTH_ERROR_PARAM,
  desktopAuthLink,
} from "@/lib/desktop/bridge";
import { useSearchParams } from "@repo/ui/web/page-move";
import { ButtonLink } from "@repo/ui/web/button";
import { Stage } from "./stage";
import { Says } from "./words";

/** What the browser page says while it hands the sign-in to the desktop app. */
export const DESKTOP_SIGN_IN_WORDS = {
  opening: "Opening Frapp.",
  open: "Open Frapp",
  failedTitle: "Sign-in didn't finish.",
  tryAgain: "Try again from the Frapp app.",
} as const;

/**
 * The browser page a desktop app's Google or Apple sign-in ends on (#4841), at
 * the house the sign-in started from. The provider returns to
 * `/auth/desktop`, which sends the browser here with the code under
 * `handoff`, never `code` (the route says why).
 *
 * The session belongs in the desktop app, not this browser: this page
 * exchanges nothing. It opens the app with the code
 * (`frapp-desktop://auth/callback`), and the app finishes the exchange against the verifier it has held since the member pressed
 * the button. The browser asks before it opens another app and may refuse
 * a launch no tap started, so the main button is the same link to press.
 * Slack, Zoom and Linear land on the same kind of page.
 *
 * Reachable signed out: `/desktop-sign-in` is not in `proxy.ts`'s matcher.
 */
export function DesktopSignInPage() {
  return (
    <Suspense fallback={<DesktopSignInFrame link={undefined} />}>
      <DesktopSignInFromAddress />
    </Suspense>
  );
}

function DesktopSignInFromAddress() {
  const params = useSearchParams();
  const link = desktopAuthLink(params);
  const authError = params.get(DESKTOP_AUTH_ERROR_PARAM);

  useEffect(() => {
    if (link) window.location.assign(link);
  }, [link]);

  return (
    <DesktopSignInFrame
      link={link}
      advice={
        // The one failure with its own advice: the email already belongs
        // to another sign-in method.
        authError && isIdentityCollisionError({ code: authError })
          ? IDENTITY_COLLISION_COPY
          : DESKTOP_SIGN_IN_WORDS.tryAgain
      }
    />
  );
}

/**
 * The link into the app or, with no code to hand over, why the sign-in didn't
 * finish.
 */
export function DesktopSignInFrame({
  link,
  advice,
}: {
  /**
   * The app's link with the code, null when the provider sent none, and
   * undefined while the address is still being read (the title alone).
   */
  link: string | null | undefined;
  /** What to do when there is no code; unused while the link opens. */
  advice?: string;
}) {
  const title =
    link === null
      ? DESKTOP_SIGN_IN_WORDS.failedTitle
      : DESKTOP_SIGN_IN_WORDS.opening;
  return (
    <Stage step={title} label={title} view={FRAPP_HOUSE} brand>
      <Says title={title} line={link === null ? advice : null} />
      {link ? (
        <ButtonLink
          label={DESKTOP_SIGN_IN_WORDS.open}
          href={link}
          variant="main"
          wide
        />
      ) : null}
    </Stage>
  );
}
