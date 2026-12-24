/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * The Mandatory chip is the viewer's own answer under attendance by role
 * (`spec/behavior/events.md` § Event Creation), not the event's raw
 * `is_mandatory`.
 */

let roleIds: string[] = [];
vi.mock("./use-frapp-client", () => ({
  useActiveChapterId: () => "chapter-1",
  useFrappClient: () => ({}),
}));
vi.mock("./use-chapters", () => ({
  useListChapters: () => ({
    data: [
      { chapter_id: "chapter-0", role_ids: ["officer"] },
      { chapter_id: "chapter-1", role_ids: roleIds },
    ],
  }),
}));

vi.mock("./use-user", () => ({ useViewerUserId: () => "viewer-1" }));

import {
  useAttendanceOfViewer,
  useRequiredOfViewer,
} from "./use-event-excuses";

const requiredOf = (ids: string[]) => {
  roleIds = ids;
  return renderHook(() => useRequiredOfViewer()).result.current;
};
const invitedOf = (ids: string[]) => {
  roleIds = ids;
  return renderHook(() => useAttendanceOfViewer()).result.current.invited;
};

describe("useRequiredOfViewer", () => {
  const officersRequired = {
    is_mandatory: false,
    required_role_ids: ["officer"],
    others_invited: true,
  };

  it("reads the viewer's own pick before their roles (#6304)", () => {
    expect(
      requiredOf(["member"])({
        ...officersRequired,
        required_user_ids: ["viewer-1"],
      }),
    ).toBe(true);
    expect(
      requiredOf(["officer"])({
        ...officersRequired,
        optional_user_ids: ["viewer-1"],
      }),
    ).toBe(false);
  });

  it("marks an event required of the viewer's role", () => {
    expect(requiredOf(["officer"])(officersRequired)).toBe(true);
  });

  it("leaves it optional for everyone else, and reads the active chapter only", () => {
    // The viewer is an officer in another chapter, not this one.
    expect(requiredOf(["member"])(officersRequired)).toBe(false);
  });

  it("lets a role excuse the viewer from a default of required", () => {
    const event = {
      is_mandatory: true,
      optional_role_ids: ["alumni"],
      others_invited: true,
    };
    expect(requiredOf(["alumni"])(event)).toBe(false);
    expect(requiredOf(["member"])(event)).toBe(true);
  });

  // An event made before the Events switches (#8816) shows itself to alumni
  // and asks them nothing.
  it("asks a role the event doesn't hold for nothing, unless it names them", () => {
    const older = {
      is_mandatory: true,
      others_invited: true,
      unheld_role_ids: ["alumni"],
    };
    expect(requiredOf(["alumni"])(older)).toBe(false);
    expect(invitedOf(["alumni"])(older)).toBe(false);
    expect(requiredOf(["member"])(older)).toBe(true);
    const named = { ...older, required_role_ids: ["alumni"] };
    expect(requiredOf(["alumni"])(named)).toBe(true);
    expect(invitedOf(["alumni"])(named)).toBe(true);
  });

  // An event for everyone made since: whom the switches left out are listed on
  // it, whatever the role is called.
  it("asks nothing of a role or a missing base role the event leaves out", () => {
    const everyone = {
      is_mandatory: true,
      others_invited: true,
      excluded_role_ids: ["alumni", "advisor"],
      no_base_role: "not_invited",
      base_role_ids: ["member", "alumni"],
    };
    expect(requiredOf(["member"])(everyone)).toBe(true);
    expect(invitedOf(["advisor", "member"])(everyone)).toBe(false);
    expect(requiredOf(["advisor", "member"])(everyone)).toBe(false);
    expect(invitedOf(["officer"])(everyone)).toBe(false);
    expect(
      invitedOf(["officer"])({ ...everyone, no_base_role: "optional" }),
    ).toBe(true);
    expect(
      requiredOf(["advisor"])({ ...everyone, required_user_ids: ["viewer-1"] }),
    ).toBe(true);
  });
});
