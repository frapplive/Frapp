import { createElement, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }));
vi.mock("./use-frapp-client", () => ({ useFrappClient: () => api }));

import {
  newFrappFailureCopy,
  newFrappPreviewQueryKey,
  useNewFrappNotice,
  useNewFrappPreview,
  useSetNewFrappPreview,
  withNewLookDefault,
} from "./new-frapp-preview";

const ON = { allowed: true, on: true };
const OFF = { allowed: true, on: false };
const NOT_ALLOWED = { allowed: false, on: false };

/**
 * The new look by default (#8023): the API's `new_look` is the account's
 * look, and `on` reads it; an API from before answers no `new_look`.
 */
describe("withNewLookDefault", () => {
  it("reads on from new_look, either way", () => {
    expect(withNewLookDefault({ ...OFF, new_look: true } as never)).toEqual({
      ...OFF,
      on: true,
      new_look: true,
    });
    expect(withNewLookDefault({ ...ON, new_look: false } as never)).toEqual({
      ...ON,
      on: false,
      new_look: false,
    });
  });

  it("keeps on as an API from before #8023 answers it", () => {
    expect(withNewLookDefault(OFF as never)).toEqual(OFF);
  });

  it("the read and a write's answer both carry the new default", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    api.GET.mockReset();
    api.PUT.mockReset();
    api.GET.mockResolvedValue({ data: { ...OFF, new_look: true } });
    api.PUT.mockResolvedValue({ data: { ...OFF, new_look: false } });
    const { result } = renderHook(
      () => ({ read: useNewFrappPreview(), write: useSetNewFrappPreview() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.read.data?.on).toBe(true));
    act(() => result.current.write.mutate(false));
    await waitFor(() => expect(result.current.read.data?.on).toBe(false));
  });
});

/**
 * The preview switch's cache (#6443). The read is kept for the session, so a
 * write is the only thing that changes it: its answer on success, and a fresh
 * read on failure, or an app would go on trusting an answer that is no longer
 * true.
 */
describe("useSetNewFrappPreview", () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  const useSwitch = () => ({
    read: useNewFrappPreview(),
    write: useSetNewFrappPreview(),
  });

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    api.GET.mockReset();
    api.PUT.mockReset();
  });

  it("keeps the answer of a write that went through, without reading again", async () => {
    api.GET.mockResolvedValue({ data: ON });
    api.PUT.mockResolvedValue({ data: OFF });
    const { result } = renderHook(useSwitch, { wrapper });
    await waitFor(() => expect(result.current.read.data).toEqual(ON));

    act(() => result.current.write.mutate(false));

    await waitFor(() => expect(result.current.read.data).toEqual(OFF));
    expect(api.PUT).toHaveBeenCalledWith("/v1/users/me/new-frapp", {
      body: { on: false },
    });
    expect(api.GET).toHaveBeenCalledTimes(1);
  });

  // A cached "on" can go stale mid-session (the switch turned off on another
  // device); the refused or failed write is the first sign of it.
  it.each([
    ["a write the API refused", { error: { code: "new_frapp.not_allowed" } }],
    ["a write that got no answer", new TypeError("Failed to fetch")],
  ])("reads the switch again after %s", async (_, failure) => {
    api.GET.mockResolvedValueOnce({ data: ON });
    api.GET.mockResolvedValue({ data: NOT_ALLOWED });
    if (failure instanceof Error) api.PUT.mockRejectedValue(failure);
    else api.PUT.mockResolvedValue(failure);
    const { result } = renderHook(useSwitch, { wrapper });
    await waitFor(() => expect(result.current.read.data).toEqual(ON));

    act(() => result.current.write.mutate(true));

    await waitFor(() => expect(result.current.write.isError).toBe(true));
    await waitFor(() => expect(result.current.read.data).toEqual(NOT_ALLOWED));
    expect(api.GET).toHaveBeenCalledTimes(2);
  });

  it("marks a switch nobody is reading as stale after a failed write", async () => {
    queryClient.setQueryData(newFrappPreviewQueryKey(), ON);
    api.PUT.mockResolvedValue({ error: { code: "internal" } });
    const { result } = renderHook(() => useSetNewFrappPreview(), { wrapper });

    act(() => result.current.mutate(false));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(
      queryClient.getQueryState(newFrappPreviewQueryKey())?.isInvalidated,
    ).toBe(true);
  });
});

/**
 * What both apps say when the switch's write fails (#6443): one title per
 * direction, and a body that follows what failed. Only a write the network or
 * the server may have lost says to check the connection.
 */
