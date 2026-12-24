import { describe, expect, it } from "vitest";
import {
  schoolEmailPlaceholder,
  schoolWrongDomainLine,
} from "./school-verification";

describe("schoolWrongDomainLine", () => {
  it("names the endings a school's addresses have", () => {
    expect(
      schoolWrongDomainLine("Northfield", ["northfield.edu"], "a@gmail.com"),
    ).toBe("Use your Northfield email, ending in @northfield.edu.");
  });

  it("says what is wrong with the address where the school has none on record", () => {
    expect(schoolWrongDomainLine("Northfield", [], "a@gmail.com")).toBe(
      "Use your Northfield email. It has to end in .edu.",
    );
    expect(schoolWrongDomainLine("Northfield", [], " A@Rival.EDU ")).toBe(
      "That address isn't one Northfield gives its students.",
    );
  });
});

describe("schoolEmailPlaceholder", () => {
  it("shows a school's ending only when it has one", () => {
    expect(schoolEmailPlaceholder(["northfield.edu"])).toBe(
      "you@northfield.edu",
    );
    expect(schoolEmailPlaceholder(["mwsu.edu", "northfield.edu"])).toBe(
      "you@school.edu",
    );
    expect(schoolEmailPlaceholder([])).toBe("you@school.edu");
  });
});
