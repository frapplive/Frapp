import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { extractInviteTokenFromQuery } from "@repo/validation";
import { createRefreshRefusalLogger } from "@repo/observability";
import { assignResolvedRedirect } from "./lib/auth/redirect";
import { authLinkTarget, rootTarget } from "./lib/auth/root-redirect";
import { RING_COOKIE, isHandedToBeta, memberUrl } from "./lib/release-ring.js";
import { reportServerAuthFailure } from "./lib/sentry/auth-failures";

export const AUTH_ROUTES = ["/sign-in"];
/**
 * The pages a session is needed for: every page of the new Frapp's shell,
 * and its pages outside it that an account reaches (joining, the welcome,
 * Start a council, founding a chapter). Not sign-in, the public pages
 * (`/f/<slug>`, `/withdraw`, and `/bid` and `/recruitment/confirm`, where old
 * bid links land), `/council-review` and the school's `/school` (which ask for
 * a sign-in themselves) or `/desktop-sign-in`. The old app's addresses whose
 * job moved never reach the proxy: `next.config.js` redirects them first
 * (`frapp/flip-map.js`). `tests/proxy.spec.ts` holds every page of the shell
 * to this list.
 */
export const PROTECTED_ROUTE_PREFIXES = [
  "/dashboard",
  "/members",
  "/events",
  "/documents",
  // Backwork's bulk upload, `/backwork/upload`.
  "/backwork",
  "/chat",
  "/billing",
  "/profile",
  "/settings",
  "/meetings",
  "/messages",
  "/rush",
  "/photos",
  "/whats-new",
  "/suggestions",
  "/chapters",
  // A council's event, in a chapter's own Frapp (#8909).
  "/council-events",
  "/setup",
  "/gallery",
  "/join",
  "/welcome",
  "/start-council",
  // Founding a chapter (Cutover 4.4, #6562).
  "/found",
];

/** Gated alone: a council's Recruitment, with a public page under it. */
export const PROTECTED_PAGES = ["/recruitment"];

export function needsAuth(pathname: string) {
  return (
    PROTECTED_PAGES.includes(pathname) ||
    PROTECTED_ROUTE_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  );
}

function isAuthRoute(pathname: string) {
  return AUTH_ROUTES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Where an unsigned request for a gated path is sent.
 *
 * `NextURL.clone()` keeps the inbound query string. An invite link
 * `/join?token=…` would otherwise land on
 * `/sign-in?token=…&redirectTo=/join?token=…`, putting the invite token in
 * two places. The sign-in page does not read `token`, but Vercel logs,
 * Referer headers, and any future auth-token parser would. The invite belongs
 * only inside `redirectTo`, which is how the join page itself builds this
 * hop (`frapp/onboarding/find/find-chapter.tsx`).
 */
export function buildSignInRedirectUrl(requestUrl: URL): URL {
  const destination = new URL(requestUrl.href);
  const redirectTo = `${requestUrl.pathname}${requestUrl.search}`;
  destination.pathname = "/sign-in";
  destination.search = "";
  destination.hash = "";
  destination.searchParams.set("redirectTo", redirectTo);
  return destination;
}

/**
 * An invite link (#5625). It reaches `/join` signed out on every device
 * instead of `/sign-in`, because the invite card is what a visitor with no
 * account sees first: the chapter, who sent it, and the ways in. The card
 * reads the invite with the public `POST /v1/invites/details`, token-scoped,
 * which for a live link does carry some member data (#6560): the sharer's
 * first name, last initial, office and face, the inviting officer's display
 * name, and the house's members as faces and initials, never their names.
 * On a phone it also offers the app (#4002). `/join` without an invite still
 * needs a session.
 */
export function isInviteVisit(request: NextRequest): boolean {
  return (
    request.nextUrl.pathname === "/join" &&
    extractInviteTokenFromQuery((key) =>
      request.nextUrl.searchParams.get(key),
    ) !== null
  );
}

type CookieTuple = { name: string; value: string; options: CookieOptions };

type ResponseHolder = { current: NextResponse };

type SupabaseEnv = {
  url: string;
  anonKey: string;
};

function readSupabaseEnv(): SupabaseEnv | null {
  if (
    process.env.SUPABASE_AUTH_BYPASS === "true" &&
    process.env.NODE_ENV !== "production"
  ) {
    return null;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Supabase env vars missing in production. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      );
    }
    return null;
  }
  return { url, anonKey };
}

/**
 * Lazy Supabase server-client factory.
 *
 * `createServerClient` is invoked per request (never at module load) so this
 * module can be imported in environments without production Supabase secrets.
 *
 * The signed-out Playwright run in CI (`npm run test:floor`) is not an example of the
 * missing-vars path, despite being the usual reason this matters:
 * `playwright.config.ts` injects stand-ins for both vars, so it reaches
 * passthrough via the `SUPABASE_AUTH_BYPASS` branch in `readSupabaseEnv()`
 * instead — see the comment at the `if (!env)` guard below.
 */
function createSupabaseProxyClient(
  env: SupabaseEnv,
  request: NextRequest,
  responseHolder: ResponseHolder,
) {
  return createServerClient(env.url, env.anonKey, {
    auth: {
      // The proxy's `getSession()` is usually the first to refresh an expired
      // session on web, so a refresh Auth refuses here, which clears the
      // cookies, is reported here too (#4438). One logger per request: its
      // state is that request's refresh.
      debug: createRefreshRefusalLogger({
        report: reportServerAuthFailure,
        screen: () => request.nextUrl.pathname,
      }),
    },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieTuple[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        responseHolder.current = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          responseHolder.current.cookies.set(name, value, options),
        );
      },
    },
  });
}

