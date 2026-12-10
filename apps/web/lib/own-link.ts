/**
 * This dashboard's own links (#7609): the origin a record mention is read on
 * besides production's, and a link to this dashboard as the path it opens in
 * the same window. Read by both chats, today's and the new look's.
 */

/** This dashboard's own origin, for the mention readers; none on the server. */
export function ownOrigins(): string[] {
  return typeof window === "undefined" ? [] : [window.location.origin];
}

/**
 * A link to this dashboard itself, as the path it opens in this window, or
 * `null` for anything else. A Frapp link clicked in chat stays in the window,
 * as Slack and Linear open their own links in place: a new tab would lose the
 * member's place, and the desktop app, which catches every new window,
 * reloaded the whole app for it (`apps/desktop/src/main/index.ts`).
 */
export function ownPath(href: string): string | null {
  if (typeof window === "undefined") return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
