import type { Metadata } from "next";
import { SignInPage } from "@/frapp/onboarding/sign-in/sign-in-page";

export const metadata: Metadata = { title: "Sign in" };

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564), at `/sign-in`: the gold
 * house and the ways in.
 */
export default function NewFrappSignInPage() {
  return <SignInPage />;
}
