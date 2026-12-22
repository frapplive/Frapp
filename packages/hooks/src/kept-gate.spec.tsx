// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accessHoldFor, endAccessHold } from "./access-hold";
import type { AppGateVerdict } from "./app-gate";
import { KEPT_RETRY_MS, useKeptGate } from "./kept-gate";

const copy = { keepOpen: vi.fn(), forget: vi.fn() };
const toasts = { errorToast: vi.fn(() => 7), dismissToast: vi.fn() };
const retry = vi.fn();

type Ask = {
  verdict: AppGateVerdict;
  mayDraw?: boolean;
  previewingRole?: boolean;
  lost?: boolean;
};
const gate = (first: Ask) =>
  renderHook(
    ({ verdict, mayDraw = true, previewingRole = false, lost = false }: Ask) =>
      useKeptGate({
        verdict,
        mayDraw,
        previewingRole,
        lost,
        copy,
        retry,
        toasts,
      }),
    { initialProps: first },
  );
const held = () => accessHoldFor("/v1/channels");

/** Drawing from the saved copy while the check is out (#8691), both apps. */
describe("useKeptGate", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
    endAccessHold(true);
  });

  it("keeps the app up when the check fails, says so, and asks again by itself", () => {
    const { result, rerender } = gate({ verdict: "hold" });
    expect(result.current).toBe(true);
    rerender({ verdict: "failed" });
    expect(result.current).toBe(true);
    expect(held()).not.toBeNull();
    expect(copy.keepOpen).not.toHaveBeenCalled();
    expect(toasts.errorToast).toHaveBeenCalledTimes(1);
    expect(toasts.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Frapp didn't load" }),
    );
    vi.advanceTimersByTime(KEPT_RETRY_MS);
    expect(retry).toHaveBeenCalledTimes(1);

    rerender({ verdict: "open" });
    expect(result.current).toBe(false);
    expect(held()).toBeNull();
    expect(toasts.dismissToast).toHaveBeenCalledWith(7);
    vi.advanceTimersByTime(KEPT_RETRY_MS * 3);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("never starts drawing over a check that has failed", () => {
    const { result, rerender } = gate({ verdict: "failed", mayDraw: false });
    rerender({ verdict: "failed", mayDraw: true });
    expect(result.current).toBe(false);
    expect(toasts.errorToast).not.toHaveBeenCalled();
  });

  it("stops, and refuses what waited, when the open chapter moves to one with nothing kept", async () => {
    const { result, rerender } = gate({ verdict: "hold" });
    const write = held();
    rerender({ verdict: "hold", mayDraw: false });
    expect(result.current).toBe(false);
    expect(held()).toBeNull();
    // Asked for the chapter that was on screen: sent now it would go out
    // under the new one.
    await expect(write).rejects.toMatchObject({ name: "AbortError" });

    // The new chapter's own copy, once read, draws under a hold of its own.
    rerender({ verdict: "hold", mayDraw: true });
    expect(result.current).toBe(true);
    expect(held()).not.toBeNull();
  });

  it("neither draws for an officer viewing as a role nor records their answer", () => {
    const { result, rerender } = gate({
      verdict: "hold",
      previewingRole: true,
    });
    expect(result.current).toBe(false);
    rerender({ verdict: "no-access", previewingRole: true });
    expect(copy.keepOpen).not.toHaveBeenCalled();
  });

  it("deletes the copy once for a member who has lost the chapter", () => {
    const { result, rerender } = gate({ verdict: "hold" });
    rerender({ verdict: "hold", lost: true });
    expect(result.current).toBe(false);
    rerender({ verdict: "no-access", lost: true });
    expect(copy.forget).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["open", true],
    ["terms", false],
    ["no-access", false],
  ] as const)("records %s for the next visit", (verdict, open) => {
    gate({ verdict });
    expect(copy.keepOpen).toHaveBeenLastCalledWith(open);
  });
});
