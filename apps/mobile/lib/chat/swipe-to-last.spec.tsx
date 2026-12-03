/** @vitest-environment jsdom */
import * as expoRouter from "expo-router";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isSwipeForward,
  rememberThreadPlace,
  resetThreadPlacesForTests,
  RESUME_SETTLE_MS,
  returnToLabel,
  SWIPE_DISTANCE_PX,
  SWIPE_VELOCITY,
  threadPlaceFor,
  useLastConversation,
  useThreadPlace,
} from "./swipe-to-last";

const blur = (expoRouter as unknown as { __blur: () => void }).__blur;

const readLastChannel = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
vi.mock("@/lib/chat/last-channel", () => ({ readLastChannel }));

beforeEach(() => {
  resetThreadPlacesForTests();
  readLastChannel.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("isSwipeForward", () => {
  it("takes a leftward drag past the distance", () => {
    expect(
      isSwipeForward({ translationX: -SWIPE_DISTANCE_PX, velocityX: 0 }),
    ).toBe(true);
  });

  it("takes a short fast flick left", () => {
    expect(
      isSwipeForward({ translationX: -30, velocityX: -SWIPE_VELOCITY }),
    ).toBe(true);
  });

  it("refuses a short slow drag, and anything rightward", () => {
    expect(isSwipeForward({ translationX: -30, velocityX: -100 })).toBe(false);
    expect(isSwipeForward({ translationX: 200, velocityX: 2000 })).toBe(false);
  });
});

describe("returnToLabel", () => {
  it("names a channel with its # and a direct message by the person", () => {
    expect(returnToLabel("Brothers", false)).toBe("Return to #Brothers");
    expect(returnToLabel("Alice Chen", true)).toBe("Return to Alice Chen");
  });
});

describe("useLastConversation", () => {
  const channels = [
    { id: "c1", name: "brothers" },
    { id: "c2", name: "hidden", hidden: true },
  ] as Parameters<typeof useLastConversation>[0]["channels"];

  it("brings back the stored conversation while it is still listed", async () => {
    readLastChannel.mockResolvedValue("c1");
    const { result } = renderHook(() =>
      useLastConversation({ viewerId: "u1", chapterId: "ch", channels }),
    );
    await waitFor(() => expect(result.current).toBe("c1"));
  });

  it("is nothing for a conversation hidden or gone since, or none stored", async () => {
    readLastChannel.mockResolvedValue("c2");
    const hidden = renderHook(() =>
      useLastConversation({ viewerId: "u1", chapterId: "ch", channels }),
    );
    await waitFor(() => expect(readLastChannel).toHaveBeenCalled());
    expect(hidden.result.current).toBeNull();

    readLastChannel.mockResolvedValue(null);
    const none = renderHook(() =>
      useLastConversation({ viewerId: "u1", chapterId: "ch", channels }),
    );
    await waitFor(() => expect(readLastChannel).toHaveBeenCalledTimes(2));
    expect(none.result.current).toBeNull();
  });
});

describe("thread places", () => {
  it("forgets a place at the newest message", () => {
    rememberThreadPlace("c1", "m40");
    expect(threadPlaceFor("c1")).toBe("m40");
    rememberThreadPlace("c1", null);
    expect(threadPlaceFor("c1")).toBeNull();
  });
});

describe("useThreadPlace", () => {
  const ROWS = ["m50", "m49", "m48", "m40", "m30"];

  function place(props: Partial<Parameters<typeof useThreadPlace>[0]> = {}) {
    const jumpTo = vi.fn();
    const view = renderHook(
      (p: Parameters<typeof useThreadPlace>[0]) => useThreadPlace(p),
      {
        initialProps: {
          channelId: "c1",
          resume: false,
          rowIds: ROWS,
          jumpTo,
          ...props,
        },
      },
    );
    return { ...view, jumpTo };
  }

  it("leaves the message at the top of the screen when the thread goes out of view", () => {
    const { result } = place();
    act(() => result.current.onViewable(false, "m40"));
    act(() => blur());
    expect(threadPlaceFor("c1")).toBe("m40");
  });

  it("leaves no place when the newest message was on screen", () => {
    rememberThreadPlace("c1", "m30");
    const { result } = place();
    act(() => result.current.onViewable(true, "m48"));
    act(() => blur());
    expect(threadPlaceFor("c1")).toBeNull();
  });

  it("brought back, puts the message back once its row is loaded, and holds the divider landing", () => {
    rememberThreadPlace("c1", "m40");
    const { result, rerender, jumpTo } = place({ resume: true, rowIds: [] });
    expect(result.current.holdLanding).toBe(true);
    // The list still shows its newest rows: not the member's place.
    act(() => result.current.onViewable(true, "m50"));
    expect(jumpTo).not.toHaveBeenCalled();
    // New messages arrived while the member was away: the place is still m40.
    rerender({
      channelId: "c1",
      resume: true,
      rowIds: ["m52", "m51", ...ROWS],
      jumpTo,
    });
    expect(jumpTo).toHaveBeenCalledTimes(1);
    expect(jumpTo).toHaveBeenCalledWith("m40");
    rerender({
      channelId: "c1",
      resume: true,
      rowIds: ["m53", "m52", "m51", ...ROWS],
      jumpTo,
    });
    expect(jumpTo).toHaveBeenCalledTimes(1);
  });

  it("opened from the list (no resume), lands as any open does", () => {
    rememberThreadPlace("c1", "m40");
    const { result, jumpTo } = place();
    expect(result.current.holdLanding).toBe(false);
    expect(jumpTo).not.toHaveBeenCalled();
  });

  it("keeps the place when the member leaves before it is restored", () => {
    rememberThreadPlace("c1", "m40");
    place({ resume: true, rowIds: [] });
    act(() => blur());
    expect(threadPlaceFor("c1")).toBe("m40");
  });

  it("never scrolls after the member's own drag, or once the wait runs out", () => {
    vi.useFakeTimers();
    rememberThreadPlace("c1", "m40");
    const dragged = place({ resume: true, rowIds: [] });
    act(() => dragged.result.current.onScrollBeginDrag());
    dragged.rerender({
      channelId: "c1",
      resume: true,
      rowIds: ROWS,
      jumpTo: dragged.jumpTo,
    });
    expect(dragged.jumpTo).not.toHaveBeenCalled();

    const late = place({ resume: true, rowIds: [] });
    act(() => {
      vi.advanceTimersByTime(RESUME_SETTLE_MS);
    });
    late.rerender({
      channelId: "c1",
      resume: true,
      rowIds: ROWS,
      jumpTo: late.jumpTo,
    });
    expect(late.jumpTo).not.toHaveBeenCalled();
  });

  it("does not carry the wait or the place into another channel", () => {
    rememberThreadPlace("c1", "m40");
    const { result, rerender, jumpTo } = place({ resume: true, rowIds: [] });
    rerender({ channelId: "c2", resume: true, rowIds: ROWS, jumpTo });
    expect(jumpTo).not.toHaveBeenCalled();
    expect(result.current.holdLanding).toBe(false);
    // The switch left c1's place as it was.
    expect(threadPlaceFor("c1")).toBe("m40");
    act(() => blur());
    expect(threadPlaceFor("c2")).toBeNull();
  });
});
