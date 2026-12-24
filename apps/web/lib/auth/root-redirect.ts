/**
 * Where `/` sends a visit. `/` has no screen of its own (`app/page.tsx`
 * says why), so it is only this rule.
 *
 * A real deployment answers `/` in the proxy (`proxy.ts`), so a visit costs
 * no page function (#7463: about two thirds of `/` hits on staging were a
 * cold start of that page, and the desktop app opened `/` on every launch).
 * `app/page.tsx` runs the same rule only where the proxy can't decide,
 * without Supabase env or with the CI auth bypass.
 */

import { SPACE_LINK_PARAM } from "@repo/validation";

/** What `app/auth/callback/route.ts` reads to finish or report a sign-in return. */
export const AUTH_LINK_PARAMS = ["code", "error_code", "error"] as const;

/**
 * A Google or Apple return GoTrue sent to the Site URL, which is `/`,
 * whenever its redirect target is not on the allow list
 * (`frapp-internal/services/supabase-auth-settings.mdx`). It goes to the route that exchanges its
 * `code`, rather than being dropped on the hop to `/sign-in`. Decided before
 * any session read, so a return doesn't pay a refresh.
 */
export function authLinkTarget(query: URLSearchParams): string | null {
  return AUTH_LINK_PARAMS.some((name) => query.has(name))
    ? `/auth/callback?${query}`
    : null;
}

/**
 * With a session, the app's first page, Messages (`HOME_PATH` in
 * `frapp/routes.ts`, the flip map's `/`; `frapp/flip-map.spec.ts` holds the
 * three together); without one, the sign-in form, keeping the query so a
 * `/?redirectTo=…` still reaches the form that reads it.
 *
 * An email's `/?space=…` (`spaceLink`) keeps its council or chapter either
 * way: the page after it is what reads it.
 */
export function rootTarget(query: URLSearchParams, signedIn: boolean): string {
  const space = query.get(SPACE_LINK_PARAM);
  const home = space
    ? `/messages?${new URLSearchParams({ [SPACE_LINK_PARAM]: space })}`
    : "/messages";
  if (signedIn) return home;
  if (space) {
    return `/sign-in?${new URLSearchParams({ redirectTo: home })}`;
  }
  return query.size > 0 ? `/sign-in?${query}` : "/sign-in";
}
