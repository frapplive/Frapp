import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/documents";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Resources in the new Frapp, a placeholder until its stage builds it
 * (Stage 3, #6453). Served at `/documents` to an account previewing the new app.
 */
export default function NewFrappDocumentsPage() {
  return <PlaceholderPage path={PATH} />;
}
