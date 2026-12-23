import { describe, expect, it } from "vitest";
import { rushAppliedTags } from "./rush-pipeline";
import { rushCandidateFixture, rushStageFixture } from "./rush-fixtures";
import type { RushStage } from "./use-rush-pipeline";
import { rushStageTabs } from "./rush-entry";

/**
 * The stage board's chips (#5924): the board's columns, one stage at a
 * time, with every Closed stage folded into one chip.
 */

function stage(
  key: string,
  category: RushStage["category"],
  position: number,
  hidden = false,
): RushStage {
  return rushStageFixture(key, key.toUpperCase(), category, position, {
    hidden,
  });
}

function candidate(id: string, stageKey: string, day: number) {
  return rushCandidateFixture({
    id,
    display_name: id,
    stage: stageKey,
    created_by_name: "U",
    created_at: `2026-11-${String(day).padStart(2, "0")}T00:00:00.000Z`,
  });
}

// Out of order on purpose: the chips follow category, then position.
const STAGES = [
  stage("passed", "closed", 0),
  stage("met", "met", 0),
  stage("new", "new", 0),
  stage("old-met", "met", 1, true),
  stage("empty-hidden", "engaged", 0, true),
  stage("withdrew", "closed", 1),
];

describe("rushStageTabs", () => {
  it("draws each visible stage in order, then one Closed chip holding every Closed stage", () => {
    const tabs = rushStageTabs(STAGES, [
      candidate("a", "passed", 1),
      candidate("b", "withdrew", 2),
      candidate("c", "new", 3),
    ]);
    expect(tabs.map((tab) => tab.id)).toEqual(["new", "met", "closed"]);
    const closed = tabs.at(-1)!;
    expect(closed).toMatchObject({ label: "Closed", closed: true });
    // Newest first.
    expect(closed.candidates.map((c) => c.id)).toEqual(["b", "a"]);
  });

  it("keeps a hidden stage that still holds prospects, so nobody goes missing", () => {
    const tabs = rushStageTabs(STAGES, [candidate("a", "old-met", 1)]);
    expect(tabs.map((tab) => tab.id)).toEqual([
      "new",
      "met",
      "old-met",
      "closed",
    ]);
  });

  it("gives everyone with a bid, and everyone who joined, a chip of their own", () => {
    const tabs = rushStageTabs(STAGES, [
      { ...candidate("a", "met", 1), bid_state: "extended" },
      { ...candidate("b", "passed", 2), bid_state: "accepted" },
      candidate("c", "passed", 3),
    ]);
    expect(
      tabs.map((tab) => [
        tab.label,
        tab.closed,
        tab.candidates.map((c) => c.id),
      ]),
    ).toEqual([
      ["NEW", false, []],
      ["MET", false, []],
      ["Bid given", false, ["a"]],
      ["Joined", false, ["b"]],
      ["Closed", true, ["c"]],
    ]);
  });
});

describe("a row's tags", () => {
  const tags = ["t1", "t2", "t3"].map((id, index) => ({
    id,
    chapter_id: "c",
    label: `Tag ${index + 1}`,
    created_at: "",
  }));

  it("names them in the chapter's order and skips an unknown id", () => {
    expect(
      rushAppliedTags(["t3", "gone", "t1"], tags).map((t) => t.label),
    ).toEqual(["Tag 1", "Tag 3"]);
  });
});
