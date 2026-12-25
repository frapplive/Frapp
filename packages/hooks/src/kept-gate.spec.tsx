// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accessHold, accessHoldFor, endAccessHold } from "./access-hold";
import type { AppGateVerdict } from "./app-gate";
import { GATE_RETRY_MS, useKeptGate } from "./kept-gate";

const copy = { keepOpen: vi.fn(), forget: vi.fn() };
const toasts = { errorToast: vi.fn(() => 7), dismissToast: vi.fn() };
const retry = vi.fn();

type Ask = {
  verdict: AppGateVerdict;
  mayDraw?: boolean;
  previewingRole?: boolean;
  lost?: boolean;
  error?: unknown;
};
/** A request that got no answer: asking again may help. */
const DOWN = { statusCode: 503, message: "down" };
const gate = (first: Ask) =>
  renderHook(
    ({
      verdict,
      mayDraw = true,
      previewingRole = false,
      lost = false,
      error = DOWN,
    }: Ask) =>
      useKeptGate({
        verdict,
        mayDraw,
        previewingRole,
        lost,
        copy,
        error: verdict === "failed" ? error : undefined,
        retry,
        toasts,
      }),
    { initialProps: first },
  );
const held = () => accessHold();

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
    expect(result.current.drawn).toBe(true);
    rerender({ verdict: "failed" });
    expect(result.current.drawn).toBe(true);
    expect(held()).not.toBeNull();
    expect(copy.keepOpen).not.toHaveBeenCalled();
    expect(toasts.errorToast).toHaveBeenCalledTimes(1);
    expect(toasts.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Frapp didn't load" }),
    );
    vi.advanceTimersByTime(GATE_RETRY_MS);
    expect(retry).toHaveBeenCalledTimes(1);

    rerender({ verdict: "open" });
    expect(result.current.drawn).toBe(false);
    expect(held()).toBeNull();
    expect(toasts.dismissToast).toHaveBeenCalledWith(7);
    vi.advanceTimersByTime(GATE_RETRY_MS * 3);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  // On a bad network the device never goes offline, so nothing else asks.
  it("asks again by itself with nothing drawn, and holds the failure up meanwhile", () => {
    const { result, rerender } = gate({ verdict: "hold", mayDraw: false });
    expect(result.current.failure).toBeNull();
    rerender({ verdict: "failed", mayDraw: false });
    expect(result.current.failure).toEqual({ error: DOWN });
    expect(toasts.errorToast).not.toHaveBeenCalled();
    vi.advanceTimersByTime(GATE_RETRY_MS);
    expect(retry).toHaveBeenCalledTimes(1);

    // Asked again: the card stays until there is an answer.
    rerender({ verdict: "hold", mayDraw: false });
    expect(result.current.failure).toEqual({ error: DOWN });
    rerender({ verdict: "open", mayDraw: false });
    expect(result.current.failure).toBeNull();
    vi.advanceTimersByTime(GATE_RETRY_MS * 3);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("doesn't ask again by itself what was refused", () => {
    const error = { statusCode: 403, message: "no" };
    const { result } = gate({ verdict: "failed", mayDraw: false, error });
    expect(result.current.failure).toEqual({ error });
    vi.advanceTimersByTime(GATE_RETRY_MS * 3);
    expect(retry).not.toHaveBeenCalled();
  });

  it("never starts drawing over a check that has failed", () => {
    const { result, rerender } = gate({ verdict: "failed", mayDraw: false });
    rerender({ verdict: "failed", mayDraw: true });
    expect(result.current.drawn).toBe(false);
    expect(toasts.errorToast).not.toHaveBeenCalled();
  });

  it("stops, and refuses what waited, when the open chapter moves to one with nothing kept", async () => {
    const { result, rerender } = gate({ verdict: "hold" });
    const write = held();
    rerender({ verdict: "hold", mayDraw: false });
    expect(result.current.drawn).toBe(false);
    expect(held()).toBeNull();
    // Asked for the chapter that was on screen: sent now it would go out
    // under the new one.
    await expect(write).rejects.toMatchObject({ name: "AbortError" });

    // The new chapter's own copy, once read, draws under a hold of its own.
    rerender({ verdict: "hold", mayDraw: true });
    expect(result.current.drawn).toBe(true);
    expect(held()).not.toBeNull();
  });

  // The chat a tapped notification opens is sent before the check answers
  // (#8982), so its answer waits even where no copy is drawn.
  it.each([
    ["open", true],
    ["no-access", false],
    ["no-chapter", false],
  ] as const)(
    "holds a tapped chat's answer with nothing drawn, and hands it over only when it opens: %s",
    async (verdict, opens) => {
      const { rerender } = gate({ verdict: "hold", mayDraw: false });
      const answer = accessHoldFor("/v1/channels/{id}/open")!.answer();
      expect(answer).not.toBeNull();
      expect(held()).toBeNull();
      // A check that failed hasn't answered.
      rerender({ verdict: "failed", mayDraw: false });
      rerender({ verdict: "hold", mayDraw: false });
      rerender({ verdict, mayDraw: false });
      if (opens) await expect(answer).resolves.toBeUndefined();
      else await expect(answer).rejects.toMatchObject({ name: "AbortError" });
      expect(accessHoldFor("/v1/channels/{id}/open")!.answer()).toBeNull();
    },
  );

  it("neither draws for an officer viewing as a role nor records their answer", () => {
    const { result, rerender } = gate({
      verdict: "hold",
      previewingRole: true,
    });
    expect(result.current.drawn).toBe(false);
    rerender({ verdict: "no-access", previewingRole: true });
    expect(copy.keepOpen).not.toHaveBeenCalled();
  });

  it("deletes the copy once for a member who has lost the chapter", () => {
    const { result, rerender } = gate({ verdict: "hold" });
    rerender({ verdict: "hold", lost: true });
    expect(result.current.drawn).toBe(false);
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
