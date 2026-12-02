import type { Metadata } from "next";
import { PlaceholderPage } from "@/frapp/shell/placeholder-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/members";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Directory in the new Frapp, a placeholder until its stage builds it
 * (Stage 3, #6454). Served at `/members` to an account previewing the new app.
 */
export default function NewFrappMembersPage() {
  return <PlaceholderPage path={PATH} />;
}
