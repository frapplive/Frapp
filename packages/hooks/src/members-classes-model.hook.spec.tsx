import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CLASS_MENTION_COPY } from "@repo/validation";
import { usePledgeClassMentions } from "./members-classes-model";
import type { ClassMember } from "./pledge-class-roster";

/**
 * The Pledge class page's rows: each class's count once the roster is read,
 * its @mention group, and a failed flip said in a toast.
 */
const groups = [
  {
    id: "g1",
    kind: "pledge_class",
    member_ids: ["u1"],
    pledge_class_id: "c1",
    mentionable: false,
  },
];

function render(
  members: ClassMember[] | undefined,
  mutateAsync = vi.fn(() => Promise.resolve()),
) {
  const say = vi.fn();
  const { result } = renderHook(() =>
    usePledgeClassMentions({
      members,
      groups,
      setMentionable: { mutateAsync, isPending: false },
      say,
    }),
  );
  return { result, mutateAsync, say };
}

describe("usePledgeClassMentions", () => {
  it("counts a class's members once the roster is read", () => {
    const member = {
      id: "m1",
      display_name: "Ben",
      pledge_class_id: "c1",
      order_number: 1,
    } as ClassMember;
    expect(render(undefined).result.current.countLabel("c1")).toBeUndefined();
    expect(render([member]).result.current.countLabel("c1")).toMatch(/1/);
  });

  it("finds the class's group, and none for a class without one", () => {
    const { result } = render([]);
    expect(result.current.mentionOf("c1")?.id).toBe("g1");
    expect(result.current.mentionOf("c2")).toBeUndefined();
  });

  it("saves a flip, and says so when it fails", async () => {
    const failing = vi.fn(() => Promise.reject(new Error("no")));
    const { result, say } = render([], failing);
    await act(async () => result.current.setMention("g1", true));
    expect(failing).toHaveBeenCalledWith({ id: "g1", mentionable: true });
    expect(say).toHaveBeenCalledWith(
      `${CLASS_MENTION_COPY.saveFailed}.`,
      "failed",
    );
  });
});
