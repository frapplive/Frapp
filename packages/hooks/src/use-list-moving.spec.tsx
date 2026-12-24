import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIST_RESTS_AFTER_MS, useListMoving } from "./use-list-moving";

describe("useListMoving (#9021)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const list = () =>
    renderHook(({ id }) => useListMoving(id), { initialProps: { id: "c1" } });
  const after = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it("is at rest until the list moves, and again once it has been still", () => {
    const { result } = list();
    expect(result.current.moving).toBe(false);
    act(() => result.current.moved());
    after(LIST_RESTS_AFTER_MS - 1);
    act(() => result.current.moved());
    after(LIST_RESTS_AFTER_MS - 1);
    expect(result.current.moving).toBe(true);
    after(1);
    expect(result.current.moving).toBe(false);
  });

  it("is at rest in the next list, whatever the last one was doing", () => {
    const { result, rerender } = list();
    act(() => result.current.moved());
    rerender({ id: "c2" });
    expect(result.current.moving).toBe(false);
  });
});
