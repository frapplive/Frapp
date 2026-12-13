import type { Metadata } from "next";
import { FoundPage } from "@/frapp/onboarding/found/found-page";

export const metadata: Metadata = { title: "Start a chapter" };

/**
 * Founding a chapter in the new Frapp (Cutover 4.4, #6562), served at
 * `/found` to an account previewing the new app: Find your chapter, its
 * colour, the house opening, Bring them in, and the rooms lighting.
 */
export default function NewFrappFoundPage() {
  return <FoundPage />;
}
