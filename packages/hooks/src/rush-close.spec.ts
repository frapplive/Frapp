import { describe, expect, it } from "vitest";
import {
  rushClosedStages,
  rushClosedStrip,
  rushReopenStage,
} from "./rush-close";
import { rushCandidateFixture, rushStageFixture } from "./rush-fixtures";

const STAGES = [
  rushStageFixture("met", "Met", "met", 1),
  rushStageFixture("new", "New", "new", 0),
  rushStageFixture("closed", "Closed", "closed", 5),
  rushStageFixture("s_passed", "Passed", "closed", 6),
  rushStageFixture("s_old", "Old", "closed", 7, { hidden: true }),
];

const strip = (over: Parameters<typeof rushCandidateFixture>[0]) =>
  rushClosedStrip(rushCandidateFixture(over), STAGES);

describe("closing and reopening", () => {
  it("closes into the visible Closed stages, and reopens to the first working one", () => {
    expect(rushClosedStages(STAGES).map((stage) => stage.key)).toEqual([
      "closed",
      "s_passed",
    ]);
    expect(rushReopenStage(STAGES)?.key).toBe("new");
    expect(rushReopenStage([STAGES[2]!])).toBeNull();
  });
});

describe("rushClosedStrip", () => {
  it("says why a prospect was closed, in the Stage row's words", () => {
    expect(
      strip({ stage: "s_passed", closed_reason: "chapter_passed" }),
    ).toEqual({
      status: "excused",
      word: "Passed",
      lead: "Passed · Chapter passed",
    });
  });

  it("says someone said no to a bid in place of the reason", () => {
    expect(
      strip({
        stage: "closed",
        closed_reason: "not_interested",
        bid_state: "declined",
      })?.lead,
    ).toBe("Closed · Said no to a bid");
  });

  it("is nothing for a bid given or a join, which the header line says", () => {
    expect(strip({ stage: "met", bid_state: "extended" })).toBeNull();
    expect(strip({ stage: "closed", bid_state: "accepted" })).toBeNull();
    expect(strip({ stage: "met" })).toBeNull();
  });
});
