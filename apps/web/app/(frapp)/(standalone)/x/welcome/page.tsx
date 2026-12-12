import type { Metadata } from "next";
import { WelcomePage } from "@/frapp/onboarding/join/welcome-page";

export const metadata: Metadata = { title: "Your room" };

/**
 * After joining, in the new Frapp (Cutover 4.2, #6560), served at
 * `/welcome` to an account previewing the new app: Your room, then the
 * front door once.
 */
export default function NewFrappWelcomePage() {
  return <WelcomePage />;
}
