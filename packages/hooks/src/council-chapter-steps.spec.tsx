import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAffiliationStepRunner } from "./council-chapter-steps";
import {
  inviteCandidateGroups,
  type InviteCandidate,
} from "./use-council-chapters";

/** The affiliation pages' one step runner and Invite a chapter's search (#8307). */
describe("useAffiliationStepRunner", () => {
  it("clears only the row whose step settled, and refuses a second press on a busy row", async () => {
    const settles: Record<string, () => void> = {};
    const step = (key: string) => () =>
      new Promise<void>((resolve) => (settles[key] = resolve));
    const say = vi.fn();
    const { result } = renderHook(() => useAffiliationStepRunner(say));

    let a!: Promise<void>;
    let b!: Promise<void>;
    act(() => {
      a = result.current.run("a", step("a"), "failed");
      b = result.current.run("b", step("b"), "failed");
    });
    const again = vi.fn(() => Promise.resolve());
    await act(() => result.current.run("b", again, "failed"));
    expect(again).not.toHaveBeenCalled();

    await act(async () => {
      settles.a!();
      await a;
    });
    expect(result.current.isBusy("a")).toBe(false);
    expect(result.current.isBusy("b")).toBe(true);

    await act(async () => {
      settles.b!();
      await b;
    });
    expect(result.current.isBusy("b")).toBe(false);
    expect(say).not.toHaveBeenCalled();
  });

  it("says a failed step in the fallback's words", async () => {
    const say = vi.fn();
    const { result } = renderHook(() => useAffiliationStepRunner(say));
    await act(() =>
      result.current.run(
        "a",
        () => Promise.reject(new Error("x")),
        "Couldn't.",
      ),
    );
    expect(say).toHaveBeenCalledTimes(1);
    expect(result.current.isBusy("a")).toBe(false);
  });
});

describe("inviteCandidateGroups", () => {
  const candidate = (
    name: string,
    offered: boolean,
    org_archetype = "ifc",
  ): InviteCandidate => ({
    chapter: {
      id: name,
      name,
      org_archetype,
      university: "Rensselaer Polytechnic Institute",
      mark_text: null,
    },
    offered,
  });

  it("finds a chapter by its name or its listing line, suggested ones first", () => {
    const items = [
      candidate("Delta Rho", false, "npc"),
      candidate("Alpha Kappa", true),
    ];
    expect(
      inviteCandidateGroups(items, "").map((group) => [
        group.heading,
        group.items.map((item) => item.chapter.name),
      ]),
    ).toEqual([
      ["Suggested", ["Alpha Kappa"]],
      ["Other chapters at your school", ["Delta Rho"]],
    ]);
    expect(
      inviteCandidateGroups(items, "Rensselaer").flatMap((group) =>
        group.items.map((item) => item.chapter.name),
      ),
    ).toEqual(["Alpha Kappa", "Delta Rho"]);
    expect(inviteCandidateGroups(items, "delta")[0]!.items).toHaveLength(1);
  });
});
