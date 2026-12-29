import { describe, expect, it, vi } from "vitest";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { isSessionOver } from "@repo/hooks/auth-error-copy";

const session = vi.hoisted(() => ({ answer: undefined as unknown }));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: { getSession: async () => session.answer },
  }),
}));

const signingOutHere = vi.hoisted(() => vi.fn(() => false));
vi.mock("./session", () => ({
  signingOutHere,
  signOutCurrentSession: vi.fn(),
}));

const user = { id: "u1" };

describe("isSessionOver", () => {
  it("keeps a session Auth still recognises", () => {
    expect(isSessionOver({ data: { user }, error: null })).toBe(false);
  });

  it("ends a session whose user no longer exists", () => {
    const error = new AuthApiError(
      "User from sub claim in JWT does not exist",
      403,
      "user_not_found",
    );
    expect(isSessionOver({ data: { user: null }, error })).toBe(true);
  });

  it("ends a session Auth answers with no user", () => {
    expect(isSessionOver({ data: { user: null }, error: null })).toBe(true);
  });

  it("does not treat an Auth outage as a verdict", () => {
    expect(
      isSessionOver({
        data: { user: null },
        error: new AuthRetryableFetchError("fetch failed", 0),
      }),
    ).toBe(false);
    expect(
      isSessionOver({
        data: { user: null },
        error: new AuthApiError("down", 503, undefined),
      }),
    ).toBe(false);
    expect(
      isSessionOver({
        data: { user: null },
        error: new AuthApiError("slow down", 429, undefined),
      }),
    ).toBe(false);
  });
});

describe("isSessionOver, not a verdict", () => {
  it("does not treat an unreadable Auth answer or a missing local session as over", async () => {
    const { AuthUnknownError, AuthSessionMissingError } =
      await import("@supabase/supabase-js");
    expect(
      isSessionOver({
        data: { user: null },
        error: new AuthUnknownError("bad body", null),
      }),
    ).toBe(false);
    expect(
      isSessionOver({
        data: { user: null },
        error: new AuthSessionMissingError(),
      }),
    ).toBe(false);
  });
});

describe("leaveWhenSignedOutElsewhere", () => {
  it("sends a dashboard tab to /sign-in and leaves signed-out routes alone", async () => {
    const { leaveWhenSignedOutElsewhere } = await import("./rejected-session");
    const assign = vi.fn();
    for (const [path, expected] of [
      ["/members", 1],
      ["/sign-in", 0],
      ["/join", 0],
      ["/connect", 0],
      ["/check-in", 0],
      ["/f/sigma-spring", 0],
      ["/no-such-page", 1],
      ["/school", 0],
      ["/council-review", 0],
    ] as const) {
      assign.mockClear();
      vi.stubGlobal("location", { pathname: path, assign });
      leaveWhenSignedOutElsewhere();
      expect(assign).toHaveBeenCalledTimes(expected);
    }
    vi.unstubAllGlobals();
  });

  // Leaving at once would cut off the request that ends the session in Auth.
  it("leaves a tab that is signing itself out to finish", async () => {
    const { leaveWhenSignedOutElsewhere } = await import("./rejected-session");
    const assign = vi.fn();
    vi.stubGlobal("location", { pathname: "/members", assign });
    signingOutHere.mockReturnValueOnce(true);
    leaveWhenSignedOutElsewhere();
    expect(assign).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("signInFirst", () => {
  const replace = vi.fn();
  const arrive = async (path: string, answer: unknown) => {
    replace.mockClear();
    session.answer = answer;
    const { pathname, search } = new URL(path, "https://app.example.com");
    vi.stubGlobal("location", { pathname, search, replace });
    const { signInFirst } = await import("./rejected-session");
    await signInFirst();
    vi.unstubAllGlobals();
  };
  const none = { data: { session: null }, error: null };

  it("sends a page that opened with no session to sign-in, its address kept", async () => {
    await arrive("/suggestions?sort=new", none);
    expect(replace).toHaveBeenCalledWith(
      "/sign-in?redirectTo=%2Fsuggestions%3Fsort%3Dnew",
    );
  });

  it("does the same once Auth refuses the stored session's refresh", async () => {
    const error = new AuthApiError("gone", 400, "refresh_token_not_found");
    await arrive("/chat", { data: { session: null }, error });
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("stays while signed in, and while Auth can't be reached", async () => {
    await arrive("/chat", { data: { session: { user } }, error: null });
    expect(replace).not.toHaveBeenCalled();
    const error = new AuthRetryableFetchError("fetch failed", 0);
    await arrive("/chat", { data: { session: null }, error });
    expect(replace).not.toHaveBeenCalled();
  });

  it("leaves an invite, sign-in and the public pages open", async () => {
    for (const path of [
      "/join?token=abc",
      "/connect?authorization_id=r",
      "/sign-in",
      "/withdraw",
      "/bid",
    ]) {
      await arrive(path, none);
      expect(replace, path).not.toHaveBeenCalled();
    }
  });
});
