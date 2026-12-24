import type { Metadata } from "next";
import { SignInPage } from "@/frapp/start/sign-in-page";

export const metadata: Metadata = { title: "Sign in" };

/** Sign-in, at `/sign-in`: Frapp's house and the ways in. */
export default function NewFrappSignInPage() {
  return <SignInPage />;
}
