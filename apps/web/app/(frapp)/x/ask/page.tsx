import type { Metadata } from "next";
import { AskPage } from "@/frapp/ask/ask-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/ask";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * New, and Frapp Intelligence, in the new Frapp (3E4, #7365), served at
 * `/ask` to an account previewing the new app. The conversation itself is
 * held above every page by the shell's `AskHost`.
 */
export default function NewFrappAskPage() {
  return <AskPage />;
}
