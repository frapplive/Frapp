import type { Metadata } from "next";
import { SignInPage } from "@/frapp/onboarding/sign-in/sign-in-page";

export const metadata: Metadata = { title: "Sign in" };

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564), served at `/sign-in` and
 * `/sign-up` to a browser previewing the new app (`SIGN_IN_ROUTES` in
 * `frapp/preview.js`): the gold house and the ways in.
 */
export default function NewFrappSignInPage() {
  return <SignInPage />;
}
