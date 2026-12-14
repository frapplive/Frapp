import { isMoveScreenName } from "@repo/observability";

/**
 * The name a move's span carries for a new-look phone route (#7604): its
 * route file's segments under `/x` (expo-router's `useSegments`, so a
 * catch-all is `[missing]`, never the words it caught) and the names of the
 * parameters it was opened with, never their values.
 * `/x/channel?channel=…&thread=…` is `channel/thread`; the tabs' home is
 * `home`. `of`, the address as it is (`pathname` and the values), re-arms
 * the marker when the same route opens something else; it is never sent.
 */
export function moveScreenFor(
  routeSegments: readonly string[],
  pathname: string,
  params: Readonly<Record<string, unknown>>,
): { screen: string; of: string } {
  const segments = routeSegments
    .filter((segment) => segment && segment !== "x" && !/^\(.*\)$/.test(segment))
    .map((segment) => segment.replace(/^\[\.\.\.(\w+)\]$/, "[$1]"))
    .map((segment) =>
      isMoveScreenName(segment) && !segment.includes("/") ? segment : "[id]",
    );
  const last = segments[segments.length - 1];
  const keys = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== "")
    .sort();
  const opens = keys.filter(
    (key) => key !== last?.replace(/^\[(\w+)\]$/, "$1") && /^[a-z][a-z-]*$/.test(key),
  );
  const parts = [...segments, ...opens];
  return {
    screen: parts.length ? parts.join("/") : "home",
    of: `${pathname}?${keys.map((key) => `${key}=${String(params[key])}`).join("&")}`,
  };
}
