/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { houseInputFrom, useHouse, type House } from "./use-house";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const HOUSE: House = {
  classes: [{ id: "c1", name: "Fall 2026" }],
  members: [
    {
      id: "m1",
      user_id: "u1",
      display_name: "Jordan Reyes",
      avatar_url: null,
      pledge_class_id: "c1",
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

describe("houseInputFrom", () => {
  it("hands the layout every member, the invites and the viewer's own room", () => {
    expect(
      houseInputFrom(HOUSE, { seenAt: "2026-11-01T00:00:00.000Z" }),
    ).toEqual({
      classes: HOUSE.classes,
      residents: [
        {
          id: "m1",
          userId: "u1",
          name: "Jordan Reyes",
          photo: null,
          classId: "c1",
          joinedAt: "2026-11-30T00:00:00.000Z",
        },
      ],
      invitedPending: 3,
      viewer: { memberId: "m1" },
      seenAt: "2026-11-01T00:00:00.000Z",
    });
  });

  it("takes a viewer the caller names, such as a seat kept for an invite", () => {
    const input = houseInputFrom(
      { ...HOUSE, viewer_member_id: null },
      { viewer: { seatClassId: "c1" } },
    );
    expect(input.viewer).toEqual({ seatClassId: "c1" });
    expect(
      houseInputFrom({ ...HOUSE, viewer_member_id: null }).viewer,
    ).toBeNull();
  });
});