describe("newFrappFailureCopy", () => {
  const CONNECTION = "Check your connection and try again.";

  it("names what failed, by direction", () => {
    const lost = new TypeError("Failed to fetch");
    expect(newFrappFailureCopy("open", lost).title).toBe(
      "Couldn't open the new Frapp",
    );
    expect(newFrappFailureCopy("leave", lost).title).toBe(
      "Couldn't switch back",
    );
  });

  it.each([
    ["no answer on the web", new TypeError("Failed to fetch")],
    ["no answer on the phone", new TypeError("Network request failed")],
    ["a server error", { statusCode: 500 }],
    ["a gateway that gave up", { statusCode: 503 }],
    ["a proxy timeout", { statusCode: 408 }],
    ["a write that threw nothing", undefined],
  ])("says to check the connection after %s", (_, error) => {
    expect(newFrappFailureCopy("open", error).body).toBe(CONNECTION);
    expect(newFrappFailureCopy("leave", error).body).toBe(CONNECTION);
  });

  it("tells an account the API refuses that it can't preview, with no try again", () => {
    const refused = { statusCode: 403, code: "new_frapp.not_allowed" };
    expect(newFrappFailureCopy("open", refused)).toEqual({
      title: "Couldn't open the new Frapp",
      body: "This account can't preview the new Frapp.",
    });
    expect(newFrappFailureCopy("leave", refused).body).toBe(
      "This account can't preview the new Frapp.",
    );
  });

  it.each([400, 403, 404, 409, 422])(
    "blames nothing for a %i the API decided",
    (statusCode) => {
      expect(newFrappFailureCopy("leave", { statusCode }).body).toBe(
        "Something went wrong. Try again in a moment.",
      );
    },
  );

  // The lines `errorCopy` gives these everywhere, which fit a switch too.
  it.each([
    [
      "a signed-out session",
      { statusCode: 401 },
      "You've been signed out. Sign in again and retry.",
    ],
    [
      "the throttler's limit",
      { statusCode: 429, message: "ThrottlerException: Too Many Requests" },
      "Too many requests in a short time. Wait a minute, then try again.",
    ],
    [
      "a server too busy to take the request",
      { statusCode: 429, message: "Rate exceeded." },
      "Frapp is busy right now. Try again in a moment.",
    ],
  ])("words %s as the shared error map does", (_, error, line) => {
    expect(newFrappFailureCopy("open", error).body).toBe(line);
  });

  it("never tells a refusal the API decided to check the connection", () => {
    for (let statusCode = 400; statusCode < 500; statusCode += 1) {
      if ([408, 460, 499].includes(statusCode)) continue;
      expect(newFrappFailureCopy("open", { statusCode }).body).not.toBe(
        CONNECTION,
      );
    }
  });
});

/**
 * The new Frapp's first-time notice (#6484): due while the switch is on and
 * the account hasn't closed it; closing hides it at once and records it.
 */
describe("useNewFrappNotice", () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    api.GET.mockReset();
    api.PUT.mockReset();
  });

  it.each([
    ["on and not yet seen", { ...ON, announcement_seen: false }, true],
    ["on and seen", { ...ON, announcement_seen: true }, false],
    ["off", { ...OFF, announcement_seen: false }, false],
    ["answered by an API from before #8023", ON, false],
  ])(
    "is due only while the switch is on and unseen: %s",
    async (_, data, due) => {
      api.GET.mockResolvedValue({ data });
      const { result } = renderHook(
        () => ({ read: useNewFrappPreview(), notice: useNewFrappNotice() }),
        { wrapper },
      );
      await waitFor(() => expect(result.current.read.isSuccess).toBe(true));
      expect(result.current.notice.due).toBe(due);
    },
  );

  it("closing hides it at once and records it on the account", async () => {
    api.GET.mockResolvedValue({ data: { ...ON, announcement_seen: false } });
    api.PUT.mockResolvedValue({ data: { ...ON, announcement_seen: true } });
    const { result } = renderHook(() => useNewFrappNotice(), { wrapper });
    await waitFor(() => expect(result.current.due).toBe(true));

    act(() => result.current.close());

    await waitFor(() => expect(result.current.due).toBe(false));
    await waitFor(() =>
      expect(api.PUT).toHaveBeenCalledWith("/v1/users/me/new-frapp", {
        body: { announcement_seen: true },
      }),
    );
  });

  it("a failed record still closes it, and doesn't read the switch again", async () => {
    api.GET.mockResolvedValue({ data: { ...ON, announcement_seen: false } });
    api.PUT.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useNewFrappNotice(), { wrapper });
    await waitFor(() => expect(result.current.due).toBe(true));

    act(() => result.current.close());

    await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.due).toBe(false));
    expect(api.GET).toHaveBeenCalledTimes(1);
  });
});
