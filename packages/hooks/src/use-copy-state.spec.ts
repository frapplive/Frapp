import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NothingToCopy, useCopyState } from "./use-copy-state";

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
    expect(write).toHaveBeenCalledWith(
      expect.any(Function),
      "Copy link",
      undefined,
    );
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

  it("says failed until the next try, and a second refusal is a new answer", async () => {
    const { result, write } = setUp(vi.fn().mockRejectedValue(new Error("no")));
    await act(async () => {
      expect(await result.current.copy("a", () => "a", "Copy link")).toBe(
        false,
      );
    });
    act(() => void vi.advanceTimersByTime(60_000));
    expect(result.current.shownFor("a")).toBe("failed");

    let refuse: (why: Error) => void = () => undefined;
    write.mockReturnValue(new Promise((_, no) => (refuse = no)));
    let again: Promise<boolean>;
    act(() => void (again = result.current.copy("a", () => "a", "Copy link")));
    expect(result.current.shownFor("a")).toBeNull();
    await act(async () => {
      refuse(new Error("no"));
      await again;
    });
    expect(result.current.shownFor("a")).toBe("failed");
  });

  it("says nothing when there turned out to be nothing to copy", async () => {
    const { result } = setUp(vi.fn().mockRejectedValue(new NothingToCopy()));
    await act(() => result.current.copy("a", () => "a", "Copy link"));
    expect(result.current.shownFor("a")).toBeNull();
  });

  it("starts clean when its sheet is opened again", async () => {
    const write = vi.fn().mockRejectedValue(new Error("no"));
    const { result, rerender } = renderHook(
      ({ open }) => useCopyState(write, 2000, open),
      { initialProps: { open: true } },
    );
    await act(() => result.current.copy("a", () => "a", "Copy link"));
    expect(result.current.shownFor("a")).toBe("failed");
    rerender({ open: false });
    rerender({ open: true });
    expect(result.current.shownFor("a")).toBeNull();
  });
});
