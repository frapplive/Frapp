import { describe, expect, it } from "vitest";
import { insertDictated } from "./use-field-dictation";

describe("insertDictated", () => {
  it("goes after what is written, a space between, with no cursor yet", () => {
    expect(insertDictated("Who drives?", "Rides at six.", null, 100)).toBe(
      "Who drives? Rides at six.",
    );
    expect(insertDictated("Who drives?  ", " ok ", null, 100)).toBe(
      "Who drives? ok",
    );
    expect(insertDictated("", "Rides at six.", null, 100)).toBe(
      "Rides at six.",
    );
  });

  it("goes in at the cursor, spaced from a word on either side", () => {
    expect(
      insertDictated(
        "Who drives? Bring cones.",
        "Rides at six.",
        { start: 12, end: 12 },
        100,
      ),
    ).toBe("Who drives? Rides at six. Bring cones.");
    expect(
      insertDictated("Who drives?Bring", "six", { start: 11, end: 11 }, 100),
    ).toBe("Who drives? six Bring");
    expect(insertDictated("Rides", "at six", { start: 0, end: 0 }, 100)).toBe(
      "at six Rides",
    );
  });

  it("no space before punctuation that follows the cursor", () => {
    expect(insertDictated("Rides at.", "six", { start: 8, end: 8 }, 100)).toBe(
      "Rides at six.",
    );
  });

  it("replaces a selection", () => {
    expect(
      insertDictated(
        "Rides at six tonight.",
        "seven",
        { start: 9, end: 12 },
        100,
      ),
    ).toBe("Rides at seven tonight.");
  });

  it("cuts the new words, never what was written, to stay within max", () => {
    expect(insertDictated("abc def", "xyz uvw", { start: 4, end: 4 }, 12)).toBe(
      "abc xyz def",
    );
    expect(insertDictated("abcdef", "xyz", null, 6)).toBe("abcdef");
  });

  it("reads a cursor past the end as the end", () => {
    expect(insertDictated("Hi", "there", { start: 40, end: 40 }, 100)).toBe(
      "Hi there",
    );
  });
});
