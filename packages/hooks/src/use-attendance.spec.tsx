/** @vitest-environment jsdom */
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  useAttendance,
  useMyAttendance,
  selectOwnAttendance,
} from "./use-attendance";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/** A 2xx, as openapi-fetch resolves it. */
const answered = (data: unknown, status = 200) => ({
  data,
  error: undefined,
  response: { status, ok: true },
});

/** A refusal, as openapi-fetch resolves it: the API's error body. */
const refusedWith = (error: { statusCode: number; message?: unknown }) => ({
  data: undefined,
  error,
  response: { status: error.statusCode, ok: false },
});

/**
 * openapi-fetch 0.17's shape for a non-2xx with an empty body, such as an
 * edge's 502 during a deploy: `error: undefined` when the response says
 * `Content-Length: 0`, `""` otherwise. Both are falsy, so only the status
 * tells it from a success.
 */
const emptyBodied = (status: number, error: undefined | "" = undefined) => ({
  data: undefined,
  error,
  response: { status, ok: false },
});

describe("useAttendance", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  const createWrapper = (mockClient: unknown) =>
    createHookWrapper({
      client: mockClient,
      queryClient,
      displayName: "AttendanceHookWrapper",
    });

  it("fetches attendance data for the provided event id", async () => {
    const mockAttendance = [
      {
        id: "attendance-1",
        user_id: "user-1",
        status: "PRESENT",
      },
    ];

    const mockGet = vi.fn().mockResolvedValue(answered(mockAttendance));

    const mockClient = {
      GET: mockGet,
    };

    const { result } = renderHook(() => useAttendance("event-123"), {
      wrapper: createWrapper(mockClient),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(mockGet).toHaveBeenCalledWith("/v1/events/{eventId}/attendance", {
      signal: expect.any(AbortSignal),
      params: { path: { eventId: "event-123" } },
    });
    expect(result.current.data).toEqual(mockAttendance);
  });

  it("surfaces an error when attendance request fails", async () => {
    const mockError = { statusCode: 404, message: "Event not found" };
    const mockGet = vi.fn().mockResolvedValue(refusedWith(mockError));

    const mockClient = {
      GET: mockGet,
    };

    const { result } = renderHook(() => useAttendance("event-999"), {
      wrapper: createWrapper(mockClient),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.error).toBe(mockError);
  });

  it("fails on an empty-bodied 5xx rather than reading a roster of nothing", async () => {
    for (const error of [undefined, ""] as const) {
      queryClient.clear();
      const mockGet = vi.fn().mockResolvedValue(emptyBodied(502, error));
      const { result, unmount } = renderHook(() => useAttendance("event-1"), {
        wrapper: createWrapper({ GET: mockGet }),
      });

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.error).toMatchObject({ statusCode: 502 });
      unmount();
    }
  });

  it("does not request attendance when the event id is empty", async () => {
    const mockGet = vi.fn();
    const mockClient = {
      GET: mockGet,
    };

    const { result } = renderHook(() => useAttendance(""), {
      wrapper: createWrapper(mockClient),
    });

    // Flush pending microtasks, then assert synchronously. Wrapping a negative
    // assertion in `waitFor` would resolve on the first poll and could never
    // observe a later call — it passes even if the request fires a tick after
    // mount.
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(mockGet).not.toHaveBeenCalled();
  });

  /**
   * s22's "N checked in". Nothing pushes a roster change, so a host screen
   * that never re-read it showed the count from when it opened for the whole
   * meeting. The query's own option is read off the cache rather than by
   * waiting out a real interval.
   */
  describe("refetchInterval", () => {
    const optionsOf = (eventId: string) =>
      queryClient
        .getQueryCache()
        .find({ queryKey: ["attendance", eventId], exact: true })?.options as
        { refetchInterval?: unknown } | undefined;

    it("polls at the interval a caller passes", async () => {
      const mockGet = vi.fn().mockResolvedValue(answered([]));
      renderHook(
        () => useAttendance("event-123", { refetchInterval: 10_000 }),
        { wrapper: createWrapper({ GET: mockGet }) },
      );

      await waitFor(() => expect(mockGet).toHaveBeenCalled());
      expect(optionsOf("event-123")?.refetchInterval).toBe(10_000);
    });

    it("does not poll by default, so web's roster and chat card are unchanged", async () => {
      const mockGet = vi.fn().mockResolvedValue(answered([]));
      renderHook(() => useAttendance("event-123"), {
        wrapper: createWrapper({ GET: mockGet }),
      });

      await waitFor(() => expect(mockGet).toHaveBeenCalled());
      expect(optionsOf("event-123")?.refetchInterval).toBe(false);
    });

    it("re-reads the roster on each tick", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const mockGet = vi
          .fn()
          .mockResolvedValueOnce(answered([{ status: "PRESENT" }]))
          .mockResolvedValue(
            answered([{ status: "PRESENT" }, { status: "LATE" }]),
          );
        const { result } = renderHook(
          () => useAttendance("event-123", { refetchInterval: 10_000 }),
          { wrapper: createWrapper({ GET: mockGet }) },
        );

        await waitFor(() => expect(result.current.data).toHaveLength(1));
        await act(async () => {
          await vi.advanceTimersByTimeAsync(10_000);
        });
        await waitFor(() => expect(result.current.data).toHaveLength(2));
        expect(mockGet).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe("selectOwnAttendance", () => {
  it("reads the row out of `/attendance/me`'s answer", () => {
    expect(
      selectOwnAttendance({
        attendance: { status: "LATE", check_in_time: "2026-11-09T19:05:00Z" },
      }),
    ).toEqual({
      status: "LATE",
      checkInTime: "2026-11-09T19:05:00Z",
      studyMinutes: null,
    });
    expect(selectOwnAttendance({ attendance: { status: "EXCUSED" } })).toEqual({
      status: "EXCUSED",
      checkInTime: null,
      studyMinutes: null,
    });
    // The hours a host gave at a study event (#8758).
    expect(
      selectOwnAttendance({
        attendance: { status: "PRESENT", study_minutes: 90 },
      }),
    ).toEqual({ status: "PRESENT", checkInTime: null, studyMinutes: 90 });
  });

  it("is null for no row or an unreadable one", () => {
    expect(selectOwnAttendance({ attendance: null })).toBeNull();
    expect(selectOwnAttendance({ attendance: { status: "GONE" } })).toBeNull();
    expect(selectOwnAttendance(undefined)).toBeNull();
  });
});

describe("useMyAttendance", () => {
  const wrapperFor = (mockClient: unknown) =>
    createHookWrapper({
      client: mockClient,
      displayName: "MyAttendanceHookWrapper",
    });

  it("reads the member's own row", async () => {
    const row = {
      id: "a-1",
      status: "PRESENT",
      check_in_time: "2026-11-07T00:52:00Z",
    };
    const mockGet = vi.fn().mockResolvedValue(answered({ attendance: row }));
    const { result } = renderHook(() => useMyAttendance("event-1"), {
      wrapper: wrapperFor({ GET: mockGet }),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ attendance: row });
    expect(mockGet).toHaveBeenCalledWith("/v1/events/{eventId}/attendance/me", {
      signal: expect.any(AbortSignal),
      params: { path: { eventId: "event-1" } },
    });
  });

  it("asks nothing without an event", () => {
    const mockGet = vi.fn();
    renderHook(() => useMyAttendance(""), {
      wrapper: wrapperFor({ GET: mockGet }),
    });
    expect(mockGet).not.toHaveBeenCalled();
  });
});
