import { redirect } from "next/navigation";
import {
  oldSettingsWebLink,
  oldSettingsWebPath,
  oldSettingsWebRoute,
} from "@repo/hooks/settings-old-links";
import { currentAppAddress } from "../preview.js";

/**
 * An old settings link reaching the window's own address (3F10, #7452):
 * today's Chapter settings (`/settings?tab=&page=`, and `/chat-admin`,
 * `/reports`, `/roles` and `/billing`, which redirect there) and your own
 * settings (`/preferences?section=`, sent on by `preview.js`). It goes on to
 * its page in the window, or, for a page not built yet or a parameter only
 * today's page acts on, back to today's page marked for it
 * (`currentAppAddress`). An address naming nothing old returns, and the
 * window draws.
 */
export function followOldSettingsLink(
  searchParams: Readonly<Record<string, string | string[] | undefined>>,
): void {
  const query = Object.fromEntries(
    Object.entries(searchParams).flatMap(([key, value]) => {
      const one = Array.isArray(value) ? value[0] : value;
      return one === undefined ? [] : [[key, one]];
    }),
  ) as Record<string, string>;
  const old = oldSettingsWebLink(query);
  if (!old) return;
  if (old.to === "today") {
    redirect(
      currentAppAddress(
        oldSettingsWebRoute(query),
        new URLSearchParams(query).toString(),
      ),
    );
  }
  redirect(oldSettingsWebPath(old));
}
