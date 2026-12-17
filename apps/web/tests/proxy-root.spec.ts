import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

/**
 * `proxy()` answering `/` itself (#7463), so a visit to `/`, which the
 * desktop app used to make on every launch, runs no page function.
 * `getSession` is stubbed per test, so no network is touched.
 */
const getSession = vi.fn();
let refreshCookies: { name: string; value: string }[] = [];

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: {
      cookies: {
        setAll: (
          cookies: { name: string; value: string; options: object }[],
        ) => void;
      };
    },
  ) => ({
    auth: {
      getSession: async () => {
        if (refreshCookies.length > 0) {
          options.cookies.setAll(
            refreshCookies.map((c) => ({ ...c, options: { path: "/" } })),
          );
        }
        return getSession();
      },
    },
  }),
}));

describe("proxy(): / is answered in the proxy (#7463)", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test");
    vi.stubEnv("SUPABASE_AUTH_BYPASS", "");
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session: null } });
    refreshCookies = [];
  });
  afterEach(() => vi.unstubAllEnvs());

  async function visit(url: string) {
    const { proxy } = await import("../proxy");
    const { NextRequest } = await import("next/server");
    return proxy(new NextRequest(url));
  }

  test("sends a member with a session to messages", async () => {
    getSession.mockResolvedValue({ data: { session: { user: { id: "u" } } } });
    const response = await visit("https://app.frapp.live/");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://app.frapp.live/messages",
    );
  });

  test("sends a visitor without a session to the sign-in form", async () => {
    const response = await visit("https://app.frapp.live/");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://app.frapp.live/sign-in",
    );
  });

  test("keeps the query on the hop to the form, so redirectTo survives", async () => {
    const response = await visit(
      "https://app.frapp.live/?redirectTo=%2Fjoin%3Ftoken%3Dinv-1",
    );
    expect(response.headers.get("location")).toBe(
      "https://app.frapp.live/sign-in?redirectTo=%2Fjoin%3Ftoken%3Dinv-1",
    );
  });

  test.each([
    ["code=abc123"],
    ["token_hash=h&type=magiclink"],
    ["error=access_denied&error_code=otp_expired"],
  ])(
    "hands a sign-in link GoTrue sent to the Site URL to the callback (%s), before reading a session",
    async (query) => {
      const response = await visit(`https://app.frapp.live/?${query}`);
      expect(response.headers.get("location")).toBe(
        `https://app.frapp.live/auth/callback?${query}`,
      );
      expect(getSession).not.toHaveBeenCalled();
    },
  );

  test("carries the cookies of a session refreshed on the way", async () => {
    refreshCookies = [{ name: "sb-example-auth-token", value: "fresh" }];
    getSession.mockResolvedValue({ data: { session: { user: { id: "u" } } } });
    const response = await visit("https://app.frapp.live/");
    expect(response.headers.get("location")).toBe(
      "https://app.frapp.live/messages",
    );
    expect(response.headers.get("set-cookie")).toContain(
      "sb-example-auth-token=fresh",
    );
  });

  test("passes / through where it can't decide, for app/page.tsx to answer", async () => {
    vi.stubEnv("SUPABASE_AUTH_BYPASS", "true");
    const response = await visit("https://app.frapp.live/");
    expect(response.headers.get("location")).toBeNull();
  });
});
