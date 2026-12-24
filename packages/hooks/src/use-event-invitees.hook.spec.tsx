import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { attendanceFieldsOf } from "@repo/validation";

const roster = vi.hoisted(() => ({
  data: [
    { user_id: "u1", display_name: "Sam Lee", role_ids: ["act"] },
    { user_id: "u2", display_name: "Alex Kim", role_ids: ["act"] },
    { user_id: "u3", display_name: "Jo Park", role_ids: ["alum"] },
    { user_id: "u4", display_name: "Kit Moss", role_ids: [] },
  ],
}));
vi.mock("./use-members", () => ({ useMembers: () => roster }));

import { useEventInvitees } from "./use-event-invitees";

/** The page's list and headcount, by the event's whole rule (#8816). */
describe("useEventInvitees", () => {
  const invited = (event: Record<string, unknown>) =>
    renderHook(() =>
      useEventInvitees(attendanceFieldsOf({ others_invited: true, ...event })),
    ).result.current?.map((member) => member.display_name);

  it("leaves out members with no base role where the event does", () => {
    expect(
      invited({
        excluded_role_ids: ["alum"],
        no_base_role: "not_invited",
        base_role_ids: ["act", "alum"],
      }),
    ).toEqual(["Alex Kim", "Sam Lee"]);
    expect(
      invited({ excluded_role_ids: ["alum"], base_role_ids: ["act", "alum"] }),
    ).toEqual(["Alex Kim", "Kit Moss", "Sam Lee"]);
  });

  it("doesn't count whom it only shows itself to", () => {
    expect(invited({ unheld_role_ids: ["alum"] })).toEqual([
      "Alex Kim",
      "Kit Moss",
      "Sam Lee",
    ]);
  });

  it("keeps one list while the event stays the same", () => {
    const { result, rerender } = renderHook(() =>
      useEventInvitees(attendanceFieldsOf({ others_invited: true })),
    );
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
