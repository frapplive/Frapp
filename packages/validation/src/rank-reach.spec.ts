import { describe, expect, it } from "vitest";
import {
  assignsAtRank,
  assignsRoleOnMemberAtRank,
  holderRank,
  OUTSIDE_TIERS_RANK,
  type RankCaller,
  reachesRank,
  roleRank,
  WILDCARD_RANK,
} from "./rank-reach";

const positions = new Map([
  ["board", 1],
  ["chairs", 2],
  ["brothers", 3],
]);

const caller = (rank: number, assignsOwnLevel = false): RankCaller => ({
  wildcard: false,
  rank,
  assignsOwnLevel,
});
const president: RankCaller = {
  wildcard: true,
  rank: WILDCARD_RANK,
  assignsOwnLevel: false,
};

describe("roleRank and holderRank", () => {
  it("reads the tier's position, outside the tiers below all, `*` above all", () => {
    expect(roleRank({ tier_id: "chairs", permissions: [] }, positions)).toBe(2);
    expect(roleRank({ tier_id: null, permissions: null }, positions)).toBe(
      OUTSIDE_TIERS_RANK,
    );
    expect(roleRank({ tier_id: "gone", permissions: [] }, positions)).toBe(
      OUTSIDE_TIERS_RANK,
    );
    expect(
      roleRank({ tier_id: "brothers", permissions: ["*"] }, positions),
    ).toBe(WILDCARD_RANK);
  });

  it("takes a holder's highest role, or outside when they hold none", () => {
    expect(
      holderRank(
        [
          { tier_id: "brothers", permissions: [] },
          { tier_id: "chairs", permissions: [] },
        ],
        positions,
      ),
    ).toBe(2);
    expect(holderRank([], positions)).toBe(OUTSIDE_TIERS_RANK);
  });
});

describe("reachesRank", () => {
  it("reaches only what ranks strictly below the caller", () => {
    expect(reachesRank(caller(2), 3)).toBe(true);
    expect(reachesRank(caller(2), 2)).toBe(false);
    expect(reachesRank(caller(2), 1)).toBe(false);
    expect(reachesRank(caller(2), OUTSIDE_TIERS_RANK)).toBe(true);
  });

  it("lets `*` reach everything and outside the tiers reach nothing", () => {
    expect(reachesRank(president, WILDCARD_RANK)).toBe(true);
    expect(reachesRank(caller(OUTSIDE_TIERS_RANK), OUTSIDE_TIERS_RANK)).toBe(
      false,
    );
  });
});

describe("assignsAtRank", () => {
  it("adds the caller's own rank only with roles:assign_own_level", () => {
    expect(assignsAtRank(caller(2), 2)).toBe(false);
    expect(assignsAtRank(caller(2, true), 2)).toBe(true);
    expect(assignsAtRank(caller(2, true), 1)).toBe(false);
  });

  it("gives a caller outside the tiers nothing, even with the permission", () => {
    expect(
      assignsAtRank(caller(OUTSIDE_TIERS_RANK, true), OUTSIDE_TIERS_RANK),
    ).toBe(false);
  });
});

describe("assignsRoleOnMemberAtRank", () => {
  it("on a peer or a member below, reaches the caller's own rank with the permission", () => {
    expect(assignsRoleOnMemberAtRank(caller(2, true), 2, 2)).toBe(true);
    expect(assignsRoleOnMemberAtRank(caller(2, true), 2, 3)).toBe(true);
    expect(assignsRoleOnMemberAtRank(caller(2), 2, 3)).toBe(false);
  });

  it("on a member ranked above, reaches only roles strictly below the caller", () => {
    expect(assignsRoleOnMemberAtRank(caller(2, true), 3, 1)).toBe(true);
    expect(assignsRoleOnMemberAtRank(caller(2, true), 2, 1)).toBe(false);
  });

  it("gives a caller outside the tiers no member, and `*` every one", () => {
    expect(
      assignsRoleOnMemberAtRank(
        caller(OUTSIDE_TIERS_RANK),
        OUTSIDE_TIERS_RANK,
        OUTSIDE_TIERS_RANK,
      ),
    ).toBe(false);
    expect(assignsRoleOnMemberAtRank(president, 1, WILDCARD_RANK)).toBe(true);
  });
});
