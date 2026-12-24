/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  put: vi.fn(),
  del: vi.fn(),
  reread: vi.fn(),
  state: { current: { phase: "idle", refusal: null } as unknown },
}));

vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => ({ PUT: harness.put, DELETE: harness.del }),
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./use-meetings", () => ({
  liveMeetingRecordingsKey: (chapterId: string) => [
    "meetings",
    chapterId,
    "live-recordings",
  ],
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: harness.reread }),
}));
vi.mock("./recorder-session", () => ({
  useMeetingRecorder: () => ({ state: harness.state.current, recorder: null }),
}));

const { useLiveRecordingBeat, LIVE_BEAT_MS, beatWatched, STOP_TRIES } =
  await import("./recorder-live-beat");

const recording = (meetingId: string) => ({
  phase: "recording",
  subject: { meetingId, eventName: "Recruitment Meetings", maxSeconds: 7200 },
  seconds: 12,
  paused: null,
});

beforeEach(() => {
  vi.useFakeTimers();
  harness.put.mockReset().mockResolvedValue({});
  harness.del.mockReset().mockResolvedValue({ response: { status: 204 } });
  harness.reread.mockReset().mockResolvedValue(undefined);
  harness.state.current = { phase: "idle", refusal: null };
});
afterEach(() => vi.useRealTimers());

describe("useLiveRecordingBeat", () => {
  it("says so when recording starts, every minute while it records, and once when it stops", async () => {
    const { rerender } = renderHook(() =>
      useLiveRecordingBeat(true, "ios", false),
    );
    expect(harness.put).not.toHaveBeenCalled();

    harness.state.current = recording("mtg-1");
    rerender();
    await act(async () => {});
    expect(harness.put).toHaveBeenCalledTimes(1);
    expect(harness.put.mock.calls[0]![1]).toEqual({
      params: { path: { id: "mtg-1" } },
      body: { watched: true },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_BEAT_MS * 2);
    });
    expect(harness.put).toHaveBeenCalledTimes(3);

    harness.state.current = {
      phase: "uploading",
      subject: recording("mtg-1").subject,
      seconds: 12,
      sent: 0,
      total: 10,
    };
    rerender();
    await act(async () => {});
    expect(harness.del).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_BEAT_MS * 2);
    });
    expect(harness.put).toHaveBeenCalledTimes(3);
  });

  it("sends the stop only after a beat still in flight has landed", async () => {
    let land: (value: unknown) => void = () => {};
    harness.put.mockReturnValueOnce(
      new Promise((resolve) => {
        land = resolve;
      }),
    );
    harness.state.current = recording("mtg-1");
    const { rerender } = renderHook(() =>
      useLiveRecordingBeat(true, "ios", false),
    );
    await act(async () => {});
    expect(harness.put).toHaveBeenCalledTimes(1);
    harness.state.current = { phase: "idle", refusal: null };
    rerender();
    await act(async () => {});
    // The PUT hasn't answered: a DELETE sent now could land first.
    expect(harness.del).not.toHaveBeenCalled();
    await act(async () => land({}));
    expect(harness.del).toHaveBeenCalledTimes(1);
  });

  it("sends nothing while the meetings module is off", () => {
    harness.state.current = recording("mtg-1");
    renderHook(() => useLiveRecordingBeat(false, "ios", false));
    expect(harness.put).not.toHaveBeenCalled();
  });
  // The phone's own Recording mark is read from the same list everyone
  // else's is: it is read again once the first beat has landed and once the
  // last word has, never before either (#8045).
  it("reads who is recording again after its first beat and after it stops", async () => {
    const order: string[] = [];
    harness.put.mockImplementation(async () => void order.push("beat"));
    harness.del.mockImplementation(async () => {
      order.push("stopped");
      return { response: { status: 204 } };
    });
    harness.reread.mockImplementation(async () => void order.push("reread"));
    const { rerender } = renderHook(() =>
      useLiveRecordingBeat(true, "ios", false),
    );
    harness.state.current = recording("mtg-1");
    rerender();
    await act(async () => {});
    expect(order).toEqual(["beat", "reread"]);
    expect(harness.reread).toHaveBeenCalledWith({
      queryKey: ["meetings", "chapter-1", "live-recordings"],
    });

    harness.state.current = { phase: "idle", refusal: null };
    rerender();
    await act(async () => {});
    expect(order).toEqual(["beat", "reread", "stopped", "reread"]);
  });

  it("asks to be watched only while an iPhone records, and says so at once on a pause (#8045)", async () => {
    harness.state.current = recording("mtg-1");
    const { rerender } = renderHook(() =>
      useLiveRecordingBeat(true, "ios", false),
    );
    await act(async () => {});
    expect(harness.put.mock.calls.at(-1)![1].body).toEqual({ watched: true });
    harness.state.current = { ...recording("mtg-1"), paused: "user" };
    rerender();
    await act(async () => {});
    expect(harness.put).toHaveBeenCalledTimes(2);
    expect(harness.put.mock.calls.at(-1)![1].body).toEqual({ watched: false });
  });

  it("is never watched on Android, while paused, ending or not recording", () => {
    const live = recording("mtg-1") as Parameters<typeof beatWatched>[0];
    expect(beatWatched(live, "ios")).toBe(true);
    expect(beatWatched(live, "android")).toBe(false);
    // A browser's beats stop with its tab, or its computer's sleep (#8011).
    expect(beatWatched(live, "web")).toBe(true);
    expect(
      beatWatched({ ...live, paused: "interrupted" } as never, "ios"),
    ).toBe(true);
    expect(beatWatched({ ...live, paused: "user" } as never, "ios")).toBe(
      false,
    );
    expect(beatWatched({ ...live, paused: "ending" } as never, "ios")).toBe(
      false,
    );
    expect(beatWatched({ phase: "idle", refusal: null }, "ios")).toBe(false);
  });

  it("tries a stop the connection dropped again, a minute apart, until it lands", async () => {
    harness.del
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({ response: { status: 503 } });
    harness.state.current = recording("mtg-1");
    const { rerender } = renderHook(() =>
      useLiveRecordingBeat(true, "ios", false),
    );
    await act(async () => {});
    harness.state.current = { phase: "idle", refusal: null };
    rerender();
    await act(async () => {});
    expect(harness.del).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_BEAT_MS);
    });
    expect(harness.del).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_BEAT_MS);
    });
    expect(harness.del).toHaveBeenCalledTimes(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_BEAT_MS * 3);
    });
    expect(harness.del).toHaveBeenCalledTimes(3);
    expect(STOP_TRIES).toBeGreaterThan(3);
  });

  it("sends the stop the moment the device is back online, and reads again (#8011)", async () => {
    harness.del.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    harness.state.current = recording("mtg-1");
    const { rerender } = renderHook(
      ({ offline }) => useLiveRecordingBeat(true, "web", offline),
      { initialProps: { offline: true } },
    );
    await act(async () => {});
    harness.state.current = { phase: "idle", refusal: null };
    rerender({ offline: true });
    await act(async () => {});
    expect(harness.del).toHaveBeenCalledTimes(1);
    const reads = harness.reread.mock.calls.length;
    rerender({ offline: false });
    await act(async () => {});
    expect(harness.del).toHaveBeenCalledTimes(2);
    expect(harness.reread.mock.calls.length).toBe(reads + 1);
    // It landed: the minute's own try is off.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_BEAT_MS * 2);
    });
    expect(harness.del).toHaveBeenCalledTimes(2);
  });
});
