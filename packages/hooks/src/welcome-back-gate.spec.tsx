/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import { WELCOME_BACK_WAIT_MS } from "./welcome-back";
import { GateOpenProvider } from "./kept-gate";
import { useSignedInCard, useWelcomeBackDecision } from "./welcome-back-gate";

const fresh = () => new Date(Date.now() - 60_000).toISOString();

const devicesFor = (signedInAt: string | null) => ({
  devices: [
    {
      session_id: "new",
      app: "mobile",
      platform: "ios",
      label: "iPhone 17",
      current: true,
      signed_in_at: signedInAt,
      last_seen_at: null,
    },
  ],
});

type Answer = { data?: unknown; error?: unknown } | "hang";

function clientFor(answers: Record<string, Answer>) {
  return {
    GET: vi.fn((path: string) => {
      const answer = answers[path];
      if (!answer || answer === "hang") return new Promise(() => {});
      return Promise.resolve(answer);
    }),
  };
}

function gateWith(
  answers: Record<string, Answer>,
  held: readonly string[] | undefined = [],
) {
  const remember = vi.fn();
  const view = renderHook(
    () =>
      useWelcomeBackDecision({
        held,
        chapterCreatedAt: "2020-01-01T00:00:00.000Z",
        remember,
      }),
    { wrapper: createHookWrapper({ client: clientFor(answers) }) },
  );
  return { ...view, remember };
}

/**
 * Welcome back never blocks entry (#6564 review): a read the gate needs that
 * fails, is paused offline or hangs lets the member in, and a late answer
 * never pulls them back out.
 */
describe("useWelcomeBackDecision", () => {
  afterEach(() => {
    vi.useRealTimers();
    onlineManager.setOnline(true);
  });

  it("is due for a returning account on a fresh sign-in", async () => {
    const { result } = gateWith({
      "/v1/users/me": { data: { id: "u1" } },
      "/v1/users/me/devices": { data: devicesFor(fresh()) },
    });
    expect(result.current).toBe("deciding");
    await waitFor(() => expect(result.current).toBe("due"));
  });

  it("goes straight in when the viewer's read fails", async () => {
    const { result } = gateWith({
      "/v1/users/me": { error: { status: 500 } },
    });
    await waitFor(() => expect(result.current).toBe("not-due"));
  });

  it("goes straight in when the devices read fails", async () => {
    const { result, remember } = gateWith({
      "/v1/users/me": { data: { id: "u1" } },
      "/v1/users/me/devices": { error: { status: 500 } },
    });
    await waitFor(() => expect(result.current).toBe("not-due"));
    // Asked again next launch: nothing is written.
    expect(remember).not.toHaveBeenCalled();
  });

  it("goes straight in when the phone is offline and its reads pause", async () => {
    onlineManager.setOnline(false);
    const { result } = gateWith({
      "/v1/users/me": { data: { id: "u1" } },
      "/v1/users/me/devices": { data: devicesFor(fresh()) },
    });
    await waitFor(() => expect(result.current).toBe("not-due"));
  });

  it("stops waiting on reads that hang, and a late answer changes nothing", async () => {
    vi.useFakeTimers();
    let answerMe: (value: unknown) => void = () => undefined;
    const client = {
      GET: vi.fn((path: string) =>
        path === "/v1/users/me"
          ? new Promise((resolve) => {
              answerMe = resolve;
            })
          : Promise.resolve({ data: devicesFor(fresh()) }),
      ),
    };
    const { result } = renderHook(
      () =>
        useWelcomeBackDecision({
          held: [],
          chapterCreatedAt: "2020-01-01T00:00:00.000Z",
          remember: () => undefined,
        }),
      { wrapper: createHookWrapper({ client }) },
    );
    expect(result.current).toBe("deciding");
    act(() => {
      vi.advanceTimersByTime(WELCOME_BACK_WAIT_MS);
    });
    expect(result.current).toBe("not-due");
    // The account and its fresh sign-in answer after the member is in.
    await act(async () => {
      answerMe({ data: { id: "u1" } });
      await vi.runAllTimersAsync();
    });
    expect(client.GET).toHaveBeenCalledWith(
      "/v1/users/me/devices",
      expect.anything(),
    );
    expect(result.current).toBe("not-due");
  });

  it("a device that holds the account goes straight in without the devices read", async () => {
    const client = clientFor({ "/v1/users/me": { data: { id: "u1" } } });
    const { result } = renderHook(
      () =>
        useWelcomeBackDecision({
          held: ["u1"],
          chapterCreatedAt: null,
          remember: () => undefined,
        }),
      { wrapper: createHookWrapper({ client }) },
    );
    await waitFor(() => expect(result.current).toBe("not-due"));
    expect(client.GET).not.toHaveBeenCalledWith(
      "/v1/users/me/devices",
      expect.anything(),
    );
  });
});

describe("useSignedInCard", () => {
  // It says "Your messages, channels and settings are here", which a saved
  // copy whose check may still fail can't promise.
  it("waits for the gate to open", async () => {
    const client = clientFor({
      "/v1/users/me/devices": { data: devicesFor(fresh()) },
    });
    const Client = createHookWrapper({ client });
    let open = false;
    const { result, rerender } = renderHook(
      () => useSignedInCard("u1", "u1", () => undefined),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <Client>
            <GateOpenProvider value={open}>{children}</GateOpenProvider>
          </Client>
        ),
      },
    );
    expect(client.GET).not.toHaveBeenCalled();
    expect(result.current.ready).toBe(false);
    open = true;
    rerender();
    await waitFor(() => expect(result.current.ready).toBe(true));
  });
});
