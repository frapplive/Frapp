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

  it("orders each floor as the Directory does: place, then last name, never a blank name first", () => {
    const member = (id: string, extra: Partial<House["members"][number]>) => ({
      ...HOUSE.members[0]!,
      id,
      user_id: `u-${id}`,
      ...extra,
    });
    const input = houseInputFrom({
      ...HOUSE,
      members: [
        member("zane", {
          first_name: "Zed",
          last_name: "Zane",
          display_name: "Zed Zane",
        }),
        member("blank", {
          first_name: null,
          last_name: null,
          display_name: "",
        }),
        member("placed", {
          last_name: "Young",
          display_name: "Ty Young",
          fraternal_position: 1,
        }),
        member("abbot", {
          first_name: "Abe",
          last_name: "Abbot",
          display_name: "Abe Abbot",
        }),
      ],
    });
    const order = input.residents.map((resident) => resident.id);
    expect(order.slice(0, 2)).toEqual(["placed", "abbot"]);
    expect(order.indexOf("blank")).toBeGreaterThan(order.indexOf("abbot"));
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
