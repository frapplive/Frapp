import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Settings in the new Frapp, a placeholder until its stage builds it
 * (Stage 3, #6456). Served at `/settings` to an account previewing the new app.
 */
export default function NewFrappSettingsPage() {
  return <PlaceholderPage path={PATH} />;
}
