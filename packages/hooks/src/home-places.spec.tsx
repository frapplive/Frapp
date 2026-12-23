/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeHeights } from "./home-places";
import {
  FIRST_VISIT_WAIT_MS,
  HomePlacesProvider,
  useChannelsLand,
  useKeptHomePlaces,
  useTakesHomePlace,
} from "./home-places";
import {
  KEPT_HOME_PART,
  KeptShellContextProvider,
  keptShellFrom,
} from "./kept-shell";
import { useNeedsYouState } from "./needs-you";
import { useNowOrNextState } from "./now-or-next";
import { createHookWrapper } from "./test-utils";

/** Each read answers when the test says, by its path. */
const answers = new Map<string, (answer: unknown) => void>();
const GET = vi.fn(
  (path: string) =>
    new Promise((resolve) => {
      answers.set(path, resolve);
    }),
);
const asked = async (path: string) => {
  await waitFor(() => expect(answers.has(path)).toBe(true));
  return answers.get(path)!;
};
const wrapper = () =>
  createHookWrapper({ client: { GET }, chapterId: "chapter-1", userId: "me" });

beforeEach(() => {
  answers.clear();
  GET.mockClear();
});

describe("where a section over the channels stands (#7607)", () => {
  it("Needs you is coming until its rows and the tasks are both back", async () => {
    const { result } = renderHook(() => useNeedsYouState(), {
      wrapper: wrapper(),
    });
    expect(result.current).toBe("coming");
    (await asked("/v1/activity/needs-you"))({
      data: { asks: [], reminders: [] },
    });
    (await asked("/v1/tasks"))({ data: [] });
    await waitFor(() => expect(result.current).toBe("in"));
  });

  it("Needs you waits for no tasks in a council", async () => {
    const { result } = renderHook(() => useNeedsYouState({ tasks: false }), {
      wrapper: wrapper(),
    });
    (await asked("/v1/activity/needs-you"))({
      data: { asks: [], reminders: [] },
    });
    await waitFor(() => expect(result.current).toBe("in"));
    expect(answers.has("/v1/tasks")).toBe(false);
  });

  it("Now or Up next is missing, not coming, once a read failed", async () => {
    const { result } = renderHook(() => useNowOrNextState(), {
      wrapper: wrapper(),
    });
    expect(result.current).toBe("coming");
    (await asked("/v1/activity/now"))({ error: new Error("down") });
    (await asked("/v1/events"))({ data: [] });
    await waitFor(() => expect(result.current).toBe("missing"));
  });

  it("Now or Up next is in, asking nothing, where there are no events", () => {
    const { result } = renderHook(() => useNowOrNextState({ enabled: false }), {
      wrapper: wrapper(),
    });
    expect(result.current).toBe("in");
    expect(GET).not.toHaveBeenCalled();
  });
});

describe("useChannelsLand", () => {
  const read = {
    data: undefined as unknown,
    errorUpdateCount: 0,
    failureCount: 0,
    fetchStatus: "fetching" as "fetching" | "idle" | "paused",
  };
  it.each([
    ["is out", read, false, false],
    [
      "is not asked yet",
      { ...read, fetchStatus: "idle" as const },
      false,
      false,
    ],
    ["is in, but not what arranges it", { ...read, data: [] }, true, false],
    ["is in", { ...read, data: [] }, false, true],
    ["failed once", { ...read, failureCount: 1 }, true, true],
    ["failed", { ...read, errorUpdateCount: 1 }, false, true],
    [
      "is paused offline",
      { ...read, fetchStatus: "paused" as const },
      false,
      true,
    ],
  ])("when the channels' read %s", (_, channels, arranging, lands) => {
    const landed = vi.fn();
    renderHook(() => useChannelsLand(landed, channels, arranging));
    expect(landed.mock.calls).toEqual(lands ? [["channels"]] : []);
  });
});

