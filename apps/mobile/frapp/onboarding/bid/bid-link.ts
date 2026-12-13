import { BID_PATH, isOnOneOfOrigins } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { bidConfirmPath, bidFlowPath } from "../join/join-paths";

/**
 * The paper bid's confirm link on the web (`/recruitment/confirm#<token>`).
 * TODO(#6561): move beside `BID_PATH` in `@repo/validation`.
 */
const BID_CONFIRM_WEB_PATH = "/recruitment/confirm";

/**
 * A bid's link, read as the phone's bid screen (Cutover 4.3, #6561).
 *
 * The bid email's button is `<web origin>/bid#<token>`, and the paper bid's
 * confirm is `<web origin>/recruitment/confirm#<token>`: the token rides in
 * the fragment, which no server sees. The phone's routes carry it as a
 * search parameter instead (`/x/bid?token=…`, as `/x/join` does), since a
 * route's fragment isn't one of its params. `/bid` with no token is the
 * projector's link: the bids waiting for the signed-in account.
 *
 * Read from the system (`app/+native-intent.tsx`) in every form a link
 * takes: this build's web origin, a bare path, or the app's own scheme
 * (`frapp://bid#…`). Anything else, a bid path on another site included,
 * answers null and passes on as it came.
 */
export function bidPathForLink(
  raw: string,
  origins: readonly string[] = [webAppOrigin()],
): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim(), "frapp-relative://local");
  } catch {
    return null;
  }
  let pathname: string;
  if (url.protocol === "frapp-relative:") {
    pathname = url.pathname;
  } else if (url.protocol === "http:" || url.protocol === "https:") {
    if (!isOnOneOfOrigins(url, origins)) return null;
    pathname = url.pathname;
  } else {
    // `frapp://bid#…`: the host is the first segment.
    pathname = `/${url.host}${url.pathname}`;
  }
  pathname = pathname.replace(/\/+$/, "") || "/";
  const token =
    decodeToken(url.hash.replace(/^#/, "")) ??
    decodeToken(url.searchParams.get("token") ?? "");
  if (pathname === BID_PATH) return bidFlowPath(token);
  if (pathname === BID_CONFIRM_WEB_PATH && token) return bidConfirmPath(token);
  return null;
}

function decodeToken(raw: string): string | null {
  let value = raw.trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  return value.length > 0 ? value : null;
}

/**
 * The same bid on the web, for a phone whose new Frapp isn't on: today's
 * phone has no bid screen, so the browser answers it.
 */
export function webBidUrl(
  kind: "bid" | "confirm",
  token: string | null,
  origin: string = webAppOrigin(),
): string {
  const path = kind === "bid" ? BID_PATH : BID_CONFIRM_WEB_PATH;
  return `${origin}${path}${token ? `#${encodeURIComponent(token)}` : ""}`;
}
