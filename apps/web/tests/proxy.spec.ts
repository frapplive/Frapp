import { afterEach, beforeEach, describe, expect, test } from "vitest";

const SUPABASE_ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const;

describe("apps/web/proxy.ts", () => {
  const originalEnv: Partial<
    Record<(typeof SUPABASE_ENV_KEYS)[number], string | undefined>
  > = {};

  beforeEach(() => {
    for (const key of SUPABASE_ENV_KEYS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of SUPABASE_ENV_KEYS) {
      const prior = originalEnv[key];
      if (prior === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prior;
      }
    }
  });

  test("module imports without Supabase env vars set", async () => {
    // Regression: previously `createServerClient` was called at module
    // load, which crashed the CI Playwright webServer (no secrets in that
    // job). The proxy must be importable anywhere — env reads happen per
    // request, not at import time.
    const mod = await import("../proxy");
    expect(typeof mod.proxy).toBe("function");
    expect(mod.config).toMatchObject({
      matcher: expect.arrayContaining(["/", "/sign-in", "/sign-up"]),
    });
  });

  test("matcher gates every protected and auth route, skipping only dashboard prefetches", async () => {
    // Compiled by Next's own build-time matcher code, so this checks what a
    // deployment actually runs, not a hand-copied regex.
    const { config, PROTECTED_ROUTE_PREFIXES, AUTH_ROUTES } =
      await import("../proxy");
    // Internal Next module: it exports this at runtime, but its type
    // declarations leave it out.
    const { getMiddlewareMatchers } =
      (await import("next/dist/build/analysis/get-page-static-info.js")) as unknown as {
        getMiddlewareMatchers: (
          matcher: unknown,
          nextConfig: { basePath: string; i18n: undefined },
        ) => { regexp: string; missing?: unknown[] }[];
      };
    const compiled = getMiddlewareMatchers(config.matcher, {
      basePath: "",
      i18n: undefined,
    }).map((m) => ({ re: new RegExp(m.regexp), skipsPrefetch: !!m.missing }));
    const onNavigation = (path: string) =>
      compiled.some((m) => m.re.test(path));
    const onPrefetch = (path: string) =>
      compiled.some((m) => !m.skipsPrefetch && m.re.test(path));

    // Static routes: Next reuses their prefetch as the navigation, so the
    // proxy must run on the prefetch too.
    const staticRoutes = [
      "/",
      ...AUTH_ROUTES,
      "/join",
      "/no-access",
      "/welcome",
      "/start-council",
      "/found",
      "/bid-night",
      "/dashboard",
    ];
    for (const path of staticRoutes) {
      expect(onNavigation(path), path).toBe(true);
      expect(onPrefetch(path), path).toBe(true);
    }
    expect(onNavigation("/index.rsc"), "/index.rsc").toBe(true);

    const dynamicPrefixes = PROTECTED_ROUTE_PREFIXES.filter(
      (prefix) => !staticRoutes.includes(prefix),
    );
    expect(dynamicPrefixes.length).toBeGreaterThan(15);
    for (const prefix of dynamicPrefixes) {
      for (const path of [prefix, `${prefix}/x`]) {
        expect(onNavigation(path), path).toBe(true);
        expect(onPrefetch(path), path).toBe(false);
      }
      expect(onNavigation(`${prefix}x`), `${prefix}x`).toBe(false);
    }

    // And the other direction: every route the regex spells out is still a
    // protected prefix. A route deleted from the array but left in the regex
    // keeps a billed proxy run on a path that now 404s, which is how `polls`
    // outlived the `/polls` page (#3871) with every check above green.
    const spelled = config.matcher.flatMap((entry) =>
      typeof entry === "string" ? [] : [entry.source],
    );
    const alternatives = spelled.flatMap(
      (source) => /\(\?:([^)]*)\)/.exec(source)?.[1]?.split("|") ?? [],
    );
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives.map((name) => `/${name}`).sort()).toEqual(
      [...dynamicPrefixes].sort(),
    );

    for (const path of [
      "/robots.txt",
      "/auth/callback",
      // The desktop app's sign-in returns here signed out (#4841).
      "/auth/desktop",
      "/desktop-sign-in",
      "/_next/static/a.js",
    ]) {
      expect(onNavigation(path), path).toBe(false);
    }
  });

  test("gates every dashboard page: a route under app/(dashboard) is a protected prefix", async () => {
    // `/ask` (2026-11-22), `/meetings` and `/whats-new` were left out of
    // both lists, so a signed-out visit rendered an empty shell instead of
    // going to sign-in, and the check above, which only holds the two lists
    // to each other, stayed green.
    const { readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { PROTECTED_ROUTE_PREFIXES } = await import("../proxy");
    const dashboard = join(__dirname, "../app/(dashboard)");
    const routes = readdirSync(dashboard).filter(
      (name) =>
        statSync(join(dashboard, name)).isDirectory() &&
        !name.startsWith("(") &&
        !name.startsWith("_"),
    );
    expect(routes.length).toBeGreaterThan(10);
    for (const route of routes) {
      expect(PROTECTED_ROUTE_PREFIXES, `/${route}`).toContain(`/${route}`);
    }
  });

  test("proxy() returns a passthrough NextResponse when env is missing", async () => {
    const { proxy } = await import("../proxy");
    const { NextRequest } = await import("next/server");

    const request = new NextRequest("https://app.example.com/members");
    const response = await proxy(request);

    // Without env vars the proxy cannot make auth decisions; it must not
    // throw and must not redirect — the request is passed through so the
    // page itself can render (this is only hit in CI-shaped environments).
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  test("unsigned /join?token= bounce keeps the invite only inside redirectTo", async () => {
    const { buildSignInRedirectUrl } = await import("../proxy");
    const inbound = new URL("https://app.frapp.live/join?token=abc");
    const out = buildSignInRedirectUrl(inbound);

    expect(out.origin).toBe("https://app.frapp.live");
    expect(out.pathname).toBe("/sign-in");
    expect(out.searchParams.get("redirectTo")).toBe("/join?token=abc");
    expect(out.searchParams.get("token")).toBeNull();
    expect([...out.searchParams.keys()]).toEqual(["redirectTo"]);
  });

  test("unsigned bounce drops every inbound query key, not only token", async () => {
    const { buildSignInRedirectUrl } = await import("../proxy");
    const inbound = new URL(
      "https://app.frapp.live/join?token=abc&utm_source=officer#frag",
    );
    const out = buildSignInRedirectUrl(inbound);

    expect(out.hash).toBe("");
    expect(out.searchParams.get("utm_source")).toBeNull();
    expect(out.searchParams.get("redirectTo")).toBe(
      "/join?token=abc&utm_source=officer",
    );
  });

  test("an invite link reaches /join signed out on any device, and nothing else does (#5625)", async () => {
    const { isInviteVisit } = await import("../proxy");
    const { NextRequest } = await import("next/server");
    const visit = (url: string) => isInviteVisit(new NextRequest(url));

    expect(visit("https://app.frapp.live/join?token=abc")).toBe(true);
    expect(visit("https://app.frapp.live/join?code=abc")).toBe(true);
    expect(visit("https://app.frapp.live/join?token=abc&web=1")).toBe(true);
    // No invite, so no card to show: sign in first.
    expect(visit("https://app.frapp.live/join")).toBe(false);
    expect(visit("https://app.frapp.live/join?token=")).toBe(false);
    expect(visit("https://app.frapp.live/join?from=sign-in")).toBe(false);
    // Only /join: every other gated page still bounces to sign-in.
    expect(visit("https://app.frapp.live/chat?token=abc")).toBe(false);
  });

  test("every real URL the new Frapp serves is behind the sign-in gate", async () => {
    // `/x/...` is gated as a prefix, but a rewrite serves the new app at its
    // real URL, and the proxy sees that URL. `/messages` was gated because
    // today's app has the page; a page only the new app has (`/gallery`) is
    // gated only by being listed. Without this, a signed-out browser that
    // still holds the preview cookie is served the new page's shell.
    const { PROTECTED_ROUTE_PREFIXES } = await import("../proxy");
    const { NEW_FRAPP_ROUTES } = await import("../frapp/preview.js");
    expect(NEW_FRAPP_ROUTES.length).toBeGreaterThan(0);
    // Gated by its own entry, or by the entry it sits under
    // (`/backwork/upload` under `/backwork`, 3C13 #7305).
    for (const route of NEW_FRAPP_ROUTES) {
      expect(
        PROTECTED_ROUTE_PREFIXES.some(
          (prefix) => route === prefix || route.startsWith(`${prefix}/`),
        ),
        route,
      ).toBe(true);
    }
  });

  test("leaves the new app's public pages open to a signed-out prospect", async () => {
    // 3G9 (#7422): a prospect opens the interest form, the withdraw link and
    // the bid confirmation with no account. Gating them would send anyone
    // the rewrite serves them to (a previewer whose session lapsed, and
    // every prospect after the flip) to sign-in instead of the form.
    const { PROTECTED_ROUTE_PREFIXES } = await import("../proxy");
    // The bid page (#6561, `OPEN_ROUTES`) too: the bid email opens it
    // signed out, and the page asks for the sign-in itself.
    const { OPEN_ROUTES, PUBLIC_ROUTES } = await import("../frapp/preview.js");
    expect(PUBLIC_ROUTES.length).toBeGreaterThan(0);
    expect(OPEN_ROUTES).toContain("/bid");
    expect(OPEN_ROUTES).toContain("/recruitment/confirm");
    for (const route of [...PUBLIC_ROUTES, ...OPEN_ROUTES]) {
      expect(PROTECTED_ROUTE_PREFIXES, route).not.toContain(route);
      for (const prefix of PROTECTED_ROUTE_PREFIXES) {
        expect(route === prefix || route.startsWith(`${prefix}/`), route).toBe(
          false,
        );
      }
    }
  });
});
