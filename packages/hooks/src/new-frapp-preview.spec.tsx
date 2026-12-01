import { createElement, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }));
vi.mock("./use-frapp-client", () => ({ useFrappClient: () => api }));

import {
  newFrappPreviewQueryKey,
  useNewFrappPreview,
  useSetNewFrappPreview,
} from "./new-frapp-preview";

const ON = { allowed: true, on: true };
const OFF = { allowed: true, on: false };
const NOT_ALLOWED = { allowed: false, on: false };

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
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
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

  // An account taken off the allowlist mid-session still holds "on" in its
  // cache; the refused or failed write is the first sign of it.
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
