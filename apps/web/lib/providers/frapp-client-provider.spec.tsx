import { render, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { accessHoldFor } from "@repo/hooks/access-hold";

// The token reader and client version the provider hands the SDK, captured
// for the wiring tests.
let lastGetAuthToken: (() => Promise<string | null>) | undefined;
let lastClientVersion: string | undefined;
let lastHoldFor: unknown;
vi.mock("@repo/api-sdk", () => ({
  createFrappClient: (config: {
    getChapterId: () => string | null;
    getAuthToken: () => Promise<string | null>;
    clientVersion?: string;
    holdFor?: unknown;
  }) => {
    lastHoldFor = config.holdFor;
    lastGetAuthToken = config.getAuthToken;
    lastClientVersion = config.clientVersion;
    return { use: () => undefined, __chapterId: config.getChapterId };
  },
}));

// Capture what the provider hands down, so a test can assert the client in
// context is already re-scoped at the moment the cache is dropped.
const seen: Array<string | null> = [];
vi.mock("@repo/hooks", () => ({
  EventHueProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  PermissionPreviewProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  CachedRosterProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  FrappClientProvider: ({
    children,
    chapterId,
  }: {
    children: React.ReactNode;
    chapterId: string | null;
  }) => {
    seen.push(chapterId);
    return <>{children}</>;
  },
}));

// The claim → store sync has its own suite (`lib/auth/use-claim-chapter-sync.spec.tsx`);
// here it must not observe auth events the mocked client never emits.
vi.mock("@/lib/auth/use-claim-chapter-sync", () => ({
  useClaimChapterSync: () => undefined,
}));

let authUserId: string | null = "test-auth-user";
// What the mounting root does when another account takes the tab over. The
// current app's root ends bulk upload batches there (`app/providers.tsx`).
const onAccountSwap = vi.fn();
vi.mock("@/lib/auth/use-auth-user-id", () => ({
  useAuthUserId: () => authUserId,
}));

let sessionAnswer: { data: { session: null }; error: unknown } = {
  data: { session: null },
  error: null,
};
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => sessionAnswer,
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
    },
  }),
}));

let activeChapterId: string | null = null;
vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: Object.assign(
    (selector: (s: { activeChapterId: string | null }) => unknown) =>
      selector({ activeChapterId }),
    { subscribe: () => () => undefined },
  ),
}));

const { FrappProvider } = await import("./frapp-client-provider");

function setup(qc: QueryClient) {
  return render(
    <QueryClientProvider client={qc}>
      <FrappProvider>
        <div />
      </FrappProvider>
    </QueryClientProvider>,
  );
}

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

/**
 * The chapter-scoped cache drop. Half the query keys in `@repo/hooks` omit the
 * chapter id, so a switch that leaves them cached renders the previous
 * chapter's rows — see spec/behavior/multi-tenancy.md.
 */
