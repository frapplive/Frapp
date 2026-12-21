import { describe, expect, it } from "vitest";
import { insertDictated, type FieldSelection } from "./use-field-dictation";

const at = (n: number, end = n): FieldSelection => ({ start: n, end });
const put = (
  before: string,
  added: string,
  where: FieldSelection | null,
  max = 100,
) => insertDictated(before, added, where, max).text;

describe("insertDictated", () => {
  it("goes after what is written, a space between, with no cursor yet", () => {
    expect(put("Who drives?", "Rides at six.", null)).toBe(
      "Who drives? Rides at six.",
    );
    expect(put("Who drives?  ", " ok ", null)).toBe("Who drives? ok");
    expect(put("", "Rides at six.", null)).toBe("Rides at six.");
  });

  it("goes in at the cursor, spaced from a word on either side", () => {
    expect(put("Who drives? Bring cones.", "Rides at six.", at(12))).toBe(
      "Who drives? Rides at six. Bring cones.",
    );
    expect(put("Who drives?Bring", "Six", at(11))).toBe(
      "Who drives? Six Bring",
    );
    expect(put("Rides", "At six", at(0))).toBe("At six Rides");
  });

  it("no space before punctuation that follows the cursor", () => {
    expect(put("Rides at.", "six", at(8))).toBe("Rides at six.");
  });

  it("drops the cleanup's full stop before more of the same sentence", () => {
    expect(put("I'll bring to the party", "the cones.", at(11))).toBe(
      "I'll bring the cones to the party",
    );
    expect(put("Done. Next.", "Rides at six.", at(6))).toBe(
      "Done. Rides at six. Next.",
    );
  });

  it("replaces a selection", () => {
    expect(put("Rides at six tonight.", "seven", at(9, 12))).toBe(
      "Rides at seven tonight.",
    );
  });

  it("leaves the caret after the new words, so the next try goes on from there", () => {
    const first = insertDictated(
      "Who drives? Bring cones.",
      "Rides at six.",
      at(12),
      100,
    );
    expect(first.caret).toBe("Who drives? Rides at six.".length);
    const second = insertDictated(
      first.text,
      "Bring the trailer.",
      at(first.caret),
      100,
    );
    expect(second.text).toBe(
      "Who drives? Rides at six. Bring the trailer. Bring cones.",
    );
  });

  it("cuts the new words, never what was written, to stay within max", () => {
    expect(put("abc def", "xyz uvw", at(4), 12)).toBe("abc xyz def");
    expect(put("abcdef", "xyz", null, 6)).toBe("abcdef");
  });

  it("never cuts a character in half", () => {
    expect(put("", "great 🎉", null, 7)).toBe("great");
    expect(put("", "great 🎉", null, 8)).toBe("great 🎉");
  });

  it("reads a cursor past the end as the end", () => {
    expect(put("Hi", "there", at(40))).toBe("Hi there");
  });
});
