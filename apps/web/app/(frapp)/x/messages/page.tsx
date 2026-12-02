import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/messages";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Messages in the new Frapp, a placeholder until its stage builds it
 * (Stage 2, #6450). Served at `/messages` to an account previewing the new app.
 */
export default function NewFrappMessagesPage() {
  return <PlaceholderPage path={PATH} />;
}
