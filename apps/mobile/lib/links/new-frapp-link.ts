import { frappPathForLink } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { isNewFrappPath } from "@/components/new-frapp-row";
import { bidPathForLink } from "@/frapp/onboarding/bid/bid-link";
import { newFrappTargetOf } from "@/lib/notifications/new-frapp-targets";
import { markLinkArrival } from "./link-arrival";
import { systemPathForWebLink } from "./web-address-link";

/**
 * The path `app/+native-intent.tsx` hands the router for a link the system
 * opened the app with, on the look the phone is on (`newLook`): a bid's
 * screen (`bidPathForLink`); on the new look, the new Frapp's screen for it
 * (`newFrappPathForSystemPath`, #8046); otherwise today's path
 * (`systemPathForWebLink`, or the link as it came), marked as arriving from
 * outside where its route hands itself on (`markLinkArrival`).
 */
export function systemLinkPath(
  path: string,
  newLook: boolean,
  origins: readonly string[] = [webAppOrigin()],
): string {
  const bid = bidPathForLink(path, origins);
  if (bid) return bid;
  const legacy = systemPathForWebLink(path, origins) ?? path;
  if (newLook) {
    const fresh = newFrappPathForSystemPath(path, legacy, origins);
    if (fresh) return fresh;
  }
  return markLinkArrival(legacy);
}

/**
 * The new Frapp's screen for a link the system opened the app with (#8046),
 * for a phone on the new look, or `null` to keep today's path, which hands
 * itself on where it can (`markLinkArrival`).
 *
 * `raw` is the link as it came; `legacy` is today's phone path for it
 * (`systemPathForWebLink`, or `raw` itself for the app's own scheme). A
 * dashboard link reads the shared address table's new-look rows
 * (`frappPathForLink`, #7609), the rows a link tapped inside the new chat
 * opens by, so the two doors agree. A link naming one of today's phone
 * routes (`frapp://chat?channel=…`, `frapp://event-details?id=…`) opens
 * where a push to that route does (`newFrappTargetOf`). A thread opens on
 * its own: the new thread screen needs nothing under it (#6851).
 *
 * Left to today's path: anything else (a sign-in redirect, an invite, a
 * check-in code, whose hand-off keeps its own rules), and minutes, which
 * open by what the minutes are and so are read first on today's screen.
 */
export function newFrappPathForSystemPath(
  raw: string,
  legacy: string,
  origins: readonly string[] = [webAppOrigin()],
): string | null {
  if (/^https?:\/\//i.test(raw.trim())) {
    const fresh = frappPathForLink(raw, origins);
    if (fresh) return fresh;
    // A dashboard address with no new-look row but a phone screen (a
    // Settings page, a calendar day) goes where that screen's route does.
    if (legacy === raw) return null;
  }
  const route = legacyRouteOf(legacy);
  if (!route) return null;
  return newFrappTargetOf(route)?.path ?? null;
}

/**
 * Today's phone route a system path names, with its query: a phone path
 * (`/event-details?id=…`), the app's scheme (`frapp://event-details?…`,
 * where the route sits in the host's place) or Expo Go's
 * (`exp://host/--/event-details?…`). A path already in the new Frapp, or
 * one naming no route, is `null`.
 */
function legacyRouteOf(
  path: string,
): { pathname: string; params?: Record<string, string> } | null {
  const hashAt = path.indexOf("#");
  const beforeHash = hashAt === -1 ? path : path.slice(0, hashAt);
  const queryAt = beforeHash.indexOf("?");
  const base = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
  const query = queryAt === -1 ? "" : beforeHash.slice(queryAt + 1);
  const withoutScheme = base.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const afterExpo = withoutScheme.includes("/--/")
    ? withoutScheme.slice(withoutScheme.indexOf("/--/") + 3)
    : withoutScheme;
  const segments = afterExpo.replace(/\/+$/, "").split("/").filter(Boolean);
  // A scheme link's route is its host; a path's, its one segment. Deeper
  // paths aren't today's routes (they are the new Frapp's, or nothing).
  if (segments.length !== 1) return null;
  const pathname = `/${segments[0]}`;
  if (isNewFrappPath(pathname)) return null;
  const params: Record<string, string> = {};
  for (const [name, value] of new URLSearchParams(query)) {
    if (!(name in params) && value.trim()) params[name] = value.trim();
  }
  return Object.keys(params).length > 0 ? { pathname, params } : { pathname };
}
