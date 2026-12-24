// No "use client" directive: this module has no browser dependency and is
// imported by the `/auth/callback` route handler as well as by the sign-in and
// sign-up client pages. A client-marked module imported from server code
// arrives as a client reference, not as callable functions.

import {
  STALE_OAUTH_RETURN_CODE,
  STALE_OAUTH_RETURN_COPY,
} from "@repo/hooks/auth-error-copy";

const DEFAULT_DASHBOARD_PATH = "/chat";
const AUTH_ROUTE_PREFIXES = ["/sign-in", "/sign-up"];

function isAuthRoutePath(pathname: string): boolean {
  return AUTH_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Sign-in, with the address to open afterwards kept in `redirectTo`. */
export function signInPath(redirectTo: string): string {
  return `/sign-in?${new URLSearchParams({ redirectTo })}`;
}

/** The path Google and Apple send the member back to (`app/auth/callback/route.ts`). */
export const AUTH_CALLBACK_PATH = "/auth/callback";

/**
 * A host that no real URL resolves against; the guard's only use for it is
 * detecting when a candidate path escaped it.
 */
const GUARD_ORIGIN = "https://redirect-guard.invalid";

/**
 * The open-redirect guard the proxy applies, applied again wherever a
 * `redirectTo` value is consumed: anything that is not a same-origin path
 * falls back to the dashboard default.
 *
 * Decided by the URL parser, not by string prefixes. `startsWith("/")` admits
 * `//evil.example` (protocol-relative) and `/\evil.example` (the WHATWG parser
 * treats `\` as `/` in https URLs), and both leave the origin the moment
 * something does `new URL(value, origin)` — which `/auth/callback` must, to
 * build its redirect. Resolving the candidate against a sentinel origin and
 * checking the origin survived catches every such shape at once, and the
 * value handed back is the parser's own normalised path + query + fragment.
 */
export function resolveRedirectPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/")) {
    return DEFAULT_DASHBOARD_PATH;
  }
  let parsed: URL;
  try {
    parsed = new URL(value, GUARD_ORIGIN);
  } catch {
    return DEFAULT_DASHBOARD_PATH;
  }
  if (parsed.origin !== GUARD_ORIGIN) {
    return DEFAULT_DASHBOARD_PATH;
  }
  const returned = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  // A first parse of `/.//evil.example` stays on GUARD_ORIGIN with pathname
  // `//evil.example`. The next `new URL(returned, origin)` treats that as
  // protocol-relative and leaves the origin — which is how `/auth/callback`
  // and `router.replace` would send a member off-site. Refuse it here.
  try {
    const again = new URL(returned, GUARD_ORIGIN);
    if (again.origin !== GUARD_ORIGIN) {
      return DEFAULT_DASHBOARD_PATH;
    }
  } catch {
    return DEFAULT_DASHBOARD_PATH;
  }
  return returned;
}

/**
 * Write a guarded `redirectTo` onto a URL the way the WHATWG parser needs:
 * pathname, search, and hash as separate fields.
 *
 * Assigning `/join?token=…` to `pathname` encodes the `?` (`/join%3Ftoken=…`)
 * and drops the invite. The proxy used to do that on the signed-in bounce off
 * `/sign-in` / `/sign-up`, which is how a member who already has a session
 * (another tab, a just-finished Google or Apple return that then re-requests
 * `/sign-in`)
 * never reached `/join`. `startsWith("/")` also admitted protocol-relative
 * values the rest of the auth surface already refuses via
 * {@link resolveRedirectPath}.
 */
export function assignResolvedRedirect(
  url: URL,
  redirectTo: string | null | undefined,
): void {
  const parsed = new URL(resolveRedirectPath(redirectTo), GUARD_ORIGIN);
  url.pathname = parsed.pathname;
  url.search = parsed.search;
  url.hash = parsed.hash;
  // The caller is the signed-in bounce off `/sign-in` / `/sign-up`. Sending
  // them back to an auth route loops (`ERR_TOO_MANY_REDIRECTS`). The old
  // pathname-stuffing accidentally broke that loop when `redirectTo` had a
  // query (`/sign-in%3F…` is not an auth route); keep the invite query and
  // still refuse the loop.
  if (isAuthRoutePath(url.pathname)) {
    url.pathname = DEFAULT_DASHBOARD_PATH;
    url.search = "";
    url.hash = "";
  }
}

