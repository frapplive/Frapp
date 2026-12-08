import { describe, expect, it } from "vitest";
import {
  MINUTES_NOT_YET_COPY,
  bulletJoinUp,
  bulletLinesOf,
  bulletSplit,
  bulletTextOf,
} from "./minutes-not-yet";

describe("the bullet box's lines", () => {
  it("reads a section a bullet a line, markers off, always one line to type in", () => {
    expect(bulletLinesOf("- Formal moves\n• Crews of three\n\n2. Chairs")).toEqual([
      "Formal moves",
      "Crews of three",
      "Chairs",
    ]);
    expect(bulletLinesOf("")).toEqual([""]);
  });

  it("stores the lines back, blank ones gone", () => {
    expect(bulletTextOf(["Formal moves ", "", " Chairs"])).toBe("Formal moves\nChairs");
  });

  it("splits a line at the caret on Enter", () => {
    expect(bulletSplit(["Formal moves Chairs"], 0, 12)).toEqual({
      lines: ["Formal moves", " Chairs"],
      focus: 1,
      caret: 0,
    });
  });

  it("joins a line to the one above on Backspace at its start, not the first", () => {
    expect(bulletJoinUp(["Formal", " moves"], 1)).toEqual({
      lines: ["Formal moves"],
      focus: 0,
      caret: 6,
    });
    expect(bulletJoinUp(["Formal"], 0)).toBeNull();
  });
});

describe("MINUTES_NOT_YET_COPY.noteTakersLine", () => {
  it("names who else takes notes", () => {
    expect(MINUTES_NOT_YET_COPY.noteTakersLine([])).toBe("Only you");
    expect(MINUTES_NOT_YET_COPY.noteTakersLine(["Tess Vaughn"])).toBe("You and Tess Vaughn");
    expect(MINUTES_NOT_YET_COPY.noteTakersLine(["A", "B"])).toBe("You and 2 others");
  });
});
