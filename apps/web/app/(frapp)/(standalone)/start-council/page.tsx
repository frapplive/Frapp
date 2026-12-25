import type { Metadata } from "next";
import { START_WORDS } from "@repo/validation";
import { CouncilPage } from "@/frapp/start/council/council-page";

export const metadata: Metadata = { title: START_WORDS.startCouncil };

/** Starting a council, served at `/start-council`. */
export default function NewFrappStartCouncilPage() {
  return <CouncilPage />;
}
