import { describe, expect, it } from "vitest";
import { rushClosedStages } from "./rush-close";
import { rushStageFixture } from "./rush-fixtures";

const STAGES = [
  rushStageFixture("met", "Met", "met", 1),
  rushStageFixture("new", "New", "new", 0),
  rushStageFixture("closed", "Closed", "closed", 5),
  rushStageFixture("s_passed", "Passed", "closed", 6),
  rushStageFixture("s_old", "Old", "closed", 7, { hidden: true }),
];

describe("rushClosedStages", () => {
  it("is the visible Closed stages, in board order", () => {
    expect(rushClosedStages(STAGES).map((stage) => stage.key)).toEqual([
      "closed",
      "s_passed",
    ]);
  });
});
