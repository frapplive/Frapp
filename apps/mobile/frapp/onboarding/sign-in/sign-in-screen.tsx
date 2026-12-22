import { useState } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { maskEmail, SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { useAuthSession } from "@/lib/auth-session";
import { useRememberedInviteToken } from "@/lib/onboarding/invite-token";
import { House } from "../house";
import { FrappMark, JoinFrame, JoinHeading, PanelLine } from "../join/join-frame";
import { joinFlowPath } from "../join/join-paths";
import { SignInWays, type SignInStage } from "../join/sign-in-ways";
import { useFailureToast } from "../../ui/failure-toast";

/** Shown when this build has no Supabase keys, as today's sign-in says it. */
const NOT_CONFIGURED =
  "EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are not set for this build, so sign-in is unavailable.";

/**
 * Sign-in in the new Frapp on the phone (Cutover 4.6, #6564; `M-Phone` 1,
 * `N-PhoneStates` 1): web's `sign-in-page.tsx`. The first screen anyone sees,
 * redrawn 2026-12-18 at Paul's ask ("Make this feel way more special"):
 * Frapp's mark over the title, the house's lights coming on one by one
 * (`lightsOn`), and the ways in on the sheet at the foot, with nothing else
 * there: an invite link opens its own house, and an account with no chapter
 * is offered the paste after sign-in (`find/find-chapter.tsx`). The old phone's code
 * (`M-Phone`'s Use your old phone, `N-PhoneStates` 2 and 3) waits on #6565
 * and is not drawn.
 *
 * Today's sign-in's jobs, kept: an invite remembered from a paste or a
 * sign-in the app was closed in opens its house, which signs in and joins
 * in one tap (#5625), except on today's invite card's own "Have a
 * password?" (`password=1`), which opens the password form here; a failed
 * Google or Apple return's reason (`callbackError`); and a signed-in session hands the
 * next hop to the auth gate, never straight to the tabs (#957).
 */
export function SignInScreen() {
  const { status, callbackError, isConfigured } = useAuthSession();
  const { password } = useLocalSearchParams<{ password?: string }>();
  const remembered = useRememberedInviteToken();
  const [stage, setStage] = useState<SignInStage>({ kind: "ways" });

  // A Google or Apple return that couldn't become a session.
  useFailureToast(callbackError, { track: "sign-in-screen: return failed" });

  // The auth gate owns the next hop (join, welcome, Terms or the app).
  if (status === "authenticated") return null;
  if (
    remembered !== null &&
    password !== "1" &&
    status === "unauthenticated"
  ) {
    return <Redirect href={joinFlowPath(remembered)} />;
  }

  const code = stage.kind === "code" ? stage : null;
  const title = code
    ? code.confirm
      ? SIGN_IN_WORDS.confirmTitle
      : SIGN_IN_WORDS.codeTitle
    : SIGN_IN_WORDS.title.phone;
  const line = code
    ? code.confirm
      ? SIGN_IN_WORDS.confirmLine(maskEmail(code.email))
      : SIGN_IN_WORDS.codeLine(maskEmail(code.email))
    : null;

  return (
    <JoinFrame
      label={title}
      heading={
        <JoinHeading mark={<FrappMark />} title={title} line={line} />
      }
      house={(width, height) => (
        <House state="lightsOn" width={width} height={height} />
      )}
      panel={
        <>
          {isConfigured ? null : (
            <PanelLine tone="bad">{NOT_CONFIGURED}</PanelLine>
          )}
          <SignInWays
            returning
            startWith={password === "1" ? "password" : undefined}
            screen="/sign-in"
            disabled={!isConfigured}
            onStart={() => undefined}
            onStage={setStage}
          />
        </>
      }
    />
  );
}
