import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  oldSettingsWebLink,
  oldSettingsWebPath,
  oldSettingsWebRoute,
} from "@repo/hooks/settings-old-links";
import { currentAppAddress } from "@/frapp/preview.js";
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
 * new app.
 *
 * An old link (3F10, #7452) opens its page in the window: today's Chapter
 * settings (`?tab=&page=`, and `/chat-admin`, `/reports`, `/roles` and
 * `/billing`, which redirect there) and your own settings
 * (`/preferences?section=`, sent here by `preview.js`). One whose page isn't
 * built yet, or that names something only today's page opens, goes back to
 * today's page, marked for it (`currentAppAddress`); a channel's settings,
 * Discord import and the rest never reach here (`LEGACY_ADDRESS_PARAMS`).
 */
export default async function NewFrappSettingsPage({ searchParams }: Props) {
  const query = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value,
    ]),
  );
  const old = oldSettingsWebLink(query);
  if (old?.to === "today") {
    const search = new URLSearchParams(
      Object.entries(query).filter(
        (pair): pair is [string, string] => pair[1] !== undefined,
      ),
    );
    redirect(currentAppAddress(oldSettingsWebRoute(query), search.toString()));
  }
  if (old) redirect(oldSettingsWebPath(old));
  return <SettingsWindow area="personal" />;
}
