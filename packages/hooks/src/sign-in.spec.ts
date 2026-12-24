import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  countdownClock,
  isApplePrivateRelay,
  useSendAgainCountdown,
} from "./sign-in";

describe("isApplePrivateRelay", () => {
  it("knows Apple's Hide My Email address (#5775)", () => {
    expect(isApplePrivateRelay("k7q2x9mz@privaterelay.appleid.com")).toBe(true);
    expect(isApplePrivateRelay("K7Q2@PrivateRelay.AppleID.com")).toBe(true);
  });

  it("is false for any other address, or none", () => {
    expect(isApplePrivateRelay("jordan@state.edu")).toBe(false);
    expect(isApplePrivateRelay("relay@appleid.com")).toBe(false);
    expect(isApplePrivateRelay(null)).toBe(false);
  });
});

describe("countdownClock", () => {
  it("writes the wait as the boards do", () => {
    expect(countdownClock(42)).toBe("0:42");
    expect(countdownClock(60)).toBe("1:00");
    expect(countdownClock(5)).toBe("0:05");
    expect(countdownClock(-3)).toBe("0:00");
  });
});

describe("useSendAgainCountdown", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts down once a second to zero, and restarts", () => {
    const { result } = renderHook(() => useSendAgainCountdown(2));
    expect(result.current.seconds).toBe(2);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.seconds).toBe(1);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.seconds).toBe(0);
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.seconds).toBe(0);
    act(() => result.current.restart(60));
    expect(result.current.seconds).toBe(60);
  });

  it("counts time that passed while no timer ran (an app in the background)", () => {
    let clock = 1_000_000;
    const now = () => clock;
    const { result } = renderHook(() => useSendAgainCountdown(60, now));
    expect(result.current.seconds).toBe(60);
    // Suspended in Mail for 55 seconds: no tick fired, then one does.
    clock += 55_000;
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.seconds).toBe(5);
  });
});
