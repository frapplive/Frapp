import type { Metadata } from "next";
import { NewPage } from "@/frapp/ask/new-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/new";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * New in the new Frapp (#8548), served at `/new` for everyone.
 */
export default function NewFrappNewPage() {
  return <NewPage />;
}
