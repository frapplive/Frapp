import { redirect } from "next/navigation";
import {
  oldSettingsWebLink,
  oldSettingsWebPath,
  oldSettingsWebRoute,
} from "@repo/hooks/settings-old-links";

/**
 * An old settings link reaching the window's own address (3F10, #7452):
 * today's Chapter settings (`/settings?tab=&page=`, and `/chat-admin`,
 * `/reports`, `/roles` and `/billing`, which redirect there) and your own
 * settings (`/preferences?section=`, which `flip-map.js` sends here). It
 * goes on to its page in the window. One the window can't place (a page
 * not built, or a parameter only the old app's page acted on) went back
 * to that page before the flip (#6460), which is gone, so it opens the
 * window's own list for its side, Your settings or Chapter settings. An
 * address naming nothing old returns, and the window draws.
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
  const to = oldLinkTarget(query);
  if (to !== null) redirect(to);
}

/** Where a query on `/settings` goes on to, `null` for one naming nothing old. */
export function oldLinkTarget(
  query: Readonly<Record<string, string>>,
): string | null {
  const old = oldSettingsWebLink(query);
  if (!old) return null;
  if (old.to !== "today") return oldSettingsWebPath(old);
  return oldSettingsWebRoute(query) === "/preferences"
    ? "/settings"
    : "/settings/chapter";
}
