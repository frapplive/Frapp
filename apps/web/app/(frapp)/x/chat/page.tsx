import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/chat";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Chat in the new Frapp, a placeholder until its stage builds it
 * (Stage 2, #6450). Served at `/chat` to an account previewing the new app.
 */
export default function NewFrappChatPage() {
  return <PlaceholderPage path={PATH} />;
}
