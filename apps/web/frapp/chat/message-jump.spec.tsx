import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeRow } from "@repo/chat-core/types";
import { useMessageJump } from "./message-jump";

/**
 * Web's half of the shared jump (`@repo/hooks/message-jump`, whose spec has
 * the cases): the one-shot `&message=` comes off the address once the jump
 * lands, if it is still the one named there.
 */
const address = vi.hoisted(() => ({ consumed: [] as [string, string][] }));
vi.mock("../shell/use-address", () => {
  const moves = {
    consume: (name: string, value: string) =>
      address.consumed.push([name, value]),
  };
  return { useAddress: () => moves };
});

afterEach(cleanup);

describe("useMessageJump on web", () => {
  it("takes the address's message mark off once the jump lands", () => {
    const messages = ["m1", "m2"].map((id) =>
      normalizeRow({
        id,
        channel_id: "c1",
        sender_id: "u2",
        content: id,
        created_at: "2026-11-28T19:02:00Z",
      } as Parameters<typeof normalizeRow>[0]),
    );
    const { result } = renderHook(() =>
      useMessageJump({
        named: "m2",
        ready: true,
        messages,
        drawnIds: new Set(["m1", "m2"]),
        isLoading: false,
        isReadingNewest: false,
        loadError: false,
        hasOlder: true,
        isLoadingOlder: false,
        olderError: false,
        loadOlder: vi.fn(async () => "loaded"),
        loadNewer: vi.fn(async () => 0),
      }),
    );
    expect(result.current.landing?.id).toBe("m2");
    expect(address.consumed).toEqual([["message", "m2"]]);
  });
});
