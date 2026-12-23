import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * The block-list plumbing is `@repo/hooks/use-thread-block-list`, tested
 * there. What web owns is the floor: the one `ChatProvider` publishes.
 */

const shared = vi.hoisted(() => vi.fn(() => "the thread"));
vi.mock("@repo/hooks/use-thread-block-list", () => ({
  useThreadBlockList: shared,
}));

import {
  CachedBlockFloorContext,
  useThreadBlockList,
} from "./use-thread-block-list";

describe("useThreadBlockList (web)", () => {
  it("runs over the floor ChatProvider publishes, and none outside it", () => {
    const floor = new Set(["u1"]);
    const { result } = renderHook(() => useThreadBlockList([], "me"), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <CachedBlockFloorContext.Provider value={floor}>
          {children}
        </CachedBlockFloorContext.Provider>
      ),
    });
    expect(shared).toHaveBeenLastCalledWith([], "me", floor);
    expect(result.current).toBe("the thread");

    renderHook(() => useThreadBlockList([], "me"));
    expect(shared).toHaveBeenLastCalledWith([], "me", null);
  });
});
