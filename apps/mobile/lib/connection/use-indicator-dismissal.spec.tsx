/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  INDICATOR_REAPPEAR_AFTER_MS,
  useIndicatorDismissal,
} from "./use-indicator-dismissal";

/**
 * The phone's dismissal rule for the connection pill, which today's pill and
 * the new tree's both read (`spec/ui/resilience/connection-state.md`
 * § One indicator).
 */
describe("useIndicatorDismissal", () => {
  let tree: ReactTestRenderer | undefined;
  let seen: ReturnType<typeof useIndicatorDismissal>;
  function Probe({ said }: { said: string | null }) {
    seen = useIndicatorDismissal(said);
    return null;
  }
  const draw = (said: string | null) =>
    act(() => {
      if (tree) tree.update(<Probe said={said} />);
      else tree = create(<Probe said={said} />);
    });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  it("is not dismissed until dismissed", () => {
    draw("You're offline.");
    expect(seen.dismissed).toBe(false);
    act(() => seen.dismiss());
    expect(seen.dismissed).toBe(true);
  });

  it("returns after 30 seconds with nothing changed", () => {
    expect(INDICATOR_REAPPEAR_AFTER_MS).toBe(30_000);
    draw("You're offline.");
    act(() => seen.dismiss());
    act(() => vi.advanceTimersByTime(INDICATOR_REAPPEAR_AFTER_MS - 1));
    expect(seen.dismissed).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(seen.dismissed).toBe(false);
  });

  it("returns at once when there is something new to say", () => {
    draw("You're offline.");
    act(() => seen.dismiss());
    draw("Slow connection.");
    expect(seen.dismissed).toBe(false);
  });

  it("is spent once the pill says anything else, so a return shows at once", () => {
    draw("You're offline.");
    act(() => seen.dismiss());
    // Recovered, then offline again a moment later.
    draw(null);
    draw("You're offline.");
    expect(seen.dismissed).toBe(false);
    // And offline, slow, offline again.
    act(() => seen.dismiss());
    draw("Slow connection.");
    draw("You're offline.");
    expect(seen.dismissed).toBe(false);
  });

  it("has nothing to dismiss while there is nothing to say", () => {
    draw(null);
    act(() => seen.dismiss());
    expect(seen.dismissed).toBe(false);
  });
});
