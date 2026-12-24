import type { Metadata } from "next";
import { FoundPage } from "@/frapp/start/found/found-page";

export const metadata: Metadata = { title: "Start a chapter" };

/**
 * Starting a chapter (Cutover 4.4, #6562), served at `/found`: the color and
 * the founder of the chapter picked on Find your chapter (`/join`, #8311), the
 * chapter made, and its members invited.
 */
export default function NewFrappFoundPage() {
  return <FoundPage />;
}