describe("FrappProvider chapter-change cache drop", () => {
  beforeEach(() => {
    onAccountSwap.mockClear();
    seen.length = 0;
    activeChapterId = null;
    authUserId = "test-auth-user";
  });

  it("drops cached data when the active chapter changes", async () => {
    activeChapterId = "chap-1";
    const qc = makeClient();
    const { rerender } = setup(qc);

    // One key that carries the chapter id, one that does not. The second is the
    // reason this cannot be an invalidate-by-chapter-key.
    qc.setQueryData(["members", "chap-1"], [{ id: "m-1" }]);
    qc.setQueryData(["channels"], [{ id: "ch-1", name: "alpha-only" }]);

    activeChapterId = "chap-2";
    await act(async () => {
      rerender(
        <QueryClientProvider client={qc}>
          <FrappProvider>
            <div />
          </FrappProvider>
        </QueryClientProvider>,
      );
    });

    expect(qc.getQueryData(["members", "chap-1"])).toBeUndefined();
    expect(qc.getQueryData(["channels"])).toBeUndefined();
  });

  it("deletes the kept shell rows when the active chapter changes (#5049)", async () => {
    activeChapterId = "chap-1";
    const qc = makeClient();
    const { rerender } = setup(qc);
    localStorage.setItem("frapp.shell.v1|auth-x|chap-1|roster", "{}");
    localStorage.setItem("frapp.nav.collapsed", "1");

    activeChapterId = "chap-2";
    await act(async () => {
      rerender(
        <QueryClientProvider client={qc}>
          <FrappProvider>
            <div />
          </FrappProvider>
        </QueryClientProvider>,
      );
    });

    expect(
      localStorage.getItem("frapp.shell.v1|auth-x|chap-1|roster"),
    ).toBeNull();
    expect(localStorage.getItem("frapp.nav.collapsed")).toBe("1");
    localStorage.clear();
  });

  it("has already published the new chapter id before it drops the cache", async () => {
    activeChapterId = "chap-1";
    const qc = makeClient();
    const { rerender } = setup(qc);

    let chapterIdAtClearTime: string | null | undefined;
    const realClear = qc.clear.bind(qc);
    qc.clear = () => {
      chapterIdAtClearTime = seen[seen.length - 1];
      realClear();
    };

    activeChapterId = "chap-2";
    await act(async () => {
      rerender(
        <QueryClientProvider client={qc}>
          <FrappProvider>
            <div />
          </FrappProvider>
        </QueryClientProvider>,
      );
    });

    // If the clear ran before commit, refetches it triggers would go out under
    // the outgoing chapter and repopulate the cache that was just emptied.
    expect(chapterIdAtClearTime).toBe("chap-2");
  });

  it("does not drop the cache on first paint or store rehydration", async () => {
    const qc = makeClient();
    activeChapterId = null;
    const { rerender } = setup(qc);
    qc.setQueryData(["user", "me"], { id: "u-1" });

    // null → a chapter is hydration or a first selection: nothing chapter-scoped
    // can be cached yet, so clearing would only cancel bootstrap queries.
    activeChapterId = "chap-1";
    await act(async () => {
      rerender(
        <QueryClientProvider client={qc}>
          <FrappProvider>
            <div />
          </FrappProvider>
        </QueryClientProvider>,
      );
    });

    expect(qc.getQueryData(["user", "me"])).toEqual({ id: "u-1" });
  });

  it("does not drop the cache on a re-render that keeps the same chapter", async () => {
    activeChapterId = "chap-1";
    const qc = makeClient();
    const { rerender } = setup(qc);
    qc.setQueryData(["channels"], [{ id: "ch-1" }]);

    await act(async () => {
      rerender(
        <QueryClientProvider client={qc}>
          <FrappProvider>
            <div />
          </FrappProvider>
        </QueryClientProvider>,
      );
    });

    expect(qc.getQueryData(["channels"])).toEqual([{ id: "ch-1" }]);
  });

  it("drops the cache when the chapter is cleared (account boundary)", async () => {
    activeChapterId = "previous-accounts-chapter";
    const qc = makeClient();
    const { rerender } = setup(qc);
    qc.setQueryData(["channels"], [{ id: "ch-1", name: "alpha-only" }]);
    qc.setQueryData(["user", "me"], { id: "user-a" });

    activeChapterId = null;
    await act(async () => {
      rerender(
        <QueryClientProvider client={qc}>
          <FrappProvider>
            <div />
          </FrappProvider>
        </QueryClientProvider>,
      );
    });

    expect(qc.getQueryData(["channels"])).toBeUndefined();
    expect(qc.getQueryData(["user", "me"])).toBeUndefined();
  });

  it("drops the cache when the auth uid changes and the chapter does not", async () => {
    activeChapterId = "shared-chapter";
    authUserId = "auth-user-a";
    const qc = makeClient();
    const { rerender } = setup(qc);
    qc.setQueryData(["user", "me"], { id: "user-a-row" });
    qc.setQueryData(["settings"], { theme: "dark" });
    qc.setQueryData(["members", "shared-chapter"], [{ id: "member-a" }]);

    authUserId = "auth-user-b";
    await act(async () => {
      rerender(
        <QueryClientProvider client={qc}>
          <FrappProvider onAccountSwap={onAccountSwap}>
            <div />
          </FrappProvider>
        </QueryClientProvider>,
      );
    });

    expect(qc.getQueryData(["user", "me"])).toBeUndefined();
    expect(qc.getQueryData(["settings"])).toBeUndefined();
    expect(qc.getQueryData(["members", "shared-chapter"])).toBeUndefined();
    // And tells the root which account now has the tab, once.
    expect(onAccountSwap).toHaveBeenCalledTimes(1);
    expect(onAccountSwap).toHaveBeenCalledWith("auth-user-b");
  });

  it("does not drop the cache when the first auth uid hydrates from null", async () => {
    activeChapterId = "chap-1";
    authUserId = null;
    const qc = makeClient();
    const { rerender } = setup(qc);
    qc.setQueryData(["user", "me"], { id: "bootstrap" });

    authUserId = "auth-user-a";
    await act(async () => {
      rerender(
        <QueryClientProvider client={qc}>
          <FrappProvider onAccountSwap={onAccountSwap}>
            <div />
          </FrappProvider>
        </QueryClientProvider>,
      );
    });

    expect(qc.getQueryData(["user", "me"])).toEqual({ id: "bootstrap" });
    expect(onAccountSwap).not.toHaveBeenCalled();
  });
});