/**
 * Where a Google or Apple return should land.
 *
 * Not `${origin}${redirectTo}` directly: `@supabase/ssr`'s browser client runs
 * the PKCE flow, so GoTrue answers a provider return with `?code=…` appended
 * to the redirect URL, and that code has to be exchanged for a session by
 * whoever receives it. Every dashboard path is behind `proxy.ts`, which sees
 * no session and bounces the request to `/sign-in?redirectTo=<path?code=…>`,
 * burying the code inside a query parameter where no client ever exchanges it.
 *
 * So the return lands on `/auth/callback`, which is outside the proxy's
 * matcher, exchanges the code server-side against the cookie-held verifier,
 * and only then redirects to `next`. `next` is re-validated there with
 * `resolveRedirectPath`, so the guard holds even if this URL is tampered with
 * in transit.
 */
export function buildAuthCallbackUrl(
  origin: string,
  redirectTo: string,
  options: { intent?: AuthCallbackIntent } = {},
): string {
  const url = new URL(AUTH_CALLBACK_PATH, origin);
  url.searchParams.set("next", resolveRedirectPath(redirectTo));
  if (options.intent) {
    url.searchParams.set(AUTH_CALLBACK_INTENT_PARAM, options.intent);
  }
  return url.toString();
}

/**
 * Which screen started the round trip.
 *
 * - `sign-in`, on an OAuth start from the sign-in screen. Nothing reads it
 *   since the "New account created" notice it drove (#3786) was replaced by
 *   s02's "Already in a chapter?" line (2026-11-15): a provider return with no
 *   intent is handled the same way, a failed code being a real failure.
 * - `link`, on Link Google or Apple from Settings → Account (#2223). The member
 *   is already signed in, so a failed return goes back to `next` with
 *   {@link LINK_ERROR_PARAM} rather than to `/sign-in`, which would bounce a
 *   signed-in member straight back without saying why.
 *
 * Email sign-in never comes back here: every Auth email carries a 6-digit
 * code and no link (#6134, #6136).
 */
export type AuthCallbackIntent = "sign-in" | "link";
/** The GoTrue code a failed link carries back to Settings → Account (#2223). */
export const LINK_ERROR_PARAM = "linkError";
export const AUTH_CALLBACK_INTENT_PARAM = "intent";

/** The toast title over {@link describeAuthError}'s line on `/sign-in`. */
export const AUTH_ERROR_TITLE = "Sign-in didn't finish";

/**
 * Member-facing wording for the `authError` `/auth/callback` hands to
 * `/sign-in` when a Google or Apple return didn't become a session.
 * `access_denied` and the three identity-collision codes are GoTrue's
 * `error_code` values, and `bad_oauth_state` is GoTrue's for a stale return;
 * `exchange_failed` and `missing_code` are this app's own.
 */
export function describeAuthError(code: string): string {
  switch (code) {
    case "access_denied":
      return "Google or Apple didn't finish signing you in. Try again, or email yourself a code.";
    case "exchange_failed":
      // Every exchange error lands here: a stale or used code, a lost
      // verifier cookie, or an Auth outage. Say none of them as the cause.
      return "Google or Apple sign-in didn't go through. Try again, or email yourself a code.";
    case "missing_code":
      return "Sign-in came back incomplete. Try again, or email yourself a code.";
    case STALE_OAUTH_RETURN_CODE:
      return STALE_OAUTH_RETURN_COPY;
    case "identity_already_exists":
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Sign in with your password or an email code. Google or Apple can attach to that same account on later visits.";
    default:
      return "Email yourself a code below, or sign in with your password.";
  }
}
