import type { Metadata } from "next";
import { shellPage } from "@/frapp/shell/pages";
import { SuggestionsPage } from "@/frapp/suggestions/suggestions-page";

const PATH = "/suggestions";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * The suggestions board (#8869): what every chapter asks of Frapp, with
 * upvotes and comments. Opened from the account menu.
 */
export default function FrappSuggestionsPage() {
  return <SuggestionsPage />;
}
