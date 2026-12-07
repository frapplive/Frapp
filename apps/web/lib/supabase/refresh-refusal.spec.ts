import {
  createRefreshRefusalLogger,
  type AuthFailureInput,
} from "@repo/observability";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

/**
 * Pins the auth-js debug lines `createRefreshRefusalLogger` reads (#4438)
 * against the installed SDK: a real client, a refresh GoTrue refuses, and
 * whether the session went with it. If an auth-js upgrade renames
 * `#_callRefreshToken()` or `#_removeSession()`, this fails instead of the
 * report going quiet.
 */

const URL = "https://project.supabase.co";
const STORAGE_KEY = "sb-test-auth-token";

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

function storedSession(expiresInSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  return JSON.stringify({
    access_token: "header.payload.signature",
    refresh_token: "refresh-token",
    token_type: "bearer",
    expires_in: expiresInSeconds,
    expires_at: now + expiresInSeconds,
    user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated" },
  });
}

function refreshAnswer(
  status: number,
  body: Record<string, unknown>,
): typeof fetch {
  return async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.includes("/auth/v1/token"))
      throw new Error(`unexpected request ${url}`);
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
}

async function refreshWith(options: {
  status: number;
  body: Record<string, unknown>;
  expiresIn: number;
}) {
  const inputs: AuthFailureInput[] = [];
  const storage = memoryStorage({
    [STORAGE_KEY]: storedSession(options.expiresIn),
  });
  const client = createClient(URL, "anon-key", {
    auth: {
      storage,
      storageKey: STORAGE_KEY,
      autoRefreshToken: false,
      persistSession: true,
      detectSessionInUrl: false,
      debug: createRefreshRefusalLogger({
        report: (i) => inputs.push(i),
        screen: () => "/chat",
      }),
    },
    global: { fetch: refreshAnswer(options.status, options.body) },
  });
  const signedOut: string[] = [];
  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") signedOut.push(event);
  });
  // `getSession` refreshes an expired session itself, the same
  // `_callRefreshToken` the auto-refresh timer runs.
  await client.auth.getSession();
  return { inputs, signedOut, stored: storage.items.has(STORAGE_KEY) };
}

describe("auth-js refresh refusal, as the installed SDK logs it", () => {
  it("reports a refused refresh that signed the browser out", async () => {
    const { inputs, signedOut, stored } = await refreshWith({
      status: 400,
      body: {
        code: 400,
        error_code: "refresh_token_not_found",
        msg: "Invalid Refresh Token",
      },
      expiresIn: -60,
    });
    expect(stored).toBe(false);
    expect(signedOut).toEqual(["SIGNED_OUT"]);
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({
      flow: "token_refresh",
      screen: "/chat",
      error: { code: "refresh_token_not_found", status: 400 },
    });
  });

  it("reports nothing when the refusal kept a still-valid session", async () => {
    // Inside auth-js's 90 s margin, so it refreshes early; the access token
    // still works, so the session stays.
    const { inputs, stored } = await refreshWith({
      status: 400,
      body: {
        code: 400,
        error_code: "refresh_token_already_used",
        msg: "Already Used",
      },
      expiresIn: 30,
    });
    expect(stored).toBe(true);
    expect(inputs).toEqual([]);
  });

  it("reports nothing for the member's own sign-out", async () => {
    const inputs: AuthFailureInput[] = [];
    const storage = memoryStorage({ [STORAGE_KEY]: storedSession(3600) });
    const client = createClient(URL, "anon-key", {
      auth: {
        storage,
        storageKey: STORAGE_KEY,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        debug: createRefreshRefusalLogger({ report: (i) => inputs.push(i) }),
      },
      global: { fetch: async () => new Response(null, { status: 204 }) },
    });
    await client.auth.signOut({ scope: "local" });
    expect(storage.items.has(STORAGE_KEY)).toBe(false);
    expect(inputs).toEqual([]);
  });
});
