import { describe, expect, it } from "vitest";

import { rushBidVoteQuorum } from "./rush-bid-vote";

/**
 * The same electorates and percentages as `COUNTS` in
 * `scripts/pglite/tiers/rush-bid-votes.mjs`, which holds the database's own
 * sum to the same answers.
 */
describe("rushBidVoteQuorum", () => {
  it.each([
    ["half of 47", 47, 50, 24],
    ["half of 51", 51, 50, 26],
    ["half of 3", 3, 50, 2],
    ["one voter at half", 1, 50, 1],
    ["one voter at 1%", 1, 1, 1],
    ["1% of 47", 47, 1, 1],
    ["everyone", 47, 100, 47],
  ])("%s", (_case, eligible, percent, quorum) => {
    expect(rushBidVoteQuorum(eligible, percent)).toBe(quorum);
  });

  it("is never fewer than one, with nobody to vote", () => {
    expect(rushBidVoteQuorum(0, 50)).toBe(1);
  });

  it("rounds a percentage up exactly, for every size and percentage", () => {
    for (let eligible = 1; eligible <= 300; eligible += 1) {
      for (let percent = 1; percent <= 100; percent += 1) {
        const quorum = rushBidVoteQuorum(eligible, percent);
        expect(quorum * 100).toBeGreaterThanOrEqual(eligible * percent);
        expect((quorum - 1) * 100).toBeLessThan(eligible * percent);
      }
    }
  });
});
