"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  maskEmail,
  SIGN_IN_WORDS,
  type SignInPlace,
} from "@repo/hooks/sign-in";
import { desktopBridge } from "@/lib/desktop/bridge";
import {
  EMAIL_CONFIRMED_AUTH_ERROR,
  describeAuthError,
  describeAuthErrorTitle,
  resolveRedirectPath,
} from "@/lib/auth/redirect";
import {
  SESSION_ENDED_PARAM,
  SESSION_ENDED_VALUE,
} from "@/lib/auth/rejected-session";
import { clearShellCache } from "@/lib/shell-cache/shell-cache-clear";
import { Button } from "../../ui/button";
import { LinkButton } from "../../ui/section-header";
import { toast } from "../../ui/toast";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";
import { OtherLinkForm } from "../join/other-link-form";
import { SignInWays, type SignInStage } from "../join/sign-in-ways";
import { OAUTH_MEMBERSHIP_HINT } from "@repo/hooks/auth-error-copy";

/** Where the screen says the chapter will be: the desktop app, or a browser. */
function signInPlace(): SignInPlace {
  return desktopBridge() ? "computer" : "browser";
}

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564; `M-Phone` 1 at web size,
 * the sign-in half of `N-WebDesktop`'s desktop first launch), served at
 * `/sign-in` to a browser previewing the new app. Frapp
 * doesn't know the chapter yet, so it is Frapp's gold: the house is the
 * dashed gold outline and the eyebrow is gold. The ways in are the invite's
 * (`SignInWays`), so Apple, Google and the email code sign in or create the
 * account alike; today's password accounts are a quiet "Have a password?".
 * Joining a chapter? opens a pasted invite. The old phone's code (`M-Phone`,
 * `N-PhoneStates` 2 and 3) waits on #6565 and is not drawn.
 *
 * Today's sign-in's jobs, kept: `redirectTo` (open-redirect guarded, the
 * proxy's and a check-in link's return), the callback's `authError` and the
 * API's signed-out notice said once on arrival, a kept shell dropped for
 * whoever signs in next (#5049), and the desktop app's hand-off to the
 * browser (inside `startWebOAuth`).
 */
export function SignInPage() {
  return (
    <Suspense fallback={<SignInFrame place="browser" redirectTo={null} />}>
      <SignInFromAddress />
    </Suspense>
  );
}

function SignInFromAddress() {
  const searchParams = useSearchParams();
  const redirectTo = resolveRedirectPath(searchParams.get("redirectTo"));
  const authError = searchParams.get("authError");
  const sessionEnded =
    searchParams.get(SESSION_ENDED_PARAM) === SESSION_ENDED_VALUE;
  // Read in the browser only: the standalone gate draws nothing on the
  // server (`StandaloneGate`), so this never differs from a server render.
  const [place] = useState<SignInPlace>(signInPlace);

  // Whoever signs in next starts with no kept shell (#5049).
  useEffect(() => clearShellCache(), []);

  // A return that couldn't become a session lands here with its reason, said
  // once on arrival (`/auth/callback` reported it).
  useEffect(() => {
    if (!authError) return;
    toast({
      line:
        authError === EMAIL_CONFIRMED_AUTH_ERROR
          ? describeAuthError(authError)
          : `${describeAuthErrorTitle(authError)}. ${describeAuthError(authError)}`,
    });
  }, [authError]);

  // The API stopped taking the session, usually an account deleted on
  // another device (`lib/auth/rejected-session.ts`).
  useEffect(() => {
    if (sessionEnded) toast({ line: SIGN_IN_WORDS.sessionEnded });
  }, [sessionEnded]);

  return <SignInFrame place={place} redirectTo={redirectTo} />;
}

/**
 * The house, the words and the ways in. `redirectTo` is null until the
 * address is read: the ways in wait for it, so a tap can't drop a return
 * the visit carries.
 */
export function SignInFrame({
  place,
  redirectTo,
}: {
  place: SignInPlace;
  redirectTo: string | null;
}) {
  const [stage, setStage] = useState<SignInStage>({ kind: "ways" });
  const code = stage.kind === "code" ? stage : null;
  const title = code
    ? code.confirm
      ? SIGN_IN_WORDS.confirmTitle
      : SIGN_IN_WORDS.codeTitle
    : SIGN_IN_WORDS.title[place];
  const line = code
    ? code.confirm
      ? SIGN_IN_WORDS.confirmLine(maskEmail(code.email))
      : SIGN_IN_WORDS.codeLine(maskEmail(code.email))
    : null;

  return (
    <JoinFrame
      label={title}
      heading={
        <JoinHeading
          gold
          eyebrow={SIGN_IN_WORDS.eyebrow}
          title={title}
          line={line}
        />
      }
      house={(width) => <House state="outline" width={width} />}
      panel={
        <>
          {stage.kind === "ways" ? <PasteRow /> : null}
          <SignInWays
            returnTo={redirectTo ?? "/"}
            disabled={redirectTo === null}
            returning
            screen="/sign-in"
            onStart={() => undefined}
            onSignedIn={() => {
              // A whole page load, so the app starts with the session.
              window.location.assign(redirectTo ?? "/");
            }}
            onStage={setStage}
          />
          {/* Kept from today's sign-in: the App Review notes rely on it
              (`OAUTH_MEMBERSHIP_HINT`, apps/mobile/store/README.md). */}
          {stage.kind === "ways" ? (
            <p className="fr:text-meta fr:text-text-muted">
              {OAUTH_MEMBERSHIP_HINT}
            </p>
          ) : null}
          {/* Today's password sign-up stays on its own page until Paul says
              whether it goes (#6564; `AUTH_FLIP_MAP`), so it stays reachable. */}
          {stage.kind === "ways" ? (
            <LinkButton
              size="meta"
              className="fr:self-center"
              onClick={() =>
                window.location.assign(
                  redirectTo && redirectTo !== "/"
                    ? `/sign-up?redirectTo=${encodeURIComponent(redirectTo)}`
                    : "/sign-up",
                )
              }
            >
              {SIGN_IN_WORDS.passwordSignUp}
            </LinkButton>
          ) : null}
        </>
      }
    />
  );
}

/**
 * Joining a chapter? Paste (`M-Phone` 1): an invite link copied before
 * signing in opens its house, which signs in and joins in one press. The
 * dashed edge says it is a way on, not a way in.
 */
export function PasteRow() {
  const [open, setOpen] = useState(false);
  if (open) return <OtherLinkForm autoFocus />;
  return (
    <div className="fr:flex fr:items-center fr:justify-between fr:gap-3 fr:rounded-group fr:border fr:border-dashed fr:border-line fr:py-1 fr:pr-1 fr:pl-3">
      <span className="fr:text-meta fr:text-text-muted">
        {SIGN_IN_WORDS.joining}
      </span>
      <Button
        variant="quiet"
        size="small"
        className="fr:border-transparent fr:bg-transparent"
        onClick={() => setOpen(true)}
      >
        {SIGN_IN_WORDS.paste}
      </Button>
    </div>
  );
}
