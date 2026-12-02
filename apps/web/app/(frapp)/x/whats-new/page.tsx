import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/whats-new";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * What's new in the new Frapp, a placeholder until its stage builds it
 * (Stage 3, #6458). Served at `/whats-new` to an account previewing the new app.
 */
export default function NewFrappWhatsNewPage() {
  return <PlaceholderPage path={PATH} />;
}
