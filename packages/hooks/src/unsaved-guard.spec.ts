// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useLeaveGuard } from "./unsaved-guard";

describe("useLeaveGuard", () => {
  it("runs leave at once when nothing changed", () => {
    const leave = vi.fn();
    const { result } = renderHook(() => useLeaveGuard({ changed: false }));

    act(() => result.current.attempt(leave));

    expect(leave).toHaveBeenCalledTimes(1);
    expect(result.current.leaving).toBe(false);
  });

  it("holds leave when changed and runs it once on discard", () => {
    const leave = vi.fn();
    const { result } = renderHook(() => useLeaveGuard({ changed: true }));

    act(() => result.current.attempt(leave));
    expect(leave).not.toHaveBeenCalled();
    expect(result.current.leaving).toBe(true);

    act(() => result.current.discard());
    expect(leave).toHaveBeenCalledTimes(1);
    expect(result.current.leaving).toBe(false);

    // Calling discard again does not replay the callback.
    act(() => result.current.discard());
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("drops the held leave on keep", () => {
    const leave = vi.fn();
    const { result } = renderHook(() => useLeaveGuard({ changed: true }));

    act(() => result.current.attempt(leave));
    expect(result.current.leaving).toBe(true);

    act(() => result.current.keep());
    expect(result.current.leaving).toBe(false);
    expect(leave).not.toHaveBeenCalled();

    // A later discard after keep does nothing.
    act(() => result.current.discard());
    expect(leave).not.toHaveBeenCalled();
  });
});
