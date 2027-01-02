import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSession = vi.fn();
const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));

vi.mock("@sentry/nextjs", () => ({ captureException }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: { exchangeCodeForSession },
  })),
}));

import { GET } from "./route";

const ORIGIN = "https://app.frapp.live";

/** Where a response takes the browser: its redirect, or its page's refresh. */
async function destination(response: Response): Promise<URL> {
  const location = response.headers.get("location");
  if (location) return new URL(location);
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  const refresh = page.querySelector('meta[http-equiv="refresh"]')?.getAttribute("content");
  expect(refresh).toMatch(/^0;url=https:/);
  return new URL(refresh!.slice("0;url=".length));
}

async function callback(query: string) {
  const response = await GET(new Request(`${ORIGIN}/auth/callback?${query}`));
  return { status: response.status, headers: response.headers, url: await destination(response) };
}

describe("GET /auth/callback", () => {
  beforeEach(() => {
    exchangeCodeForSession.mockReset();
    captureException.mockReset();
  });

  it("exchanges the PKCE code and sends the member on to `next`, signed in", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const { status, url } = await callback(
      "code=abc123&next=%2Fjoin%3Ftoken%3Dinv-1",
    );
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc123");
    expect(status).toBe(200);
    expect(url.origin).toBe(ORIGIN);
    expect(url.pathname).toBe("/join");
    expect(url.searchParams.get("token")).toBe("inv-1");
  });

  // Safari hands a redirect from Google's or Apple's site to the phone app
  // when the app claims the address (`APP_LINK_PATHS`), which leaves the tab
  // the member signed in from behind. A page of this origin first keeps them.
  it("moves a signed-in member on from a page of its own, never a redirect the phone app could take (#6050)", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    for (const next of ["/chat", "/suggestions?suggestion=s1&view=new", "/events"]) {
      const { status, headers, url } = await callback(
        `code=abc123&next=${encodeURIComponent(next)}`,
      );
      expect(status).toBe(200);
      expect(headers.get("location")).toBeNull();
      expect(headers.get("cache-control")).toBe("no-store");
      expect(`${url.pathname}${url.search}`).toBe(next);
    }
  });

  it("keeps the spent code out of the next page's referrer, and `next` out of the markup", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const next = `/chat?q="><script>alert(1)</script>&x='`;
    const response = await GET(
      new Request(`${ORIGIN}/auth/callback?code=abc123&next=${encodeURIComponent(next)}`),
    );
    const html = await response.text();
    expect(html).not.toContain("<script");
    expect(html).not.toContain("abc123");
    const page = new DOMParser().parseFromString(html, "text/html");
    expect(page.querySelector('meta[name="referrer"]')?.getAttribute("content")).toBe("no-referrer");
    expect(page.querySelectorAll("meta")).toHaveLength(4);
  });

  it("lands on the members' address when the beta build answers (#7339)", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const response = await GET(
      new Request(
        "https://beta.app.frapp.live/auth/callback?code=abc&next=%2Fevents",
      ),
    );
    expect((await destination(response)).href).toBe(`${ORIGIN}/events`);
  });

  it("defaults `next` to the dashboard", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const { url } = await callback("code=abc123");
    expect(url.pathname).toBe("/chat");
  });

  it("never redirects off-origin, however `next` is shaped", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    for (const next of [
      "https://evil.example/x",
      "//evil.example/x",
      "/\\evil.example/x",
      "evil",
    ]) {
      const { url } = await callback(
        `code=abc123&next=${encodeURIComponent(next)}`,
      );
      expect(url.origin).toBe(ORIGIN);
      expect(url.pathname).toBe("/chat");
    }
  });

  it("sends a failed exchange to sign-in with the destination and the reason", async () => {
    exchangeCodeForSession.mockResolvedValue({
      error: { message: "invalid code" },
    });
    const { url } = await callback("code=stale&next=%2Fjoin%3Ftoken%3Dinv-1");
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.get("redirectTo")).toBe("/join?token=inv-1");
    expect(url.searchParams.get("authError")).toBe("exchange_failed");
  });

  it("reads an old email link's code that won't exchange as a failure, not a confirmed address (#6136)", async () => {
    // Email links are gone; a link-era `intent=confirm` is no longer good news.
    exchangeCodeForSession.mockResolvedValue({
      error: {
        name: "AuthPKCECodeVerifierMissingError",
        message: "verifier missing",
      },
    });
    const { url } = await callback("code=abc123&intent=confirm&next=%2Fchat");
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.get("authError")).toBe("exchange_failed");
  });

  it("passes GoTrue's own error code through without attempting an exchange", async () => {
    const { url } = await callback(
      "error=access_denied&error_description=User+cancelled&next=%2Fchat",
    );
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.get("authError")).toBe("access_denied");
  });

  it("treats a return with no code as incomplete", async () => {
    const { url } = await callback("next=%2Fchat");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(url.searchParams.get("authError")).toBe("missing_code");
  });

  it("no longer verifies an email link's token_hash (#6136)", async () => {
    const { url } = await callback(
      "token_hash=pkce_hash&type=magiclink&next=%2Fchat",
    );
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.get("authError")).toBe("missing_code");
  });

  it("passes an OAuth identity collision through without exchanging a code", async () => {
    const { url } = await callback(
      "error=server_error&error_code=identity_already_exists&next=%2Fchat",
    );
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.get("authError")).toBe("identity_already_exists");
  });

  describe("a sign-in from the sign-in screen", () => {
    // The "New account created" stop (#3786, #3801) is gone: a brand-new
    // account goes straight on, and `/join` says which account it is, with Sign
    // out beside it, for someone who meant another one.
    it("sends a brand-new Google account straight on to `next`", async () => {
      exchangeCodeForSession.mockResolvedValue({
        data: {
          user: {
            email: "member@gmail.com",
            created_at: "2026-11-09T04:23:05.120Z",
            last_sign_in_at: "2026-11-09T04:23:05.410Z",
            app_metadata: { provider: "google" },
          },
        },
        error: null,
      });
      const { url } = await callback(
        "code=abc123&next=%2Fjoin%3Ftoken%3Dinv-1&intent=sign-in",
      );
      expect(url.origin).toBe(ORIGIN);
      expect(url.pathname).toBe("/join");
      expect(url.searchParams.get("token")).toBe("inv-1");
    });

    it("keeps a Google or Apple code that won't exchange a real failure", async () => {
      exchangeCodeForSession.mockResolvedValue({
        error: { message: "invalid code" },
      });
      const { url } = await callback("code=stale&intent=sign-in&next=%2Fchat");
      expect(url.searchParams.get("authError")).toBe("exchange_failed");
    });
  });

  describe("linking Google or Apple (intent=link, #2223)", () => {
    const NEXT = encodeURIComponent(
      "/preferences?section=account&linking=google",
    );

    it("exchanges the code and returns to the settings page", async () => {
      exchangeCodeForSession.mockResolvedValue({ error: null });
      const { url } = await callback(`code=abc&intent=link&next=${NEXT}`);
      expect(exchangeCodeForSession).toHaveBeenCalledWith("abc");
      expect(url.pathname).toBe("/preferences");
      expect(url.searchParams.get("linking")).toBe("google");
      expect(url.searchParams.get("linkError")).toBeNull();
    });

    it("returns a refused link to the settings page with GoTrue's code, not to sign-in", async () => {
      const { url } = await callback(
        `error=server_error&error_code=identity_already_exists&intent=link&next=${NEXT}`,
      );
      expect(exchangeCodeForSession).not.toHaveBeenCalled();
      expect(url.pathname).toBe("/preferences");
      expect(url.searchParams.get("section")).toBe("account");
      expect(url.searchParams.get("linkError")).toBe("identity_already_exists");
    });

    it("returns a code that won't exchange as exchange_failed", async () => {
      exchangeCodeForSession.mockResolvedValue({
        error: { message: "invalid code" },
      });
      const { url } = await callback(`code=stale&intent=link&next=${NEXT}`);
      expect(url.pathname).toBe("/preferences");
      expect(url.searchParams.get("linkError")).toBe("exchange_failed");
    });

    it("says what failed on the page Link was pressed on, where the phone app can't take it", async () => {
      const files = encodeURIComponent("/documents?folder=f1&linking=google");
      const { status, url } = await callback(
        `error=access_denied&intent=link&next=${files}`,
      );
      expect(status).toBe(200);
      expect(`${url.pathname}${url.search}`).toBe(
        "/documents?folder=f1&linking=google&linkError=access_denied",
      );
    });
  });

  describe("reporting what failed (#3832)", () => {
    type Captured = [
      Error,
      { level: string; fingerprint: string[]; tags: Record<string, string> },
    ];
    const only = (): Captured => {
      expect(captureException).toHaveBeenCalledTimes(1);
      return captureException.mock.calls[0] as unknown as Captured;
    };
    const noLinkSecrets = ([error, context]: Captured) => {
      const payload = JSON.stringify({
        message: error.message,
        stack: error.stack,
        context,
      });
      for (const secret of ["pkce_secret", "code-secret", "inv-1", "token"]) {
        expect(payload, secret).not.toContain(secret);
      }
    };

    it("reports nothing when the return signs in", async () => {
      exchangeCodeForSession.mockResolvedValue({ error: null });
      await callback("code=abc123");
      expect(captureException).not.toHaveBeenCalled();
    });

    it("reports an Auth outage on an exchange at error, with GoTrue's status, not the member's exchange_failed", async () => {
      exchangeCodeForSession.mockResolvedValue({
        error: Object.assign(new Error("upstream"), {
          name: "AuthApiError",
          status: 503,
          code: "unexpected_failure",
        }),
      });
      const { url } = await callback(
        "code=pkce_secret&next=%2Fjoin%3Ftoken%3Dinv-1",
      );
      expect(url.searchParams.get("authError")).toBe("exchange_failed");
      const captured = only();
      expect(captured[1]).toMatchObject({
        level: "error",
        fingerprint: ["signed-out-auth", "auth_callback", "unexpected_failure"],
        tags: {
          auth_flow: "auth_callback",
          auth_screen: "/auth/callback",
          auth_failure_kind: "server",
          "http.status_code": "503",
        },
      });
      noLinkSecrets(captured);
    });

    it("counts a return finished in another browser by GoTrue's code, at info", async () => {
      exchangeCodeForSession.mockResolvedValue({
        error: Object.assign(new Error("code verifier"), {
          name: "AuthApiError",
          status: 400,
          code: "bad_code_verifier",
        }),
      });
      await callback("code=code-secret&intent=sign-in");
      const captured = only();
      expect(captured[1]).toMatchObject({
        level: "info",
        tags: { auth_error_code: "bad_code_verifier" },
      });
      noLinkSecrets(captured);
    });

    it("counts a stale Google or Apple return GoTrue sent back, once", async () => {
      await callback("error=invalid_request&error_code=bad_oauth_state");
      expect(only()[1]).toMatchObject({
        tags: { auth_error_code: "bad_oauth_state" },
      });
    });
  });
});
