import type { Metadata } from "next";
import { FoundPage } from "@/frapp/onboarding/found/found-page";

export const metadata: Metadata = { title: "Start a chapter" };

/**
 * Founding a chapter in the new Frapp (Cutover 4.4, #6562), served at
 * `/found`: the colour of the chapter picked on Find your chapter (`/join`,
 * #8311), the house opening, Bring them in, and the rooms lighting.
 */
export default function NewFrappFoundPage() {
  return <FoundPage />;
}
