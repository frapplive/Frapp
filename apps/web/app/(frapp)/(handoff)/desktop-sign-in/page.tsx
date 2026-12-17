import type { Metadata } from "next";
import { DesktopSignInPage } from "@/frapp/onboarding/desktop-sign-in/desktop-sign-in-page";

export const metadata: Metadata = { title: "Desktop sign-in" };

/**
 * The browser page a desktop app's Google or Apple sign-in ends on, in the
 * new Frapp, at `/desktop-sign-in`.
 */
export default function NewFrappDesktopSignInPage() {
  return <DesktopSignInPage />;
}
