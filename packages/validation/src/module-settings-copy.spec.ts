import { describe, expect, it } from "vitest";
import {
  readBoundedNumber,
  rushContactsSkippedLine,
} from "./module-settings-copy";

describe("module page words (#6030)", () => {
  it("reads a bounded whole number, or says why it isn't one", () => {
    expect(readBoundedNumber(" 12 ", 1, 100)).toEqual({ value: 12 });
    expect(readBoundedNumber("", 1, 100)).toEqual({ error: "Enter a number." });
    expect(readBoundedNumber("0", 1, 100)).toEqual({
      error: "Use a whole number from 1.",
    });
    expect(readBoundedNumber("1.5", 1, 100)).toEqual({
      error: "Use a whole number from 1.",
    });
    expect(readBoundedNumber("5000", 1, 1000)).toEqual({
      error: "Use 1,000 or less.",
    });
  });

  it("names who holding the contacts role isn't told", () => {
    expect(rushContactsSkippedLine(["Ana"])).toBe(
      "Ana can't open recruitment, so isn't told.",
    );
    expect(rushContactsSkippedLine(["Ana", "Ben", "Cal"])).toBe(
      "Ana, Ben and Cal can't open recruitment, so aren't told.",
    );
  });
});
