import { describe, expect, it } from "vitest";
import { LOCKED_WORDS, STATUS_WORDS } from "./component-words";
import { hoverWordFailure, hoverWordProblem } from "./hover-words";

describe("a hover word", () => {
  it("passes when it names the thing in four words or fewer", () => {
    for (const word of [
      "Required event",
      "Late",
      "Actives only · 38",
      "Muted",
      "Waiting on approval",
      "Repeats every other week",
    ]) {
      expect(hoverWordProblem(word)).toBeNull();
    }
  });

  it("fails when it explains the rule behind the thing", () => {
    // The words Paul pointed at (2026-12-14), and the ones like them.
    expect(hoverWordProblem("Required: missing it counts as absent")).toMatch(
      /6 words/,
    );
    expect(hoverWordProblem("Late: after check-in")).toMatch(/colon/);
    expect(
      hoverWordProblem("Only Actives can open files in this folder"),
    ).toMatch(/words/);
    expect(hoverWordProblem("Set by officers.")).toMatch(/sentence/);
  });

  it("doesn't count a separator as a word", () => {
    expect(hoverWordProblem("Actives only · 38 · View")).toBeNull();
  });

  it("names the word and the rule when it fails", () => {
    expect(hoverWordFailure("Muted")).toBeNull();
    expect(hoverWordFailure(null)).toBeNull();
    expect(hoverWordFailure("Muted: you won't get pushes here")).toMatch(
      /^Hover word "Muted: you won't get pushes here" .*verbatim/,
    );
  });

  it("holds the shared components' own words to it", () => {
    for (const word of [...Object.values(STATUS_WORDS), LOCKED_WORDS.why]) {
      expect(hoverWordProblem(word)).toBeNull();
    }
  });
});
