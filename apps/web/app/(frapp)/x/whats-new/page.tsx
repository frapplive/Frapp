import type { Metadata } from "next";
import { shellPage } from "@/frapp/shell/pages";
import { WhatsNewPage } from "@/frapp/shell/whats-new-page";

const PATH = "/whats-new";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * What's new in the new Frapp (3H, #7693; board P3HWhatsNew): every change
 * under its day, with a search. Served at `/whats-new` to an account
 * previewing the new app, opened from the account menu.
 */
export default function NewFrappWhatsNewPage() {
  return <WhatsNewPage />;
}
