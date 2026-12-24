// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const MEMBERS = [
  { user_id: "u1", display_name: "Cole Hartman", role_ids: ["member"] },
  { user_id: "u2", display_name: "Aaron Blake", role_ids: ["alumni"] },
  { user_id: "u3", display_name: "Ben Castillo", role_ids: ["officer"] },
];
vi.mock("./use-members", () => ({ useMembers: () => ({ data: MEMBERS }) }));

import { useEventInvitees } from "./use-event-invitees";

const invited = (event: Parameters<typeof useEventInvitees>[0]) =>
  renderHook(() => useEventInvitees(event)).result.current?.map(
    (member) => member.display_name,
  );

describe("useEventInvitees", () => {
  it("lists everyone by name for an event that leaves nobody out", () => {
    expect(invited({ others_invited: true })).toEqual([
      "Aaron Blake",
      "Ben Castillo",
      "Cole Hartman",
    ]);
  });

  it("leaves out a role the event only shows itself to, and members with no base role", () => {
    const everyone = { is_mandatory: true, others_invited: true };
    expect(invited({ ...everyone, unheld_role_ids: ["alumni"] })).toEqual([
      "Ben Castillo",
      "Cole Hartman",
    ]);
    expect(
      invited({
        ...everyone,
        no_base_role: "not_invited",
        base_role_ids: ["member", "alumni"],
      }),
    ).toEqual(["Aaron Blake", "Cole Hartman"]);
  });
});
