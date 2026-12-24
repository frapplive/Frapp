import { readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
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

  /** The pages in one of `app/(frapp)/`'s groups, as their addresses. */
  const pagesIn = (group: string) => {
    const root = join(__dirname, "../app/(frapp)", group);
    return readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => basename(file) === "page.tsx")
      .map((file) => `/${dirname(file)}`)
      .filter((route) => !route.startsWith("/[..."));
  };
  const visitOf = (route: string) => route.replace(/\[\w+\]/g, "abc");

  test("the pages that open signed out are the folders that hold them (#8155)", async () => {
    const { OPEN_PAGES } = await import("../lib/auth/open-pages");
    const folders = ["(public)", "(open)", "(handoff)"].flatMap(pagesIn);
    expect([...OPEN_PAGES]).toEqual(folders.sort());
  });

  test("runs on every address but the open pages and the app's own files", async () => {
    // Compiled by Next's own build-time matcher code, so this checks what a
    // deployment actually runs, not a hand-copied regex.
    const { config, AUTH_ROUTES } = await import("../proxy");
    const { OPEN_PAGES } = await import("../lib/auth/open-pages");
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

    // Static routes outside the shell's rule: Next reuses their prefetch as
    // the navigation, so the proxy must run on the prefetch too.
    const onEveryRequest = [
      "/",
      ...AUTH_ROUTES,
      ...pagesIn("(standalone)"),
      "/recruitment",
      "/dashboard",
    ];
    for (const path of onEveryRequest) {
      expect(onNavigation(path), path).toBe(true);
      expect(onPrefetch(path), path).toBe(true);
    }
    expect(onNavigation("/index.rsc"), "/index.rsc").toBe(true);

    const shell = pagesIn("(shell)")
      .map(visitOf)
      .filter((path) => !onEveryRequest.includes(path));
    expect(shell.length).toBeGreaterThan(10);
    for (const path of [
      ...shell,
      // An address with no page, and ones that only begin like an open page.
      "/no-such-page",
      "/members/x",
      "/withdraw/more",
      "/schools",
      "/f",
      "/f/one/two",
      "/from",
      "/from/one/two",
      "/authors",
    ]) {
      expect(onNavigation(path), path).toBe(true);
      expect(onPrefetch(path), path).toBe(false);
    }

    // Routes that answer without a page: a sign-in's return (the desktop
    // app's too, #4841), a join link's picture, a chapter's shared link, the
    // phone apps' link files.
    const handlers = readdirSync(join(__dirname, "../app"), {
      recursive: true,
      encoding: "utf8",
    })
      .filter((file) => /^route\.tsx?$/.test(basename(file)))
      .map((file) => `/${dirname(file)}`);
    expect(handlers).toContain("/join-card");

    for (const path of [
      ...OPEN_PAGES.map(visitOf),
      ...handlers.map(visitOf),
      "/robots.txt",
      "/favicon.ico",
      "/icon.png",
      "/apple-icon.png",
      "/brand/signet-emblem-B.png",
      "/emoji/1/a.png",
      "/pdfjs/pdf.worker.mjs",
      "/_next/static/a.js",
    ]) {
      expect(onNavigation(path), path).toBe(false);
    }
  });

  test("gates every page of the shell, its pages outside it, and an address with no page", async () => {
    // `/meetings` and `/whats-new` (2026-11-22) were once left out of the
    // list of gated pages, so a signed-out visit rendered an empty shell.
    // `/suggestions` failed the same way on the released build, which had no
    // such page yet (#8155).
    const { needsAuth, AUTH_ROUTES } = await import("../proxy");
    const gated = [...pagesIn("(shell)"), ...pagesIn("(standalone)")]
      .filter((route) => !AUTH_ROUTES.includes(route))
      .map(visitOf);
    expect(gated).toContain("/join");
    for (const route of [...gated, "/no-such-page", "/withdraw/more"]) {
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

  test("leaves the public pages and sign-in open to a signed-out visitor", async () => {
    // A prospect opens the interest form and the withdraw link with no
    // account, and an old bid link still opens its page (3G9, #7422). The
    // council review (#8756) and the school's page ask for the sign-in
    // themselves, and a desktop app's sign-in ends on its own (#4841).
    const { needsAuth } = await import("../proxy");
    for (const route of [
      "/sign-in",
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
    ]) {
      expect(needsAuth(route), route).toBe(false);
    }
  });
});
