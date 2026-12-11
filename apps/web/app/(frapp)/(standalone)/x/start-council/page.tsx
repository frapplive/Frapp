import type { Metadata } from "next";
import { START_COUNCIL_COPY } from "@repo/validation";
import { StartCouncilPage } from "@/frapp/council/start-council-page";

export const metadata: Metadata = { title: START_COUNCIL_COPY.title };

/**
 * Start a council in the new Frapp (3H step 3, #7695), served at
 * `/start-council` to an account previewing the new app.
 */
export default function NewFrappStartCouncilPage() {
  return <StartCouncilPage />;
}
