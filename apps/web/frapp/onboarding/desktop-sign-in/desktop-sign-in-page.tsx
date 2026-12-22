"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { isIdentityCollisionError } from "@repo/hooks/auth-error-copy";
import { IDENTITY_COLLISION_COPY } from "@/lib/auth/oauth";
import {
  DESKTOP_AUTH_ERROR_PARAM,
  desktopAppName,
  desktopAuthLink,
} from "@/lib/desktop/bridge";
import { Button } from "../../ui/button";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";

/** What the browser page says while it hands the sign-in to the desktop app. */
export const DESKTOP_SIGN_IN_WORDS = {
  opening: (app: string) => `Opening ${app}.`,
  open: (app: string) => `Open ${app}`,
  closeTab: "You can close this tab once the app is open.",
  failedTitle: "Sign-in didn't finish.",
  tryAgain: (app: string) => `Go back to the ${app} app and try again.`,
} as const;

/**
 * The browser page a desktop app's Google or Apple sign-in ends on (ADR-29
 * decision 5, #4841), in the new look: the gold house sign-in draws, since
 * Frapp doesn't know the chapter here either. The provider returns to
 * `/auth/desktop`, which sends the browser here with the code under
 * `handoff`, never `code` (the route says why).
 *
 * The session belongs in the desktop app, not this browser: this page
 * exchanges nothing. It opens the app with the code
 * (`frapp-desktop://auth/callback`, or Frapp Staging's
 * `frapp-desktop-staging://` on the staging origin), and the app finishes
 * the exchange against the verifier it has held since the member pressed
 * the button. The browser asks before it opens another app and may refuse
 * a launch no tap started, so the main button is the same link to press.
 * Slack, Zoom and Linear land on the same kind of page.
 *
 * Reachable signed out: `/desktop-sign-in` is not in `proxy.ts`'s matcher.
 */
export function DesktopSignInPage() {
  return (
    <Suspense
      fallback={<DesktopSignInFrame link={undefined} appName="Frapp" />}
    >
      <DesktopSignInFromAddress />
    </Suspense>
  );
}

function DesktopSignInFromAddress() {
  const params = useSearchParams();
  // Read in the browser only (`useSearchParams` puts this under Suspense,
  // which the browser draws): the host picks which desktop app the link
  // opens, and the page names that app, since a member may have both
  // installed.
  const [hostname] = useState(() =>
    typeof window === "undefined" ? "" : window.location.hostname,
  );
  const link = desktopAuthLink(params, hostname);
  const appName = desktopAppName(hostname);
  const authError = params.get(DESKTOP_AUTH_ERROR_PARAM);

  useEffect(() => {
    if (link) window.location.assign(link);
  }, [link]);

  return (
    <DesktopSignInFrame
      link={link}
      appName={appName}
      advice={
        // The one failure with its own advice: the email already belongs
        // to another sign-in method.
        authError && isIdentityCollisionError({ code: authError })
          ? IDENTITY_COLLISION_COPY
          : DESKTOP_SIGN_IN_WORDS.tryAgain(appName)
      }
    />
  );
}

/**
 * The house, the title and either the link into the app or, with no code
 * to hand over, why the sign-in didn't finish.
 */
export function DesktopSignInFrame({
  link,
  appName,
  advice,
}: {
  /**
   * The app's link with the code, null when the provider sent none, and
   * undefined while the address is still being read (the title alone).
   */
  link: string | null | undefined;
  appName: string;
  /** What to do when there is no code; unused while the link opens. */
  advice?: string;
}) {
  const title =
    link === null
      ? DESKTOP_SIGN_IN_WORDS.failedTitle
      : DESKTOP_SIGN_IN_WORDS.opening(appName);
  return (
    <JoinFrame
      label={title}
      heading={
        <JoinHeading gold eyebrow={SIGN_IN_WORDS.eyebrow} title={title} />
      }
      house={(width) => <House state="empty" width={width} />}
      panel={
        link === undefined ? null : link ? (
          <>
            <Button asChild variant="main" className="fr:w-full">
              <a href={link}>{DESKTOP_SIGN_IN_WORDS.open(appName)}</a>
            </Button>
            <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
              {DESKTOP_SIGN_IN_WORDS.closeTab}
            </p>
          </>
        ) : (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">{advice}</p>
        )
      }
    />
  );
}
