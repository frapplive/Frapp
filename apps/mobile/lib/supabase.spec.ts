import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.hoisted(() => vi.fn(() => ({ auth: {} })));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("./secure-store", () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));
const logAuthClientDebug = vi.hoisted(() => vi.fn());
vi.mock("./sentry/auth-failures", () => ({ logAuthClientDebug }));

describe("getSupabaseClient", () => {
  beforeEach(() => {
    vi.resetModules();
    createClient.mockClear();
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  });

  it("reports a refused refresh through auth-js's debug log (#4438)", async () => {
    const { getSupabaseClient } = await import("./supabase");
    getSupabaseClient();
    const options = (createClient.mock.calls[0] as unknown[])[2] as {
      auth: { debug: unknown };
    };
    expect(options.auth.debug).toBe(logAuthClientDebug);
  });
});

describe("sessionStorageAdapter", () => {
  /** A keychain whose writes land only when the test lets them. */
  async function heldKeychain(initial: Record<string, string>) {
    vi.resetModules();
    const values = new Map(Object.entries(initial));
    const held: (() => void)[] = [];
    const keychain = await import("./secure-store");
    vi.mocked(keychain.getItemAsync).mockImplementation(
      async (key) => values.get(key) ?? null,
    );
    vi.mocked(keychain.setItemAsync).mockImplementation(async (key, value) => {
      values.set(key, value);
      await new Promise<void>((resolve) => held.push(resolve));
    });
    vi.mocked(keychain.deleteItemAsync).mockImplementation(async (key) => {
      values.delete(key);
    });
    const { sessionStorageAdapter } = await import("./supabase");
    return { adapter: sessionStorageAdapter, held };
  }

  it("answers with the new session while it is still being saved (#8725)", async () => {
    const { adapter, held } = await heldKeychain({ s: "1", "s.0": "old" });
    expect(await adapter.getItem("s")).toBe("old");

    void adapter.setItem("s", "new");
    // The count is zeroed and nothing else has landed: storage reads as empty.
    await vi.waitFor(() => expect(held).toHaveLength(1));
    expect(await adapter.getItem("s")).toBe("new");
  });

  it("answers with the new session when the save starts mid-read", async () => {
    const { adapter } = await heldKeychain({ s: "1", "s.0": "old" });
    const reading = adapter.getItem("s");
    void adapter.setItem("s", "new");
    expect(await reading).toBe("new");
  });

  it("has no session from the moment one is removed", async () => {
    const { adapter } = await heldKeychain({ s: "1", "s.0": "old" });
    const reading = adapter.getItem("s");
    const removing = adapter.removeItem("s");
    expect(await reading).toBeNull();
    await removing;
    expect(await adapter.getItem("s")).toBeNull();
  });
});
