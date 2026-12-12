import type { Metadata } from "next";
import { JoinPage } from "@/frapp/onboarding/join/join-page";

export const metadata: Metadata = { title: "Join your chapter" };

/**
 * Joining in the new Frapp (Cutover 4.2, #6560), served at `/join` to a
 * browser previewing the new app: an invite's house, or the page for an
 * account with no chapter.
 */
export default function NewFrappJoinPage() {
  return <JoinPage />;
}
