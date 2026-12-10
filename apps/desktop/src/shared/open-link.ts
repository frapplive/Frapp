/**
 * The link that opens this app from the web dashboard in a browser
 * (#6491): `<scheme>://open`, or `<scheme>://open?channel=<id>` to land on
 * the chat channel the member was reading there. The dashboard's "Get the
 * desktop app" bar offers it to a member who already uses the app.
 *
 * Any web page can open the scheme, so the link can do two things and no
 * more: bring the window forward, and show a chat channel by its id. It
 * carries no address and no path, so it can't steer the window to a page of
 * its choosing, and above all not to the sign-in callback
 * (`shared/auth-link.ts`). The browser asks the member before it hands any
 * such link to the app.
 */

import { launchUrl } from "./app-url";

const MAX_LINK_LENGTH = 512;
/** A channel id is a UUID. */
const CHANNEL_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OpenLink = {
  /** The page to load in the app window, or `null` to leave it where it is. */
  readonly target: string | null;
};

/** An open link, or `null` for anything else. */
export function parseOpenLink(link: unknown, appOrigin: string, scheme: string): OpenLink | null {
  if (typeof link !== "string" || link.length > MAX_LINK_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== `${scheme}:`) return null;
  if (url.hostname !== "open" || (url.pathname !== "" && url.pathname !== "/")) return null;
  if (url.username !== "" || url.password !== "" || url.port !== "") return null;
  const channel = url.searchParams.get("channel");
  if (channel === null) return { target: null };
  // A channel that isn't an id is dropped, and the window still comes forward.
  if (!CHANNEL_PATTERN.test(channel)) return { target: null };
  const target = new URL(launchUrl(appOrigin));
  target.searchParams.set("channel", channel);
  return { target: target.toString() };
}