// FRAPP-API-E, #5360: the SDK must get the reader that holds a read back when
// the sign-in refresh couldn't reach Auth, not one that sends it tokenless.
describe("FrappProvider token reader", () => {
  it("fails the read instead of sending it with no token", async () => {
    const { AuthRetryableFetchError } = await import("@supabase/supabase-js");
    sessionAnswer = {
      data: { session: null },
      error: new AuthRetryableFetchError("Failed to fetch", 0),
    };
    setup(makeClient());

    await expect(lastGetAuthToken!()).rejects.toBeInstanceOf(TypeError);
    sessionAnswer = { data: { session: null }, error: null };
    await expect(lastGetAuthToken!()).resolves.toBeNull();
  });
});

// #8691: nothing new loads while the app is drawn from its kept copy.
describe("FrappProvider access hold", () => {
  it("holds the client's requests while the access check is out", () => {
    setup(makeClient());
    expect(lastHoldFor).toBe(accessHoldFor);
  });
});

// #8155: a page the browser drew from its own cache never asked the proxy.
describe("FrappProvider with no session", () => {
  it("sends the page to sign-in, its address kept", async () => {
    const replace = vi.fn();
    vi.stubGlobal("location", {
      pathname: "/suggestions",
      search: "",
      replace,
    });
    try {
      setup(makeClient());
      await vi.waitFor(() =>
        expect(replace).toHaveBeenCalledWith(
          "/sign-in?redirectTo=%2Fsuggestions",
        ),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// #6611: inside the desktop app the API client names the shell, which is how
// the API tells a desktop member from a browser one; in a browser it names
// nothing, and the API reads the dashboard from `Origin`.
describe("FrappProvider client version", () => {
  it("names the desktop shell inside the desktop app", () => {
    (window as { frappDesktop?: unknown }).frappDesktop = {
      openExternal: async () => true,
      version: "0.4.1",
      platform: "win32",
    };
    try {
      setup(makeClient());
      expect(lastClientVersion).toBe("desktop-windows/0.4.1");
    } finally {
      delete (window as { frappDesktop?: unknown }).frappDesktop;
    }
  });

  it("names nothing in a browser", () => {
    setup(makeClient());
    expect(lastClientVersion).toBeUndefined();
  });
});
