import type { Metadata } from "next";
import { SettingsWindow } from "@/frapp/settings/settings-window";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Settings in the new Frapp (3F, #6456), as your menu opens it: the window
 * at User's first page. Served at `/settings` to an account previewing the
 * new app; an address with today's parameters (`?tab=`) stays on today's
 * page (`LEGACY_ADDRESS_PARAMS`).
 */
export default function NewFrappSettingsPage() {
  return <SettingsWindow area="personal" />;
}
