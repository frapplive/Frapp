import { SignInScreen } from "@/frapp/onboarding/sign-in/sign-in-screen";

/**
 * `/x/sign-in`: sign-in in the new Frapp (Cutover 4.6, #6564), the gold
 * house and the ways in. Today's `/sign-in` hands the new look here
 * (`app/(auth)/_layout.tsx`).
 */
export default function NewFrappSignIn() {
  return <SignInScreen />;
}
