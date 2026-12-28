/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { GateOpenProvider } from "./kept-gate";
import {
  JUST_SIGNED_IN_MS,
  SETTLED_ACCOUNTS_MAX,
  justSignedInAt,
  otherSignedInPhone,
  readSettledAccounts,
  useSignedInCard,
  withSettledAccount,
} from "./signed-in-card";
import type { SignedInDevice } from "./signed-in-devices";
import { createHookWrapper } from "./test-utils";

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const MINUTE = 60_000;

const device = (over: Partial<SignedInDevice>): SignedInDevice => ({
  session_id: "s",
  app: "mobile",
  platform: "ios",
  label: "iPhone 17",
  current: false,
  signed_in_at: null,
  last_seen_at: null,
  ...over,
});
const here = device({
  session_id: "here",
  current: true,
  signed_in_at: ago(MINUTE),
});
const old = device({
  session_id: "old",
  label: "iPhone 13",
  last_seen_at: ago(MINUTE * 60 * 24 * 41),
});

describe("a device's settled accounts", () => {
  it("reads what is stored leniently", () => {
    expect(readSettledAccounts('["a","b"]')).toEqual(["a", "b"]);
    expect(readSettledAccounts('["a",3,""]')).toEqual(["a"]);
    expect(readSettledAccounts("not json")).toEqual([]);
    expect(readSettledAccounts('{"a":1}')).toEqual([]);
    expect(readSettledAccounts(null)).toEqual([]);
  });

  it("adds each once, last, and drops the oldest past the most it keeps", () => {
    expect(withSettledAccount(["a", "b"], "a")).toEqual(["b", "a"]);
    const full = Array.from(
      { length: SETTLED_ACCOUNTS_MAX },
      (_, i) => `u${i}`,
    );
    const next = withSettledAccount(full, "new");
    expect(next).toHaveLength(SETTLED_ACCOUNTS_MAX);
    expect(next).not.toContain("u0");
    expect(next.at(-1)).toBe("new");
  });
});

describe("the other phone still signed in", () => {
  it("is the most recently used phone that isn't this device", () => {
    const older = device({ label: "iPhone 11", last_seen_at: ago(1e11) });
    const laptop = device({
      app: "web",
      label: "Chrome on Windows",
      last_seen_at: ago(MINUTE),
    });
    expect(otherSignedInPhone([here, older, old, laptop])?.label).toBe(
      "iPhone 13",
    );
    expect(otherSignedInPhone([here, laptop])).toBeNull();
    expect(otherSignedInPhone(undefined)).toBeNull();
  });
});

describe("having just signed in here", () => {
  it("is a sign-in of the last two days, and not a session with no time", () => {
    expect(justSignedInAt([here, old])).not.toBeNull();
    const signedIn = (signed_in_at: string | null) =>
      justSignedInAt([device({ current: true, signed_in_at })]);
    expect(signedIn(ago(JUST_SIGNED_IN_MS + MINUTE))).toBeNull();
    expect(signedIn(null)).toBeNull();
    expect(justSignedInAt([old])).toBeNull();
  });
});

