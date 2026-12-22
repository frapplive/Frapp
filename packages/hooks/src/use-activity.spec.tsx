import { act, renderHook, waitFor } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localWeekStart } from "./activity-standing";
import { useActivity } from "./use-activity";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/** The window losing focus and getting it back. */
function refocusWindow() {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

describe("useActivity", () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("names the member's own week, so the ring counts the week their calendar shows (#4766)", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({ data: { unavailable: [] } }),
    };
    const queryClient = createTestQueryClient();
    const wrapper = createHookWrapper({
      client,
      queryClient,
      chapterId: "chapter-1",
    });

    const { result } = renderHook(() => useActivity(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.GET).toHaveBeenCalledWith("/v1/activity", {
      signal: expect.any(AbortSignal),
      params: {
        query: {
          week_start: localWeekStart().toISOString(),
          minutes: "true",
          extensions: "true",
        },
      },
    });
  });

  it("with inFront: false, does not read again on a focus while the copy is younger than two minutes", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({ data: { unavailable: [] } }),
    };
    const queryClient = createTestQueryClient();
    const wrapper = createHookWrapper({
      client,
      queryClient,
      chapterId: "chapter-1",
    });

    const { result } = renderHook(() => useActivity({ inFront: false }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    refocusWindow();
    await Promise.resolve();
    expect(client.GET).toHaveBeenCalledTimes(1);
  });

  it("with the default, reads again on every focus", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({ data: { unavailable: [] } }),
    };
    const queryClient = createTestQueryClient();
    const wrapper = createHookWrapper({
      client,
      queryClient,
      chapterId: "chapter-1",
    });

    const { result } = renderHook(() => useActivity(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    refocusWindow();
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(2));
  });
});
