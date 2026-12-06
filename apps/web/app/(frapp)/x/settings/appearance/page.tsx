import type { Metadata } from "next";
import { AppearancePage } from "@/frapp/settings/appearance";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings/appearance";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Appearance in the new Frapp: the member's own corners and spacing
 * (#6720). Served at `/settings/appearance` to an account previewing the
 * new app; your menu at the foot of the sidebar opens it.
 */
export default function NewFrappAppearancePage() {
  return <AppearancePage />;
}
