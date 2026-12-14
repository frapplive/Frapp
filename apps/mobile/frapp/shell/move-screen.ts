import { isMoveScreenName } from "@repo/observability";

/**
 * The name a move's span carries for a new-look phone route (#7604): its
 * path under `/x` and the names of the parameters it was opened with, never
 * their values. `/x/channel?channel=…&thread=…` is `channel/thread`; the
 * tabs' home is `home`. `of` re-arms the marker when the same route opens
 * something else; it is never sent.
 */
export function moveScreenFor(
  pathname: string,
  params: Readonly<Record<string, unknown>>,
): { screen: string; of: string } {
  const segments = pathname
    .split("/")
    .filter((segment) => segment && segment !== "x")
    .map((segment) => (isMoveScreenName(segment) ? segment : "[id]"));
  const last = segments[segments.length - 1];
  const keys = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== "")
    .sort();
  const opens = keys.filter(
    (key) => key !== last && /^[a-z][a-z-]*$/.test(key),
  );
  const parts = [...segments, ...opens];
  return {
    screen: parts.length ? parts.join("/") : "home",
    of: `${pathname}?${keys.map((key) => `${key}=${String(params[key])}`).join("&")}`,
  };
}
