import { act, renderHook, waitFor } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localWeekStart } from "./activity-standing";
import {
  ACTIVITY_KEPT_MS,
  activityKeys,
  isActivityCopyDue,
  useActivity,
} from "./use-activity";
import { useActivityCountChip } from "./activity-count-chip";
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

type Hook = {
  onResponse?: (ctx: {
    request: Request;
    response: Response;
    schemaPath: string;
  }) => unknown;
};

/**
 * A stub API client that keeps the middleware registered on it, so a spec's
 * write runs it as the real client does after a response.
 */
function stubClient(answer: () => unknown) {
  const hooks = new Set<Hook>();
  let pending: Promise<unknown> | null = null;
  return {
    hooks,
    GET: vi.fn(async () => {
      const data = answer();
      if (pending) await pending;
      return { data };
    }),
    use: (h: Hook) => hooks.add(h),
    eject: (h: Hook) => hooks.delete(h),
    /** Holds every GET until the returned release is called. */
    holdReads() {
      let release!: () => void;
      pending = new Promise<void>((r) => (release = r));
      return () => {
        pending = null;
        release();
      };
    },
    /** A write the API answered with `status`, on `schemaPath`. */
    write(schemaPath: string, status = 200, method = "POST") {
      const request = new Request(`https://api.test${schemaPath}`, { method });
      const response = new Response(null, { status });
      act(() => {
        for (const h of hooks)
          h.onResponse?.({ request, response, schemaPath });
      });
    },
  };
}

describe("the kept copy behind a badge (#6061)", () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  function setup() {
    let count = 3;
    const client = stubClient(() => ({
      needs_you_count: count,
      unavailable: [],
    }));
    const queryClient = createTestQueryClient();
    const wrapper = createHookWrapper({
      client,
      queryClient,
      chapterId: "chapter-1",
    });
    const invalidated = () =>
      queryClient.getQueryState(activityKeys.chapter("chapter-1"))
        ?.isInvalidated;
    return {
      client,
      queryClient,
      wrapper,
      invalidated,
      setCount: (n: number) => (count = n),
    };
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

  it("any accepted write, a chat card's vote included, marks the copy stale without reading it", async () => {
    const { client, wrapper, invalidated, setCount } = setup();
    const { result } = renderHook(() => useActivityCountChip(), { wrapper });
    await waitFor(() => expect(result.current?.label).toBe("3"));

    // chat-core's card action posts straight through the client (#6061 review).
    client.write("/v1/channels/messages/{messageId}/actions");
    expect(invalidated()).toBe(true);
    expect(client.GET).toHaveBeenCalledTimes(1);

    setCount(2);
    refocusWindow();
    await waitFor(() => expect(result.current?.label).toBe("2"));
  });

  it("a refused write, a read, or a read receipt leaves the copy alone", async () => {
    const { client, wrapper, invalidated } = setup();
    const { result } = renderHook(() => useActivityCountChip(), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    client.write("/v1/tasks/{id}/complete", 403);
    client.write("/v1/tasks", 200, "GET");
    client.write("/v1/channels/{id}/read");
    client.write("/v1/activity/reads");
    client.write("/v1/channels/messages/{messageId}/unread");
    expect(invalidated()).toBe(false);
  });

  it("a write while a read is under way starts the read again, so the older answer can't land as fresh", async () => {
    const { client, queryClient, wrapper, invalidated, setCount } = setup();
    const { result } = renderHook(() => useActivityCountChip(), { wrapper });
    await waitFor(() => expect(result.current?.label).toBe("3"));

    // A read that answered 3, held in flight while the member writes.
    const release = client.holdReads();
    void queryClient.refetchQueries({
      queryKey: activityKeys.chapter("chapter-1"),
    });
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(2));
    setCount(2);
    client.write("/v1/tasks/{id}/complete");
    release();

    await waitFor(() => expect(result.current?.label).toBe("2"));
    expect(client.GET).toHaveBeenCalledTimes(3);
    expect(invalidated()).toBe(false);
  });

  it("stops marking once unmounted", async () => {
    const { client, wrapper } = setup();
    const { result, unmount } = renderHook(() => useActivityCountChip(), {
      wrapper,
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    unmount();
    expect(client.hooks.size).toBe(0);
  });
});

describe("isActivityCopyDue (#6061)", () => {
  const key = activityKeys.chapter("chapter-1");
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is due with no copy, a stale-marked one, or one past ACTIVITY_KEPT_MS", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const queryClient = createTestQueryClient();
    expect(isActivityCopyDue(queryClient, "chapter-1")).toBe(true);

    queryClient.setQueryData(key, { needs_you_count: 1, unavailable: [] });
    expect(isActivityCopyDue(queryClient, "chapter-1")).toBe(false);
    vi.setSystemTime(Date.now() + ACTIVITY_KEPT_MS - 1);
    expect(isActivityCopyDue(queryClient, "chapter-1")).toBe(false);
    vi.setSystemTime(Date.now() + 1);
    expect(isActivityCopyDue(queryClient, "chapter-1")).toBe(true);

    queryClient.setQueryData(key, { needs_you_count: 1, unavailable: [] });
    await queryClient.invalidateQueries({ queryKey: key, refetchType: "none" });
    expect(isActivityCopyDue(queryClient, "chapter-1")).toBe(true);
  });
});
