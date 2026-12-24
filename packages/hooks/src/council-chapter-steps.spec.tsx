import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCouncilChapterSteps } from "./council-chapter-steps";
import { useAffiliationStepRunner } from "./council-joining";
import {
  inviteCandidateGroups,
  type InviteCandidate,
} from "./use-council-chapters";

const invite = vi.hoisted(() => vi.fn());
vi.mock("./use-council-chapters", async (original) => ({
  ...(await original<typeof import("./use-council-chapters")>()),
  useDecideCouncilChapter: () => ({ mutateAsync: vi.fn() }),
  useInviteChapter: () => ({ mutateAsync: invite, isPending: false }),
}));

/** The invited row lands under every member's, so the press says itself. */
describe("useCouncilChapterSteps: inviting", () => {
  const candidate = {
    chapter: { id: "chapter-9", name: "Delta Rho" },
    offered: true,
  } as InviteCandidate;
  beforeEach(() => {
    invite.mockReset().mockResolvedValue({});
  });

  it.each([
    [false, "Invite sent"],
    [true, "Invite saved"],
  ])("with the council held %s, says %s", async (held, line) => {
    const tell = vi.fn();
    const { result } = renderHook(() => useCouncilChapterSteps({ held, tell }));
    await act(async () => result.current.invite(candidate));
    expect(invite).toHaveBeenCalledWith("chapter-9");
    expect(tell.mock.calls).toEqual([[line]]);
  });

  it("says only the failure when it didn't go", async () => {
    invite.mockRejectedValue(new Error("x"));
    const tell = vi.fn();
    const { result } = renderHook(() =>
      useCouncilChapterSteps({ held: false, tell }),
    );
    await act(async () => result.current.invite(candidate));
    expect(tell).toHaveBeenCalledTimes(1);
    expect(tell).toHaveBeenCalledWith(expect.any(String), "failed");
  });
});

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
