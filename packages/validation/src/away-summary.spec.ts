import { describe, expect, it } from "vitest";
import { AWAY_CARD_WORDS, awaySummaryKind } from "./away-summary";

describe("the summary of a member's time away", () => {
  it("reads a kind this build does not know as a topic", () => {
    expect(awaySummaryKind("for_you")).toBe("for_you");
    expect(awaySummaryKind("celebration")).toBe("topic");
  });

  it("says where a line came from, with or without a name", () => {
    expect(AWAY_CARD_WORDS.from("social", "Jordan Park")).toBe(
      "social · Jordan Park",
    );
    expect(AWAY_CARD_WORDS.from("social", null)).toBe("social");
  });
});
