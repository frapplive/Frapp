import { describe, expect, it } from "vitest";
import {
  CATEGORY_ACCESS_WORDS,
  categoryFollowersLine,
} from "./category-access";

describe("a category's who can see and post (#7899 row 11)", () => {
  // #7906: the server names the followers the caller can read and counts
  // the rest; the line says both.
  it.each([
    [[], 0, CATEGORY_ACCESS_WORDS.noneFollowing],
    [["rush", "formal"], 0, "#rush, #formal"],
    [["rush"], 1, "#rush and 1 you can't see"],
    [["rush", "formal"], 1, "#rush, #formal, and 1 you can't see"],
    [["rush", "formal"], 3, "#rush, #formal, and 3 you can't see"],
    [[], 1, "1 channel you can't see"],
    [[], 2, "2 channels you can't see"],
  ])("says %j and %i hidden as %s", (names, hidden, line) => {
    expect(
      categoryFollowersLine({
        channels: names.map((name) => ({ id: name, name })),
        hidden_count: hidden,
      }),
    ).toBe(line);
  });

  it("labels the row with every follower, not only the readable ones", () => {
    expect(CATEGORY_ACCESS_WORDS.following).toBe("Channels that follow it");
  });

  it("names the category in its head", () => {
    expect(CATEGORY_ACCESS_WORDS.titleFor("Rush")).toBe(
      "Who can see and post in Rush",
    );
  });
});
