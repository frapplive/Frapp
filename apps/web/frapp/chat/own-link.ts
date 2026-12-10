/**
 * This dashboard's own links (#7609): the origin a record mention is read on
 * besides production's, and a link to this dashboard as the path it opens in
 * the same window. Read by both chats, today's and the new look's.
 */

/** This dashboard's own origin, for the mention readers; none on the server. */
export function ownOrigins(): string[] {
  return typeof window === "undefined" ? [] : [window.location.origin];
}

import { webAddressRow } from "@repo/validation";

/**
 * A link to one of this dashboard's pages, as the path it opens in this
 * window, or `null` for anything else. Only a path the address table owns
 * (`webAddressRow`): a route handler on the same origin (`/auth/callback`)
 * stays an ordinary link, so a message can never make a reader's browser run
 * it, and callers render with `prefetch={false}` so nothing is fetched before
 * a click. A Frapp link clicked in chat stays in the window,
 * as Slack and Linear open their own links in place: a new tab would lose the
 * member's place, and the desktop app, which catches every new window,
 * reloaded the whole app for it (`apps/desktop/src/main/index.ts`).
 */
export function ownPath(href: string): string | null {
  if (typeof window === "undefined") return null;
  let url: URL;
  try {
    // Relative too: an imported Discord channel mention is `/chat?channel=…`.
    url = new URL(href, window.location.href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  if (!webAddressRow(url.pathname)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
