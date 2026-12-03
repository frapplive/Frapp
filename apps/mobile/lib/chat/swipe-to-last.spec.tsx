/** @vitest-environment jsdom */
import * as expoRouter from "expo-router";
import { act, renderHook, waitFor } from "@testing-library/react";
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isSwipeForward,
  rememberThreadOffset,
  resetThreadOffsetsForTests,
  RESUME_SETTLE_MS,
  returnToLabel,
  SWIPE_DISTANCE_PX,
  SWIPE_VELOCITY,
  threadOffsetFor,
  useLastConversation,
  useThreadPlace,
} from "./swipe-to-last";

const blur = (expoRouter as unknown as { __blur: () => void }).__blur;

const readLastChannel = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
vi.mock("@/lib/chat/last-channel", () => ({ readLastChannel }));

function scrollTo(y: number) {
  return {
    nativeEvent: { contentOffset: { x: 0, y } },
  } as NativeSyntheticEvent<NativeScrollEvent>;
}
function layoutOf(height: number) {
  return { nativeEvent: { layout: { height } } } as LayoutChangeEvent;
}

beforeEach(() => {
  resetThreadOffsetsForTests();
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

describe("thread offsets", () => {
  it("forgets a place at the newest message", () => {
    rememberThreadOffset("c1", 900);
    expect(threadOffsetFor("c1")).toBe(900);
    rememberThreadOffset("c1", 10);
    expect(threadOffsetFor("c1")).toBeNull();
  });
});

describe("useThreadPlace", () => {
  function listDouble() {
    return { current: { scrollToOffset: vi.fn() } };
  }

  it("leaves the member's place when the thread goes out of view", () => {
    const listRef = listDouble();
    const { result } = renderHook(() =>
      useThreadPlace({ channelId: "c1", resume: false, listRef }),
    );
    act(() => result.current.onScroll(scrollTo(1200)));
    act(() => blur());
    expect(threadOffsetFor("c1")).toBe(1200);
  });

  it("brought back, scrolls to the place once the rows can hold it", () => {
    rememberThreadOffset("c1", 1200);
    const listRef = listDouble();
    const { result } = renderHook(() =>
      useThreadPlace({ channelId: "c1", resume: true, listRef }),
    );
    act(() => result.current.onLayout(layoutOf(600)));
    act(() => result.current.onContentSizeChange(390, 1000));
    expect(listRef.current.scrollToOffset).not.toHaveBeenCalled();
    act(() => result.current.onContentSizeChange(390, 1900));
    expect(listRef.current.scrollToOffset).toHaveBeenCalledWith({
      offset: 1200,
      animated: false,
    });
    act(() => result.current.onContentSizeChange(390, 2400));
    expect(listRef.current.scrollToOffset).toHaveBeenCalledTimes(1);
  });

  it("opened from the list (no resume), stays at the newest message", () => {
    rememberThreadOffset("c1", 1200);
    const listRef = listDouble();
    const { result } = renderHook(() =>
      useThreadPlace({ channelId: "c1", resume: false, listRef }),
    );
    act(() => result.current.onLayout(layoutOf(600)));
    act(() => result.current.onContentSizeChange(390, 5000));
    expect(listRef.current.scrollToOffset).not.toHaveBeenCalled();
  });

  it("gives way to the member's own drag", () => {
    vi.useFakeTimers();
    rememberThreadOffset("c1", 1200);
    const listRef = listDouble();
    const { result } = renderHook(() =>
      useThreadPlace({ channelId: "c1", resume: true, listRef }),
    );
    act(() => result.current.onScrollBeginDrag());
    act(() => result.current.onLayout(layoutOf(600)));
    act(() => result.current.onContentSizeChange(390, 5000));
    act(() => {
      vi.advanceTimersByTime(RESUME_SETTLE_MS);
    });
    expect(listRef.current.scrollToOffset).not.toHaveBeenCalled();
  });

  it("goes to the place anyway once the wait runs out", () => {
    vi.useFakeTimers();
    rememberThreadOffset("c1", 1200);
    const listRef = listDouble();
    renderHook(() =>
      useThreadPlace({ channelId: "c1", resume: true, listRef }),
    );
    act(() => {
      vi.advanceTimersByTime(RESUME_SETTLE_MS);
    });
    expect(listRef.current.scrollToOffset).toHaveBeenCalledWith({
      offset: 1200,
      animated: false,
    });
  });

  it("does not carry the wait or the place into another channel", () => {
    vi.useFakeTimers();
    rememberThreadOffset("c1", 1200);
    const listRef = listDouble();
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) =>
        useThreadPlace({ channelId: id, resume: true, listRef }),
      { initialProps: { id: "c1" } },
    );
    act(() => result.current.onScroll(scrollTo(1500)));
    rerender({ id: "c2" });
    // The switch left c1's place, and c2 starts at its newest message.
    expect(threadOffsetFor("c1")).toBe(1500);
    act(() => {
      vi.advanceTimersByTime(RESUME_SETTLE_MS);
    });
    expect(listRef.current.scrollToOffset).not.toHaveBeenCalled();
    act(() => blur());
    expect(threadOffsetFor("c2")).toBeNull();
  });
});
