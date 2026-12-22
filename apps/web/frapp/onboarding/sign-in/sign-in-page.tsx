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
  AUTH_ERROR_TITLE,
  describeAuthError,
  resolveRedirectPath,
} from "@/lib/auth/redirect";
import {
  SESSION_ENDED_PARAM,
  SESSION_ENDED_VALUE,
} from "@/lib/auth/rejected-session";
import { clearShellCache } from "@/lib/shell-cache/shell-cache-clear";
import { errorToast, toast } from "../../ui/toast";
import { House } from "../house";
import { FrappMark, JoinFrame, JoinHeading } from "../join/join-frame";
import { SignInWays, type SignInStage } from "../join/sign-in-ways";

/** Where the screen says the chapter will be: the desktop app, or a browser. */
function signInPlace(): SignInPlace {
  return desktopBridge() ? "computer" : "browser";
}

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564; `M-Phone` 1 at web size,
 * the sign-in half of `N-WebDesktop`'s desktop first launch), served at
 * `/sign-in` to a browser previewing the new app. Frapp doesn't know the
 * chapter yet, so it is Frapp's own: its mark over the title, and the house
 * with gold edges, its lights coming on one by one (`lightsOn`; Paul,
 * 2026-12-18: "Make this feel way more special"). The ways in are the invite's
 * (`SignInWays`), so Apple, Google and the email code sign in or create the
 * account alike; today's password accounts are a quiet "Have a password?".
 * Nothing makes a password account any more (Paul, 2026-12-17, #6460):
 * today's `/sign-up` comes here at the flip.
 * Nothing else stands on it (Paul, 2026-12-18): an invite link opens its own
 * house, and an account with no chapter is offered the paste after sign-in
 * (`find-chapter.tsx`). The old phone's code (`M-Phone`, `N-PhoneStates` 2 and
 * 3) waits on #6565 and is not drawn.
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
    errorToast({
      line: `${AUTH_ERROR_TITLE}. ${describeAuthError(authError)}`,
      track: "sign-in-page: auth error title",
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
      heading={<JoinHeading mark={<FrappMark />} title={title} line={line} />}
      house={(width) => <House state="lightsOn" width={width} />}
      panel={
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
      }
    />
  );
}
