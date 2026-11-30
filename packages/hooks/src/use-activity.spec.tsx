import { act, renderHook, waitFor } from "@testing-library/react";
import { focusManager, useMutation } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localWeekStart } from "./activity-standing";
import {
  ACTIVITY_KEPT_MS,
  activityKeys,
  isActivityCopyDue,
  useActivity,
  useActivityCountChip,
} from "./use-activity";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

describe("useActivity", () => {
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
});

/** The window losing focus and getting it back. */
function refocusWindow() {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

describe("the kept copy behind a badge (#6061)", () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  function setup() {
    const client = {
      GET: vi
        .fn()
        .mockResolvedValue({ data: { needs_you_count: 3, unavailable: [] } }),
    };
    const queryClient = createTestQueryClient();
    const wrapper = createHookWrapper({
      client,
      queryClient,
      chapterId: "chapter-1",
    });
    return { client, queryClient, wrapper };
  }

  it("draws the count from the page's read", async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useActivityCountChip(), { wrapper });
    await waitFor(() =>
      expect(result.current).toEqual({
        label: "3",
        spoken: "3 waiting on you",
      }),
    );
  });

  it("is not read again on a focus while the copy is fresh", async () => {
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useActivityCountChip(), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    refocusWindow();
    await Promise.resolve();
    expect(client.GET).toHaveBeenCalledTimes(1);
  });

  it("the page in front is still read again on every focus", async () => {
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useActivity(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    refocusWindow();
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(2));
  });

  it("a write marks the copy stale without reading it, and the next focus reads it", async () => {
    const { client, queryClient, wrapper } = setup();
    const { result } = renderHook(
      () => ({
        chip: useActivityCountChip(),
        write: useMutation({ mutationFn: async () => "done" }),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.chip).not.toBeNull());

    await act(() => result.current.write.mutateAsync());
    expect(
      queryClient.getQueryState(activityKeys.chapter("chapter-1"))
        ?.isInvalidated,
    ).toBe(true);
    expect(client.GET).toHaveBeenCalledTimes(1);

    refocusWindow();
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(2));
  });

  it("a failed write leaves the copy alone", async () => {
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(
      () => ({
        chip: useActivityCountChip(),
        write: useMutation({
          mutationFn: async () => {
            throw new Error("refused");
          },
        }),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.chip).not.toBeNull());
    await act(async () => {
      await result.current.write.mutateAsync().catch(() => undefined);
    });
    expect(
      queryClient.getQueryState(activityKeys.chapter("chapter-1"))
        ?.isInvalidated,
    ).toBe(false);
  });
});

describe("isActivityCopyDue (#6061)", () => {
  const key = activityKeys.chapter("chapter-1");

  it("is due with no copy, a stale-marked one, or one past ACTIVITY_KEPT_MS", async () => {
    const queryClient = createTestQueryClient();
    expect(isActivityCopyDue(queryClient, "chapter-1")).toBe(true);

    queryClient.setQueryData(key, { needs_you_count: 1, unavailable: [] });
    const at = queryClient.getQueryState(key)!.dataUpdatedAt;
    expect(isActivityCopyDue(queryClient, "chapter-1", at)).toBe(false);
    expect(
      isActivityCopyDue(queryClient, "chapter-1", at + ACTIVITY_KEPT_MS - 1),
    ).toBe(false);
    expect(
      isActivityCopyDue(queryClient, "chapter-1", at + ACTIVITY_KEPT_MS),
    ).toBe(true);

    await queryClient.invalidateQueries({ queryKey: key, refetchType: "none" });
    expect(isActivityCopyDue(queryClient, "chapter-1", at)).toBe(true);
  });
});
