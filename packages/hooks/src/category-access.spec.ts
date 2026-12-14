import { describe, expect, it } from "vitest";
import {
  CATEGORY_ACCESS_WORDS,
  categoryFollowers,
  categoryFollowersLine,
} from "./category-access";

const category = {
  id: "k1",
  who_can_see: ["tier:t1"],
  who_can_post: null,
};

describe("a category's who can see and post (#7899 row 11)", () => {
  it("names the channels that match it, which a change also moves", () => {
    expect(
      categoryFollowers(
        [
          {
            id: "1",
            name: "rush",
            type: "ROLE_GATED",
            category_id: "k1",
            who_can_see: ["tier:t1"],
            who_can_post: null,
          },
          {
            id: "2",
            name: "budget",
            type: "ROLE_GATED",
            category_id: "k1",
            who_can_see: ["role:r1"],
            who_can_post: null,
          },
          {
            id: "3",
            name: "bids",
            type: "PRIVATE",
            category_id: "k1",
            who_can_see: null,
            who_can_post: null,
          },
          {
            id: "4",
            name: "alumni",
            type: "ROLE_GATED",
            category_id: "k2",
            who_can_see: ["tier:t1"],
            who_can_post: null,
          },
          {
            id: "5",
            name: "formal",
            type: "ROLE_GATED",
            category_id: "k1",
            who_can_see: ["tier:t1"],
            who_can_post: null,
          },
        ],
        category,
      ),
    ).toEqual(["formal", "rush"]);
  });

  it("says the channels as a list, or none", () => {
    expect(categoryFollowersLine(["formal", "rush"])).toBe("#formal, #rush");
    expect(categoryFollowersLine([])).toBe(CATEGORY_ACCESS_WORDS.noneFollowing);
  });

  it("names the category in its head", () => {
    expect(CATEGORY_ACCESS_WORDS.titleFor("Rush")).toBe(
      "Who can see and post in Rush",
    );
  });
});
