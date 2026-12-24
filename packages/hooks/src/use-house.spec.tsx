/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useHouse, type House } from "./use-house";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const HOUSE: House = {
  classes: [{ id: "c1", name: "Fall 2026" }],
  members: [
    {
      id: "m1",
      user_id: "u1",
      display_name: "Jordan Reyes",
      first_name: "Jordan",
      last_name: "Reyes",
      avatar_url: null,
      pledge_class_id: "c1",
      fraternal_position: null,
      joined_at: "2026-11-30T00:00:00.000Z",
    },
  ],
  invited_pending: 3,
  viewer_member_id: "m1",
};

describe("useHouse", () => {
  it("reads the chapter's house", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({ data: HOUSE, error: undefined }),
    };
    const { result } = renderHook(() => useHouse(), {
      wrapper: createHookWrapper({
        client,
        queryClient: createTestQueryClient(),
        chapterId: "chapter-1",
        displayName: "HouseHookWrapper",
      }),
    });
    await waitFor(() => expect(result.current.data).toEqual(HOUSE));
    expect(client.GET).toHaveBeenCalledWith("/v1/house", {
      signal: expect.any(AbortSignal),
    });
  });
});
