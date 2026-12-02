import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/events";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Calendar in the new Frapp, a placeholder until its stage builds it
 * (Stage 3, #6451). Served at `/events` to an account previewing the new app.
 */
export default function NewFrappEventsPage() {
  return <PlaceholderPage path={PATH} />;
}
