import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCopyState } from "./use-copy-state";

/** What a worded copy button says about its last press (#8554). */
describe("useCopyState", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const setUp = (write = vi.fn().mockResolvedValue(undefined)) => ({
    write,
    ...renderHook(() => useCopyState(write, 2000)),
  });

  it("says copied for a moment, for the thing copied and no other", async () => {
    const { result, write } = setUp();
    await act(async () => {
      expect(await result.current.copy("a", () => "link-a", "Copy link")).toBe(
        true,
      );
    });
    expect(write).toHaveBeenCalledWith("link-a", "Copy link");
    expect(result.current.shownFor("a")).toBe("copied");
    expect(result.current.shownFor("b")).toBeNull();
    act(() => void vi.advanceTimersByTime(2000));
    expect(result.current.shownFor("a")).toBeNull();
  });

  it("gives a second copy its own full moment", async () => {
    const { result } = setUp();
    await act(() => result.current.copy("a", () => "a", "Copy link"));
    act(() => void vi.advanceTimersByTime(1500));
    await act(() => result.current.copy("b", () => "b", "Copy link"));
    act(() => void vi.advanceTimersByTime(1500));
    expect(result.current.shownFor("b")).toBe("copied");
  });

  it("says failed until the next try, when the clipboard refuses or the value can't be built", async () => {
    const { result, write } = setUp(vi.fn().mockRejectedValue(new Error("no")));
    await act(async () => {
      expect(await result.current.copy("a", () => "a", "Copy link")).toBe(
        false,
      );
    });
    act(() => void vi.advanceTimersByTime(60_000));
    expect(result.current.shownFor("a")).toBe("failed");

    write.mockClear();
    await act(() =>
      result.current.copy(
        "b",
        () => {
          throw new Error("bad origin");
        },
        "Copy link",
      ),
    );
    expect(write).not.toHaveBeenCalled();
    expect(result.current.shownFor("b")).toBe("failed");
  });
});
