/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { holdBlockFloor } from "@/lib/launch/kept-block-floor";

/**
 * The block-list plumbing is `@repo/hooks/use-thread-block-list`, tested
 * there. What the phone owns is the floor: the one kept from its last launch.
 */

const shared = vi.hoisted(() => vi.fn(() => "the thread"));
vi.mock("@repo/hooks/use-thread-block-list", () => ({
  useThreadBlockList: shared,
}));

import { useThreadBlockList } from "./use-thread-block-list";

describe("useThreadBlockList (phone)", () => {
  it("runs over the floor kept from the last launch, and follows it", () => {
    const { result } = renderHook(() => useThreadBlockList([], "me"));
    expect(shared).toHaveBeenLastCalledWith([], "me", new Set());
    expect(result.current).toBe("the thread");

    act(() => holdBlockFloor(["u1"]));
    expect(shared).toHaveBeenLastCalledWith([], "me", new Set(["u1"]));
    act(() => holdBlockFloor(null));
    expect(shared).toHaveBeenLastCalledWith([], "me", new Set());
  });
});
