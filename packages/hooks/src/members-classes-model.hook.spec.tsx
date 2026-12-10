import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PLEDGE_CLASS_ASSIGNMENTS_MAX } from "@repo/validation";
import { MEMBERS_PAGE_WORDS } from "./members-settings";
import { usePledgeClassMembers } from "./members-classes-model";
import type { ClassMember } from "./pledge-class-editor";
import type { PledgeClass } from "./use-pledge-classes";

/**
 * A class's members: a change bigger than the API takes in one write is
 * refused with a toast and never sent.
 */
const pledgeClass = { id: "c1", name: "Alpha" } as PledgeClass;

/** `count` members of the class, none numbered yet. */
function members(count: number): ClassMember[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `m${index}`,
    display_name: `Member ${index}`,
    pledge_class_id: "c1",
    order_number: null,
  }));
}

function render(roster: ClassMember[]) {
  const assign = {
    mutateAsync: vi.fn(() => Promise.resolve()),
    isPending: false,
  };
  const say = vi.fn();
  const { result } = renderHook(() =>
    usePledgeClassMembers({
      pledgeClass,
      classes: [pledgeClass],
      members: roster,
      assign,
      refuseOffline: () => false,
      say,
    }),
  );
  return { result, assign, say };
}

describe("usePledgeClassMembers", () => {
  it("sends a drag that numbers the class", async () => {
    const { result, assign, say } = render(members(2));
    await act(async () => result.current.move(0, 1));
    expect(assign.mutateAsync).toHaveBeenCalledTimes(1);
    expect(say).not.toHaveBeenCalled();
  });

  it("refuses a change of more assignments than one write takes", () => {
    // A drag numbers every member, so each one is a change.
    const { result, assign, say } = render(
      members(PLEDGE_CLASS_ASSIGNMENTS_MAX + 1),
    );
    act(() => result.current.move(0, 1));
    expect(assign.mutateAsync).not.toHaveBeenCalled();
    expect(say).toHaveBeenCalledWith(
      MEMBERS_PAGE_WORDS.tooManyChanges(PLEDGE_CLASS_ASSIGNMENTS_MAX),
    );
  });
});
