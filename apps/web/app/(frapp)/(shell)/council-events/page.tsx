import type { Metadata } from "next";
import { CouncilEventsPage } from "@/frapp/council/events-page";
import { shellPage } from "@/frapp/shell/pages";

export const metadata: Metadata = {
  title: shellPage("/council-events").title,
};

/**
 * A council's Calendar (#8909), served at `/council-events`. A chapter's is at
 * `/events`; the gate sends a chapter's space home from here
 * (`COUNCIL_ONLY_ROUTES`).
 */
export default function NewFrappCouncilEventsPage() {
  return <CouncilEventsPage />;
}
