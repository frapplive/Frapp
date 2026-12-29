import { oldLinkTarget } from "../settings/old-links";
import { flipRedirects } from "../flip-map";

/**
 * Where an address of the app ends up (#9423). The server sends an old one on
 * as it answers it (`flip-map.js`, and `/settings?tab=` in its page). The
 * shell opens its pages without asking the server, so it reads the same
 * rules here, and an old link in a message opens what it always did.
 */

type QueryRule = { type: string; key: string; value?: string };
type Redirect = {
  source: string;
  has?: QueryRule[];
  missing?: QueryRule[];
  destination: string;
};

const REDIRECTS: readonly Redirect[] = flipRedirects();

/** As Next reads a rule: any value but an empty one, or exactly its own. */
function holds(query: URLSearchParams, { key, value }: QueryRule): boolean {
  const given = query.getAll(key).at(-1);
  if (!given) return false;
  return value === undefined || new RegExp(`^${value}$`).test(given);
}

/** One redirect on, or `null` at an address the server answers itself. */
function next(url: URL): URL | null {
  const rule = REDIRECTS.find(
    ({ source, has = [], missing = [] }) =>
      source === url.pathname &&
      has.every((each) => holds(url.searchParams, each)) &&
      !missing.some((each) => holds(url.searchParams, each)),
  );
  if (rule) {
    const to = new URL(
      rule.destination.replace(/:(\w+)/g, (_, key: string) =>
        encodeURIComponent(url.searchParams.getAll(key).at(-1) ?? ""),
      ),
      url,
    );
    // The query rides along, and the target's own words win.
    const query = new URLSearchParams(url.search);
    for (const [key, value] of to.searchParams) query.set(key, value);
    to.search = query.toString();
    to.hash = url.hash;
    return to;
  }
  if (url.pathname !== "/settings") return null;
  const page = oldLinkTarget(Object.fromEntries(url.searchParams));
  return page === null ? null : new URL(page, url);
}

/** The address `url` ends up at: itself, unless it is an old one. */
export function landsAt(url: URL): URL {
  let at = url;
  // No chain is this long; a rule that led back to itself stops here.
  for (let hops = 0; hops < 5; hops += 1) {
    const on = next(at);
    if (!on || on.href === at.href) return at;
    at = on;
  }
  return at;
}