describe("useKeptHomePlaces", () => {
  const drawn = (
    home: unknown,
    keep: (heights: HomeHeights) => void,
    mounted = true,
  ) =>
    renderHook((props) => useKeptHomePlaces(keep, props), {
      initialProps: { mounted },
      wrapper: ({ children }: { children: ReactNode }) => (
        <KeptShellContextProvider
          value={keptShellFrom(
            (part) => (part === KEPT_HOME_PART ? home : undefined),
            null,
          )}
        >
          {children}
        </KeptShellContextProvider>
      ),
    });
  const places = (...from: Parameters<typeof drawn>) =>
    drawn(...from).result.current;

  it("holds last time's heights, and keeps only one that changed beside the others", () => {
    const keep = vi.fn();
    const { held, settled } = places({ now: 87, "needs-you": 0 }, keep);
    expect(held).toEqual({ now: 87, "needs-you": 0 });
    settled("now", 87);
    expect(keep).not.toHaveBeenCalled();
    settled("needs-you", 120);
    settled("now", 60);
    expect(keep.mock.calls).toEqual([
      [{ now: 87, "needs-you": 120 }],
      [{ now: 60, "needs-you": 120 }],
    ]);
  });

  it("holds nothing that isn't a height, whichever build wrote it", () => {
    for (const home of [
      { now: "87", setup: -4, "needs-you": 1e9, other: 40 },
      { now: Number.NaN },
      "87",
      undefined,
    ])
      expect(places(home, vi.fn()).held).toEqual({});
  });

  describe("on a first visit", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it("waits until every section landed", () => {
      const { result: now } = drawn(undefined, vi.fn());
      expect(now.current.waiting).toBe(true);
      act(() => {
        now.current.landed("now");
        now.current.landed("now");
        now.current.landed("setup");
        now.current.landed("ask");
        now.current.landed("channels");
      });
      expect(now.current.waiting).toBe(true);
      act(() => now.current.landed("needs-you"));
      expect(now.current.waiting).toBe(false);
    });

    it("waits for the channels past the sections' limit", () => {
      const { result: now } = drawn(undefined, vi.fn());
      act(() => void vi.advanceTimersByTime(FIRST_VISIT_WAIT_MS * 3));
      expect(now.current.waiting).toBe(true);
      act(() => now.current.landed("channels"));
      expect(now.current.waiting).toBe(false);
    });

    it("waits no longer than its limit for a slow one", () => {
      const { result: now } = drawn(undefined, vi.fn());
      act(() => now.current.landed("channels"));
      act(() => void vi.advanceTimersByTime(FIRST_VISIT_WAIT_MS - 1));
      expect(now.current.waiting).toBe(true);
      act(() => void vi.advanceTimersByTime(1));
      expect(now.current.waiting).toBe(false);
    });

    it("counts the wait from when the sections are on screen", () => {
      const { result: now, rerender } = drawn(undefined, vi.fn(), false);
      act(() => now.current.landed("channels"));
      act(() => void vi.advanceTimersByTime(FIRST_VISIT_WAIT_MS * 3));
      expect(now.current.waiting).toBe(true);
      rerender({ mounted: true });
      act(() => void vi.advanceTimersByTime(FIRST_VISIT_WAIT_MS - 1));
      expect(now.current.waiting).toBe(true);
      act(() => void vi.advanceTimersByTime(1));
      expect(now.current.waiting).toBe(false);
    });

    it("never waits on a device that remembers a height, a 0 too", () => {
      expect(places({ now: 0 }, vi.fn()).waiting).toBe(false);
    });
  });
});

describe("useTakesHomePlace (#8548)", () => {
  const takes = (
    has: "yes" | "no" | "unknown",
    held: HomeHeights,
    waiting = false,
  ) => {
    const settled = vi.fn();
    const landed = vi.fn();
    const { result } = renderHook(() => useTakesHomePlace("ask", has), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <HomePlacesProvider value={{ held, settled, waiting, landed }}>
          {children}
        </HomePlacesProvider>
      ),
    });
    return { takes: result.current, settled, landed };
  };

  it("holds a place before it is known whether a member has the section, only where it stood last time", () => {
    expect(takes("unknown", { ask: 112 }).takes).toBe(true);
    expect(takes("unknown", { ask: 0 }).takes).toBe(false);
    expect(takes("unknown", {}).takes).toBe(false);
    expect(takes("yes", {}).takes).toBe(true);
  });

  it("gives the place up, for the next visit too, once a member is known not to have it", () => {
    const { takes: held, settled } = takes("no", { ask: 112 });
    expect(held).toBe(false);
    expect(settled).toHaveBeenCalledWith("ask", 0);
  });

  it("keeps a first visit waiting until it is known, and no longer for a member without it", () => {
    expect(takes("unknown", {}, true).landed).not.toHaveBeenCalled();
    const { settled, landed } = takes("no", {}, true);
    expect(landed).toHaveBeenCalledWith("ask");
    expect(settled).not.toHaveBeenCalled();
  });
});