export async function proxy(request: NextRequest) {
  // A beta browser's request goes on to the beta build, whose own proxy
  // makes every decision below, so the session is checked once. The Host
  // header, because that is what the rewrite itself is matched on.
  if (
    isHandedToBeta(
      request.headers.get("host"),
      request.cookies.get(RING_COOKIE)?.value,
    )
  ) {
    return NextResponse.next();
  }

  const responseHolder: ResponseHolder = {
    current: NextResponse.next({
      request: {
        headers: request.headers,
      },
    }),
  };

  const { pathname } = request.nextUrl;
  const at = memberUrl(request.nextUrl.href);
  const env = readSupabaseEnv();

  // Environments without Supabase credentials, or with SUPABASE_AUTH_BYPASS
  // set (e.g. the signed-out Playwright run in CI), cannot make auth
  // decisions. All routes proceed without redirects so pages render their
  // actual content. Real deployments always have valid env vars and never
  // set the bypass flag.
  if (!env) {
    return responseHolder.current;
  }

  // `/` is only a redirect (`lib/auth/root-redirect.ts`), answered here so
  // it costs no page function of its own (#7463).
  const atRoot = pathname === "/";
  if (atRoot) {
    const link = authLinkTarget(request.nextUrl.searchParams);
    if (link) return NextResponse.redirect(new URL(link, at));
  }

  const supabase = createSupabaseProxyClient(env, request, responseHolder);
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (atRoot) {
    // The headers carry any cookies a refresh just set.
    return NextResponse.redirect(
      new URL(rootTarget(request.nextUrl.searchParams, session !== null), at),
      { headers: responseHolder.current.headers },
    );
  }

  if (needsAuth(pathname) && !session && !isInviteVisit(request)) {
    const signInUrl = buildSignInRedirectUrl(at);
    return NextResponse.redirect(signInUrl, {
      headers: responseHolder.current.headers,
    });
  }

  if (session && isAuthRoute(pathname)) {
    const destination = new URL(at);
    assignResolvedRedirect(
      destination,
      request.nextUrl.searchParams.get("redirectTo"),
    );
    return NextResponse.redirect(destination, {
      headers: responseHolder.current.headers,
    });
  }

  return responseHolder.current;
}

/**
 * Which requests run the proxy at all.
 *
 * On Vercel the proxy is its own function invocation, billed as Fluid Active
 * CPU on top of the page render it guards. The `(dashboard)` layout is dynamic
 * (it reads cookies), so every visible nav `<Link>` prefetches with a server
 * request, and about twenty of them fire on each dashboard page load. Running
 * the session check on those doubled the function count for nothing, so the
 * second entry below skips router prefetches (`next-router-prefetch`) for the
 * `(dashboard)` routes only. That is safe there, and only there, because:
 *
 * - A prefetch of a dynamic route stops at its `loading.tsx` boundary, so the
 *   real navigation is always a separate, non-prefetch request, and the proxy
 *   runs on that one.
 * - The dashboard renders no member data on the server. Data comes from the
 *   API with the member's own token, so an unsigned prefetch gets an empty
 *   shell and no more.
 *
 * Since the flip (#6460) the `(dashboard)` routes are gone and the same
 * addresses are the new Frapp's shell pages, under the same rule they had
 * for every member on the new look since #8023 (served there by a rewrite
 * the proxy saw at the same address). Its layout reads no cookies, so the
 * first point above no longer holds for it as written; the second does, as
 * the shell reads everything from the API with the member's token.
 *
 * Everything else keeps the proxy on every request, prefetch or not:
 *
 * - `/`, sign-in, `/join`, `/welcome`, `/start-council`, `/found` and
 *   `/dashboard` are static.
 *   Next prefetches a static route whole and reuses that for the navigation
 *   with no second request, so a skipped prefetch would skip the redirect.
 * - `/` stays the plain string because Next only adds the root's transport
 *   forms (`/index.rsc` and the like) to a source that is exactly `"/"`.
 * - Only Next's own header is excluded, not the browser's `Purpose: prefetch`.
 *   A browser prerender is activated as the navigation itself.
 *
 * A *full* prefetch of a dashboard route (`prefetch={true}` on a `<Link>`, or
 * `router.prefetch` with the full kind) is reused by the navigation with no
 * second request. Next 16.5 sends that fetch without `next-router-prefetch`
 * (`segment-cache/cache.js`, "We omit the prefetch header from a legacy full
 * prefetch"), so the proxy still runs on it; the session check simply happens
 * when the fetch is made instead of at the click. The new app's Settings
 * doors and its close make full prefetches this way
 * (`frapp/shell/use-prefetch-pages.ts`, #7605): one each as a menu opens or
 * the window mounts, not one per row. If Next ever sends the header on a full
 * prefetch, this skip would let a reused one past the proxy, so recheck it on
 * a Next upgrade.
 *
 * Next reads this object statically at build time, so it must stay a literal:
 * a `.map()` over `PROTECTED_ROUTE_PREFIXES` would be silently ignored. That
 * is why the dashboard prefixes are written out again in the regex.
 * `tests/proxy.spec.ts` compiles this with Next's own matcher code and checks
 * it against both arrays above, so the two cannot drift apart unnoticed.
 */
export const config = {
  matcher: [
    "/",
    "/sign-in",
    "/join",
    "/welcome",
    "/start-council",
    "/found",
    "/recruitment",
    "/dashboard/:path*",
    {
      source:
        "/((?:members|events|documents|backwork|chat|billing|profile|settings|meetings|messages|rush|photos|whats-new|suggestions|chapters|council-events|setup|gallery)(?:/.*)?)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
