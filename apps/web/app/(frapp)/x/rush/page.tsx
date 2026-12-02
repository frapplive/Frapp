import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/rush";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Recruitment in the new Frapp, a placeholder until its stage builds it
 * (Stage 3, #6457). Served at `/rush` to an account previewing the new app.
 */
export default function NewFrappRushPage() {
  return <PlaceholderPage path={PATH} />;
}
