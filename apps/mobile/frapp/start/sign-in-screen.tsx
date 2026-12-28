import { Redirect, useLocalSearchParams } from "expo-router";
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { useAuthSession } from "@/lib/auth-session";
import { useRememberedInviteToken } from "@/lib/onboarding/invite-token";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { joinFlowPath } from "./paths";
import { SignInSteps, usePhoneSignIn } from "./sign-in-steps";

/**
 * Sign-in: Frapp's house from across the street, with the ways in under it.
 * Signing in is what opens its door, so there is no "Go in", and the screen
 * stays where it is once the session settles: where this account goes next is
 * the auth gate's (`app/(auth)/_layout.tsx`), never this screen's (#957).
 *
 * An invite remembered from a paste, or from a sign-in the app was closed in,
 * opens its own house instead (#5625), except for an invite's "Have a
 * password?" (`password=1`), which asks for it here.
 */
export function SignInScreen() {
  const { status, callbackError } = useAuthSession();
  const { password } = useLocalSearchParams<{ password?: string }>();
  const remembered = useRememberedInviteToken();
  const withPassword = password === "1";
  const flow = usePhoneSignIn({
    screen: "/sign-in",
    startAt: withPassword ? "password" : "ways",
  });
  // A Google or Apple return that couldn't become a session.
  useFailureToast(callbackError, { track: "sign-in-screen: return failed" });

  if (remembered !== null && !withPassword && status === "unauthenticated") {
    return <Redirect href={joinFlowPath(remembered)} />;
  }
  return <SignInSteps flow={flow} house={FRAPP_HOUSE} />;
}
