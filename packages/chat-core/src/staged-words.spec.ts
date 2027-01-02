import { describe, expect, it } from "vitest";
import { draftWithWords } from "./staged-words";

const LINK = "https://example.com/a";

describe("draftWithWords", () => {
  it("goes after what is written, a space between", () => {
    expect(draftWithWords("", LINK)).toBe(LINK);
    expect(draftWithWords("see", LINK)).toBe(`see ${LINK}`);
    expect(draftWithWords("see\n", LINK)).toBe(`see\n${LINK}`);
  });
});
