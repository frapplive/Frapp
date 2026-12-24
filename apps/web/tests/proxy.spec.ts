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
      matcher: expect.arrayContaining(["/", "/sign-in"]),
    });
  });

  test("matcher gates every protected and auth route, skipping only dashboard prefetches", async () => {
    // Compiled by Next's own build-time matcher code, so this checks what a
    // deployment actually runs, not a hand-copied regex.
    const { config, PROTECTED_PAGES, PROTECTED_ROUTE_PREFIXES, AUTH_ROUTES } =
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
      "/welcome",
      "/start-council",
      "/found",
      "/dashboard",
      ...PROTECTED_PAGES,
    ];
    for (const path of staticRoutes) {
      expect(onNavigation(path), path).toBe(true);
      expect(onPrefetch(path), path).toBe(true);
    }
    expect(onNavigation("/index.rsc"), "/index.rsc").toBe(true);
    // Only the page itself: a public one sits under it.
    expect(onNavigation("/recruitment/confirm")).toBe(false);

    const dynamicPrefixes = PROTECTED_ROUTE_PREFIXES.filter(
      (prefix) => !staticRoutes.includes(prefix),
    );
    expect(dynamicPrefixes.length).toBeGreaterThan(10);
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

  test("gates every page of the new Frapp's shell and its own pages outside it", async () => {
    // `/meetings` and `/whats-new` (2026-11-22) were once left out
    // of both lists, so a signed-out visit rendered an empty shell instead of
    // going to sign-in, and the check above, which only holds the two lists
    // to each other, stayed green. Since the flip (#6460) the pages are the
    // new tree's: the shell's, and `(standalone)`'s but sign-in.
    const { readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { needsAuth, AUTH_ROUTES } = await import("../proxy");
    const routesIn = (group: string) => {
      const dir = join(__dirname, "../app/(frapp)", group);
      return readdirSync(dir)
        .filter(
          (name) =>
            statSync(join(dir, name)).isDirectory() &&
            !name.startsWith("(") &&
            !name.startsWith("[") &&
            !name.startsWith("_"),
        )
        .map((name) => `/${name}`);
    };
    const shell = routesIn("(shell)");
    expect(shell.length).toBeGreaterThan(10);
    const standalone = routesIn("(standalone)").filter(
      (route) => !AUTH_ROUTES.includes(route),
    );
    expect(standalone).toContain("/join");
    for (const route of [...shell, ...standalone]) {
      expect(needsAuth(route), route).toBe(true);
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

  test("leaves the new app's public pages open to a signed-out prospect", async () => {
    // 3G9 (#7422): a prospect opens the interest form and the withdraw link
    // with no account, and an old bid link (`/bid`, `/recruitment/confirm`)
    // still opens its page. Gating them would send every prospect to sign-in
    // instead of the form. The Frapp team's council review (#8756) opens
    // signed out and asks for the sign-in itself. And the page a desktop
    // app's sign-in ends on (#4841).
    const { needsAuth } = await import("../proxy");
    const open = [
      "/f/sigma-spring",
      "/withdraw",
      "/recruitment/confirm",
      "/bid",
      "/council-review",
      "/school",
      "/desktop-sign-in",
      // A council event's code on the big screen, and what scanning it opens.
      "/event-code/abc",
      "/check-in",
    ];
    for (const route of open) {
      expect(needsAuth(route), route).toBe(false);
    }
  });
});
