import type { Metadata } from "next";
import { ChaptersPage } from "@/frapp/council/chapters-page";
import { shellPage } from "@/frapp/shell/pages";

export const metadata: Metadata = {
  title: shellPage("/chapters").title,
};

/**
 * A council's Chapters, its home, in the new Frapp (3H step 3, #7695),
 * served at `/chapters` to an account previewing the new app. The gate
 * sends a chapter's space home from here (`COUNCIL_ONLY_ROUTES`).
 */
export default function NewFrappChaptersPage() {
  return <ChaptersPage />;
}
