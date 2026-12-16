import type { Metadata } from "next";
import { followOldSettingsLink } from "@/frapp/settings/old-links";
import { SettingsWindow } from "@/frapp/settings/settings-window";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/settings";

export const metadata: Metadata = { title: shellPage(PATH).title };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Settings in the new Frapp (3F, #6456), as your menu opens it: the window
 * at User's first page. Served at `/settings` to an account previewing the
 * new app. An old settings link opens its page in the window (3F10, #7452:
 * `followOldSettingsLink`), Discord import its view (#7697), and one
 * channel's settings never reaches here: the switch sends it to the
 * channel with its details (`MOVED_ADDRESS_PARAMS`, #6450).
 */
export default async function NewFrappSettingsPage({ searchParams }: Props) {
  followOldSettingsLink(await searchParams);
  return <SettingsWindow area="personal" />;
}
