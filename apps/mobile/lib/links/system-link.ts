import { frappPathForLink, isOnOneOfOrigins } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { bidPathForLink } from "@/frapp/onboarding/bid/bid-link";
import { arrivalOf, isOldRoute } from "@/frapp/flip-map";
import { systemPathForWebLink } from "./web-address-link";

/**
 * The path `app/+native-intent.tsx` hands the router for a link the system
 * opened the app with:
 *
 * - a bid's link (`/bid#<token>`) or the paper bid's confirm, as the bid
 *   screen with its token (`bidPathForLink`, Cutover 4.3 #6561);
 * - a dashboard address on this build's origin, by the shared address
 *   table: its phone screen's row (`frappPathForLink`, #7609), the rows a link
 *   tapped inside the chat opens by, so the two doors agree; else the
 *   phone route the table reads it as (`systemPathForWebLink`), opened where
 *   that route opens now; else an address the phone claims as a universal
 *   link (`/check-in`, `/join`), by its own route;
 * - the app's own scheme (`frapp://event-details?id=…`, which every `.ics`
 *   file a member exported carries, the route in the host's place),
 *   Expo Go's (`exp://host/--/…`) or a bare path: a route of today's app
 *   opens where the flip map sends it (`arrivalOf`); any other is the new
 *   tree's own and opens as it came.
 *
 * Never throws for a link it can't read: it hands it on as it came.
 */
export function systemLinkPath(
  path: string,
  origins: readonly string[] = [webAppOrigin()],
): string {
  const bid = bidPathForLink(path, origins);
  if (bid) return bid;
  if (/^https?:\/\//i.test(path.trim())) {
    const row = frappPathForLink(path, origins);
    if (row) return row;
    const legacy = systemPathForWebLink(path, origins);
    if (legacy) return oldRoutePath(legacy) ?? legacy;
    const own = ownPathOf(path, origins);
    return (own && oldRoutePath(own)) ?? path;
  }
  return oldRoutePath(path) ?? previewPath(path) ?? path;
}

/**
 * A link minted before the flip (#6460) on the preview's prefix
 * (`frapp://x/settings-page?…`, a Discord return started then, or
 * `/x/event?id=…`) as the same screen without it, or `null` for any other.
 */
function previewPath(path: string): string | null {
  const match =
    /^(?:[a-z][a-z0-9+.-]*:\/\/(?:[^/]*\/--\/)?|\/)x(\/[^#]*)?$/i.exec(
      path.trim(),
    );
  if (!match) return null;
  return match[1] && match[1] !== "/" ? match[1] : "/";
}

/** An https link on one of `origins` as its path and query, else `null`. */
function ownPathOf(raw: string, origins: readonly string[]): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!isOnOneOfOrigins(url, origins)) return null;
  return `${url.pathname}${url.search}`;
}

/**
 * Where a path naming one of today's routes opens now (`arrivalOf`), or
 * `null` for a path naming none. A phone path (`/event-details?id=…`), the
 * app's scheme (`frapp://event-details?…`, the route in the host's place) or
 * Expo Go's (`exp://host/--/event-details?…`). A thread opens on its own:
 * the thread screen needs nothing under it (#6851).
 */
function oldRoutePath(path: string): string | null {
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
  // paths aren't today's routes.
  if (segments.length > 1) return null;
  const pathname = `/${segments[0] ?? ""}`;
  if (!isOldRoute(pathname)) return null;
  const params: Record<string, string> = {};
  for (const [name, value] of new URLSearchParams(query)) {
    if (!(name in params) && value.trim()) params[name] = value.trim();
  }
  return arrivalOf({ pathname, params })?.path ?? null;
}
