import type { Metadata } from "next";
import { WelcomePage } from "@/frapp/start/invite/welcome-page";

export const metadata: Metadata = { title: "Your name" };

/** What is left to do for a member who hasn't finished joining: their name. */
export default function NewFrappWelcomePage() {
  return <WelcomePage />;
}
