import type { Metadata } from "next";
import { SettingsWindow } from "@/frapp/settings/settings-window";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings/appearance";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Appearance, your corners and spacing (#6720): since 3F10 (#7452) a page
 * of the Settings window under User, at the address it had on its own, so
 * your menu's row and an old link still open it.
 */
export default function NewFrappAppearancePage() {
  return <SettingsWindow area="personal" slug="appearance" />;
}
