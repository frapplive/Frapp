import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/ask";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Frapp Intelligence in the new Frapp, a placeholder until its stage builds it
 * (Stage 3, #6455). Served at `/ask` to an account previewing the new app.
 */
export default function NewFrappAskPage() {
  return <PlaceholderPage path={PATH} />;
}
