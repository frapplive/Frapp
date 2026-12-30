import { SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import { isMoveScreenName } from "@repo/observability";
import {
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation/web-addresses";
import { ONE_SHOT_PARAMS, OTHER_PERSON_PARAM } from "./places";

/**
 * The parameter names a route is known to open with. A link can carry any
 * word as a parameter's name, so one that isn't here is left out rather
 * than sent (as web keeps only its address table's).
 */
const KNOWN_PARAMS: ReadonlySet<string> = new Set<string>([
  "id",
  "kind",
  "list",
  OTHER_PERSON_PARAM,
  ...Object.values(ONE_SHOT_ADDRESS_PARAMS),
  ...Object.values(WEB_ADDRESS_PARAMS).flatMap((page) => Object.values(page)),
]);

/** Settings' own pages, by the ids its addresses hold. */
const SETTINGS_PAGE_IDS: ReadonlySet<unknown> = new Set(
  SETTINGS_PAGES.map((page) => page.id),
);

/**
 * The name a move's span carries for a new-look phone route (#7604): its
 * route file's segments (expo-router's `useSegments`, so a
 * catch-all is `[missing]`, never the words it caught) and the names of the
 * known parameters it was opened with, never their values.
 * `/channel?channel=…&thread=…` is `channel/thread`; the tabs' home is
 * `home`, and the list of a member's own chapters before the app is
 * `choose-chapter`, as on web, where `chapters` is a council's. Settings'
 * pages share one route, and each goes by its own name:
 * `/settings-page?page=billing` is `settings-page/billing`. A value that is no
 * page of ours, which a link can hold, is `settings-page/page`. `of`, the
 * address as it is (`pathname` and the values), re-arms the marker when the
 * same route opens something else. `unmarked`, the same without what its screen
 * takes off it (`ONE_SHOT_PARAMS`), doesn't. Neither is ever sent.
 */
export function moveScreenFor(
  routeSegments: readonly string[],
  pathname: string,
  params: Readonly<Record<string, unknown>>,
): { screen: string; of: string; unmarked: string } {
  const segments = routeSegments
    .filter((segment) => segment && !/^\(.*\)$/.test(segment))
    .map((segment) => segment.replace(/^\[\.\.\.(\w+)\]$/, "[$1]"))
    .map((segment) =>
      isMoveScreenName(segment) && !segment.includes("/") ? segment : "[id]",
    );
  if (routeSegments[0] === "(auth)" && segments[0] === "chapters") {
    segments[0] = "choose-chapter";
  }
  const last = segments[segments.length - 1];
  const keys = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== "")
    .sort();
  const page =
    last === "settings-page" && SETTINGS_PAGE_IDS.has(params.page)
      ? String(params.page)
      : null;
  // The parameter the name has already.
  const named = page ? "page" : last?.replace(/^\[(\w+)\]$/, "$1");
  const opens = keys.filter((key) => key !== named && KNOWN_PARAMS.has(key));
  const parts = [...segments, ...(page ? [page] : []), ...opens];
  const addressOf = (held: readonly string[]) =>
    `${pathname}?${held.map((key) => `${key}=${String(params[key])}`).join("&")}`;
  return {
    screen: parts.length ? parts.join("/") : "home",
    of: addressOf(keys),
    unmarked: addressOf(keys.filter((key) => !ONE_SHOT_PARAMS.includes(key))),
  };
}
