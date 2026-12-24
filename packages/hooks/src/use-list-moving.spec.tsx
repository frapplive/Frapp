import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIST_RESTS_AFTER_MS, useListMoving } from "./use-list-moving";

describe("useListMoving (#9021)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function list() {
    const { result, rerender } = renderHook(({ id }) => useListMoving(id), {
      initialProps: { id: "c1" },
    });
    return {
      moving: () => result.current.moving,
      call: (name: "take" | "letGo" | "moved") =>
        act(() => result.current[name]()),
      after: (ms: number) => act(() => vi.advanceTimersByTime(ms)),
      show: (id: string) => rerender({ id }),
    };
  }

  it("is at rest while the list moves by itself", () => {
    const { moving, call } = list();
    call("moved");
    expect(moving()).toBe(false);
  });

  it("moves from the reader's hand through the glide after it, then rests", () => {
    const { moving, call, after } = list();
    call("take");
    expect(moving()).toBe(false);
    call("moved");
    call("letGo");
    for (let glide = 0; glide < 3; glide += 1) {
      after(LIST_RESTS_AFTER_MS - 1);
      call("moved");
    }
    expect(moving()).toBe(true);
    after(LIST_RESTS_AFTER_MS);
    expect(moving()).toBe(false);
    // The next message to land moves the list, not the reader.
    call("moved");
    expect(moving()).toBe(false);
  });

  it("rests under a finger that stops, and moves again with it", () => {
    const { moving, call, after } = list();
    call("take");
    call("moved");
    after(LIST_RESTS_AFTER_MS);
    expect(moving()).toBe(false);
    call("moved");
    expect(moving()).toBe(true);
  });

  it("is at rest in the next list, and back in the first", () => {
    const { moving, call, show } = list();
    call("take");
    call("moved");
    show("c2");
    expect(moving()).toBe(false);
    call("moved");
    expect(moving()).toBe(false);
    show("c1");
    expect(moving()).toBe(false);
  });
});
