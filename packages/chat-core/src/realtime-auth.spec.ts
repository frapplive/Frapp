import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REALTIME_AUTH_WAIT_MS, realtimeAuthPending } from "./realtime-auth";

const API_KEY = "sb_publishable_test";
const MEMBER_TOKEN = "member.jwt.token";

function fakeClient(initial: string | null, setAuth?: () => Promise<void>) {
  const realtime = {
    accessTokenValue: initial,
    setAuth: vi.fn(
      setAuth ??
        (async () => {
          realtime.accessTokenValue = MEMBER_TOKEN;
        }),
    ),
  };
  const client = {
    supabaseKey: API_KEY,
    realtime,
  } as unknown as SupabaseClient;
  return { client, realtime };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("realtimeAuthPending", () => {
  it("lets a join go at once when Realtime already holds a member token", () => {
    const { client, realtime } = fakeClient(MEMBER_TOKEN);
    expect(realtimeAuthPending(client)).toBeNull();
    expect(realtime.setAuth).not.toHaveBeenCalled();
  });

  it("waits for the token on a cold start, when Realtime holds none yet", async () => {
    const { client, realtime } = fakeClient(null);
    const wait = realtimeAuthPending(client);
    expect(wait).not.toBeNull();
    await wait;
    expect(realtime.setAuth).toHaveBeenCalledTimes(1);
    expect(realtime.accessTokenValue).toBe(MEMBER_TOKEN);
    expect(realtimeAuthPending(client)).toBeNull();
  });

  it("treats the project's API key as no token, since a join with it is checked as nobody", async () => {
    const { client, realtime } = fakeClient(API_KEY);
    await realtimeAuthPending(client);
    expect(realtime.setAuth).toHaveBeenCalledTimes(1);
  });

  it("shares one token read between every join waiting on the same client", async () => {
    const { client, realtime } = fakeClient(null);
    const first = realtimeAuthPending(client);
    const second = realtimeAuthPending(client);
    expect(second).toBe(first);
    await Promise.all([first, second]);
    expect(realtime.setAuth).toHaveBeenCalledTimes(1);
  });

  it("gives up waiting after the cap, so a session that can't be read still joins", async () => {
    vi.useFakeTimers();
    const { client } = fakeClient(null, () => new Promise<void>(() => {}));
    let settled = false;
    void realtimeAuthPending(client)?.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(REALTIME_AUTH_WAIT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
  });

  it("joins anyway when the token read fails", async () => {
    const { client } = fakeClient(null, async () => {
      throw new Error("no session");
    });
    await expect(realtimeAuthPending(client)).resolves.toBeUndefined();
  });

  it("asks nothing of a client without Realtime auth", () => {
    expect(realtimeAuthPending({} as SupabaseClient)).toBeNull();
  });
});
