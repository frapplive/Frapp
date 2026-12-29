import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * The open thread is `@repo/hooks/use-message-thread`, tested there. What this
 * app owns is the client it hands it: without one every reply opens without
 * the reactions it already has (#4297), and a new one each render would remake
 * the callbacks that hold it.
 */

const shared = vi.hoisted(() => vi.fn(() => ({ messages: [] })));
vi.mock("@repo/hooks/use-message-thread", () => ({ useMessageThread: shared }));
vi.mock("@/lib/realtime/supabase-realtime", () => ({
  getRealtimeClient: () => ({ from: () => undefined }),
}));

import { useMessageThread } from "./use-message-thread";

describe("useMessageThread", () => {
  it("opens the thread with this app's client, the same one each render", () => {
    const { rerender } = renderHook(() =>
      useMessageThread("c1", "root", "me", false),
    );
    rerender();
    const calls = shared.mock.calls as unknown as unknown[][];
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual([
      "c1",
      "root",
      "me",
      { from: expect.any(Function) },
      false,
    ]);
    expect(calls[1]![3]).toBe(calls[0]![3]);
  });
});
