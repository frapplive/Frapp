import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SIGN_IN_WORDS,
  countdownClock,
  isApplePrivateRelay,
  maskEmail,
  signInStepWords,
  useSendAgainCountdown,
} from "./sign-in";

describe("maskEmail", () => {
  it("keeps the first letter and the domain, as N-PhoneStates draws it", () => {
    expect(maskEmail("jordan@state.edu")).toBe("j•••@state.edu");
    expect(maskEmail("  j@state.edu ")).toBe("j•••@state.edu");
  });

  it("shows anything that isn't an address as given", () => {
    expect(maskEmail("jordan")).toBe("jordan");
    expect(maskEmail("@state.edu")).toBe("@state.edu");
  });
});

describe("signInStepWords", () => {
  it("asks one thing on each step, and says who a code went to", () => {
    expect(signInStepWords({ kind: "email" })).toEqual({
      title: "What's your email?",
      line: null,
    });
    expect(signInStepWords({ kind: "password" })).toEqual({
      title: "Sign in with your password.",
      line: null,
    });
    expect(
      signInStepWords({
        kind: "code",
        email: "jordan@state.edu",
        confirm: false,
      }),
    ).toEqual({
      title: "Check your email.",
      line: "We sent a 6-digit code to j•••@state.edu",
    });
  });

  it("asks an unconfirmed password account to confirm its address", () => {
    const words = signInStepWords({
      kind: "code",
      email: "jordan@state.edu",
      confirm: true,
    });
    expect(words.title).toBe(SIGN_IN_WORDS.confirmTitle);
    expect(words.line).toContain("j•••@state.edu");
  });
});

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
    expect(SIGN_IN_WORDS.sendAgainIn(42)).toBe("Send again in 0:42");
  });

  it("names the code's length and the masked address", () => {
    expect(SIGN_IN_WORDS.codeLine("j•••@state.edu")).toBe(
      "We sent a 6-digit code to j•••@state.edu",
    );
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