describe("useSignedInCard", () => {
  function draw({
    devices = [here, old] as SignedInDevice[] | null,
    settled = [] as readonly string[] | null,
    madeAt = "2020-01-01T00:00:00.000Z",
    open = true,
    signOut = { error: undefined as unknown, response: { status: 204 } },
  } = {}) {
    const client = {
      GET: vi.fn(async (path: string) => {
        if (path === "/v1/users/me") return { data: { id: "u1" } };
        if (path === "/v1/chapters") {
          return {
            data: [{ chapter_id: "c1", chapter: { created_at: madeAt } }],
          };
        }
        return devices ? { data: { devices } } : { error: { status: 500 } };
      }),
      DELETE: vi.fn(async () => signOut),
    };
    const settle = vi.fn();
    const onSignedOut = vi.fn();
    const Client = createHookWrapper({ client, chapterId: "c1" });
    const gate = { open };
    const view = renderHook(
      () =>
        useSignedInCard({
          settled: settled ?? undefined,
          settle,
          onSignedOut,
        }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <Client>
            <GateOpenProvider value={gate.open}>{children}</GateOpenProvider>
          </Client>
        ),
      },
    );
    const asked = () =>
      client.GET.mock.calls.some(([path]) => path === "/v1/users/me/devices");
    return { ...view, client, settle, onSignedOut, gate, asked };
  }

  it("names the old phone for someone back in their chapter", async () => {
    const { result, settle } = draw();
    await waitFor(() =>
      expect(result.current.note?.says).toContain("iPhone 13"),
    );
    await waitFor(() => expect(result.current.back).toBe(true));
    expect(settle).not.toHaveBeenCalled();
  });

  it("asks nothing for an account it has settled, or while its memory is being read", async () => {
    for (const settled of [["u1"], null]) {
      const { result, client, asked } = draw({ settled });
      await waitFor(() => expect(client.GET).toHaveBeenCalled());
      await act(async () => undefined);
      expect(asked()).toBe(false);
      expect(result.current.note).toBeNull();
      expect(result.current.back).toBe(false);
    }
  });

  it("waits for the gate to open", async () => {
    const { result, rerender, client, gate, asked } = draw({ open: false });
    await waitFor(() => expect(client.GET).toHaveBeenCalled());
    await act(async () => undefined);
    expect(asked()).toBe(false);
    gate.open = true;
    rerender();
    await waitFor(() => expect(result.current.note).not.toBeNull());
  });

  it("settles an older session without a word", async () => {
    const { result, settle } = draw({
      devices: [{ ...here, signed_in_at: ago(JUST_SIGNED_IN_MS * 2) }, old],
    });
    await waitFor(() => expect(settle).toHaveBeenCalledWith("u1"));
    expect(result.current.note).toBeNull();
    expect(result.current.back).toBe(false);
  });

  it("settles nothing when the devices can't be read, so the next channel asks again", async () => {
    const { result, settle, asked } = draw({ devices: null });
    await waitFor(() => expect(asked()).toBe(true));
    await act(async () => undefined);
    expect(result.current.note).toBeNull();
    expect(settle).not.toHaveBeenCalled();
  });

  it("whoever just started the chapter isn't back in it, and still hears of an old phone", async () => {
    const { result } = draw({ madeAt: new Date().toISOString() });
    await waitFor(() =>
      expect(result.current.note?.says).toContain("iPhone 13"),
    );
    await act(async () => undefined);
    expect(result.current.back).toBe(false);
  });

  it("signs the old phone out and says which", async () => {
    const { result, client, onSignedOut } = draw();
    await waitFor(() => expect(result.current.note).not.toBeNull());
    act(() => result.current.signOutOther());
    await waitFor(() => expect(onSignedOut).toHaveBeenCalledWith("iPhone 13"));
    expect(client.DELETE).toHaveBeenCalledWith(
      "/v1/users/me/devices/{sessionId}",
      { params: { path: { sessionId: "old" } } },
    );
    expect(result.current.failed).toBe(false);
  });

  it("keeps the phone named, and says so, when signing it out fails", async () => {
    const { result, onSignedOut } = draw({
      signOut: { error: { status: 500 }, response: { status: 500 } },
    });
    await waitFor(() => expect(result.current.note).not.toBeNull());
    act(() => result.current.signOutOther());
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.note?.says).toContain("iPhone 13");
    expect(onSignedOut).not.toHaveBeenCalled();
  });

  it("closing it is for good", async () => {
    const { result, settle } = draw();
    await waitFor(() => expect(result.current.note).not.toBeNull());
    act(() => result.current.close());
    expect(settle).toHaveBeenCalledWith("u1");
  });
});
