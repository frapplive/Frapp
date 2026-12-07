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
