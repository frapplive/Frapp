import { describe, expect, it } from "vitest";
import { midSentence } from "./mid-sentence";

describe("midSentence", () => {
  it("lowers the first letter and leaves every other one", () => {
    expect(midSentence("Most points")).toBe("most points");
    expect(midSentence("Every Monday")).toBe("every Monday");
    expect(midSentence("Works until December 30")).toBe(
      "works until December 30",
    );
    expect(midSentence("")).toBe("");
  });
});
