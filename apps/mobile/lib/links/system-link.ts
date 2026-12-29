import {
  APP_LINK_PATHS,
  frappPathForLink,
  isOnOneOfOrigins,
  SPACE_LINK_PARAM,
  webAddressRow,
} from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { arrivalOf, isOldRoute } from "@/frapp/flip-map";
import { inSpacePath } from "@/frapp/shell/places";
import { JOIN_FLOW_PATH } from "@/frapp/start/paths";
import { systemPathForWebLink } from "./web-address-link";

/**
 * How much of a web link the app could open (`app-link-opened`):
 *
 * - `asked`: the screen the address names;
 * - `nearest`: no screen reads the whole address, so the record or the view it
 *   names, or its page's own screen;
 * - `unread`: nothing here opens it, so it is the not-found screen.
 */
export type LinkReading = "asked" | "nearest" | "unread";

export interface SystemLink {
  /** The path the router opens. */
  path: string;
  /**
   * For a link on this build's dashboard, the page it is on (`suggestions`,
   * `other` for one the app doesn't claim) and how much of it opened. Absent
   * for the app's own scheme and anyone else's site.
   */
  web?: { page: string; opened: LinkReading };
}

/**
 * What `app/+native-intent.tsx` does with a link the system opened the app
 * with:
 *
 * - a dashboard address on this build's origin, by the shared address
 *   table: its phone screen's row (`frappPathForLink`, #7609), the rows a link
 *   tapped inside the chat opens by, so the two doors agree; else the
 *   phone route the table reads it as (`systemPathForWebLink`), opened where
 *   that route opens now; else an address the phone claims as a universal
 *   link (`/check-in`, `/join`), by its own route; else the nearest screen
 *   ({@link nearestPath}). One naming its chapter (`spaceLink`) switches to it
 *   on the way (`inSpacePath`);
 * - the app's own scheme (`frapp://event-details?id=…`, which every `.ics`
 *   file a member exported carries, the route in the host's place),
 *   Expo Go's (`exp://host/--/…`) or a bare path: a route of today's app
 *   opens where the flip map sends it (`arrivalOf`); any other is the new
 *   tree's own and opens as it came.
 *
 * Never throws for a link it can't read: it hands it on as it came.
 */
export function readSystemLink(
  path: string,
  origins: readonly string[] = [webAppOrigin()],
): SystemLink {
  if (!/^https?:\/\//i.test(path.trim())) {
    return { path: oldRoutePath(path) ?? previewPath(path) ?? path };
  }
  const url = ownUrl(path, origins);
  if (!url) return { path };
  const page = pageOf(url);
  const space = url.searchParams.get(SPACE_LINK_PARAM);
  url.searchParams.delete(SPACE_LINK_PARAM);
  const there = (screen: string) =>
    space ? inSpacePath(space, screen) : screen;
  const asked = askedPath(url, origins);
  if (asked) return { path: there(asked), web: { page, opened: "asked" } };
  const nearest = nearestPath(url, origins);
  if (nearest) {
    return { path: there(nearest), web: { page, opened: "nearest" } };
  }
  // The invite's route is the app's own, and reads the link as it came.
  const own = url.pathname === JOIN_FLOW_PATH;
  return { path, web: { page, opened: own ? "asked" : "unread" } };
}

/** The path the router opens for a link the system opened the app with. */
export function systemLinkPath(
  path: string,
  origins: readonly string[] = [webAppOrigin()],
): string {
  return readSystemLink(path, origins).path;
}

/** The screen that opens everything the address names, or `null`. */
function askedPath(url: URL, origins: readonly string[]): string | null {
  const row = frappPathForLink(url.href, origins);
  if (row) return row;
  const legacy = systemPathForWebLink(url.href, origins);
  if (legacy) return oldRoutePath(legacy) ?? legacy;
  // The table answers for its own pages. Some share a path with a route from
  // before the flip (`/events`, `/documents`), which would open the bare page
  // and drop the event or file the address names.
  if (webAddressRow(url.pathname)?.phone) return null;
  return oldRoutePath(`${url.pathname}${url.search}`);
}

/**
 * The closest screen to an address no screen reads whole (#6050).
 *
 * A link tapped inside the app stays a web page when the phone would drop part
 * of what it points at. One the system hands over can't: the app claims the
 * page (`APP_LINK_PATHS`), so the browser never sees the address, and the
 * alternative is the not-found screen. So the first of the page's screens the
 * address names opens, most specific first, without the parts that screen
 * doesn't read: an event without its Edit, else Calendar's Tasks, else the
 * page's own screen. A page the phone has no screen for is `null`: the app
 * doesn't claim it.
 */
function nearestPath(url: URL, origins: readonly string[]): string | null {
  const row = webAddressRow(url.pathname);
  if (!row?.phone) return null;
  for (const screen of [...(row.frapp ?? []), ...row.phone]) {
    const when = screen.when ?? [];
    if (!when.every((name) => url.searchParams.get(name))) continue;
    const read = [
      ...when,
      ...Object.keys(screen.params ?? {}),
      ...(screen.implied ?? []),
    ];
    const closer = new URL(url.pathname, url.origin);
    for (const [name, value] of url.searchParams) {
      if (read.includes(name)) closer.searchParams.append(name, value);
    }
    const opened = askedPath(closer, origins);
    if (opened) return opened;
  }
  return null;
}

/** The page a dashboard address is on, by its name in code, never an id. */
function pageOf(url: URL): string {
  const path = webAddressRow(url.pathname)?.path ?? url.pathname;
  return APP_LINK_PATHS.includes(path) ? path.slice(1) : "other";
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

/** An https link on one of `origins`, read as a URL, else `null`. */
function ownUrl(raw: string, origins: readonly string[]): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  return isOnOneOfOrigins(url, origins) ? url : null;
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
