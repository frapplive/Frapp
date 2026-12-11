import { describe, expect, it } from "vitest";
import {
  compareRolesByRank,
  highestRankedRole,
  isOfficeRole,
  listStillReads,
  nextRoleDisplayOrder,
  roleListKey,
  roleOrderWrites,
  rolesInList,
  sortRolesByRank,
  officeTitle,
  tierPositionsOf,
} from "./role-rank";

const positions = tierPositionsOf([
  { id: "cabinet", position: 1 },
  { id: "chairs", position: 2 },
  { id: "brothers", position: 4 },
]);

const president = {
  id: "pres",
  name: "President",
  display_order: 1,
  tier_id: "cabinet",
  permissions: ["*"],
};
const treasurer = {
  id: "tres",
  name: "Treasurer",
  display_order: 2,
  tier_id: "cabinet",
  permissions: [],
};
const recruitment = {
  id: "rec",
  name: "Recruitment Chair",
  display_order: 25,
  tier_id: "chairs",
};
const everyone = {
  id: "every",
  name: "Everyone",
  display_order: 5,
  tier_id: "brothers",
};
const firstFloor = {
  id: "floor",
  name: "First Floor",
  display_order: 0,
  tier_id: null,
};

describe("role rank", () => {
  it("puts a tiered role above an untiered one whatever their display_order", () => {
    // The staging bug: "First Floor" at 0 named Gabe's title over his office.
    expect(highestRankedRole([firstFloor, everyone], positions)).toBe(everyone);
    expect(highestRankedRole([firstFloor, recruitment], positions)).toBe(
      recruitment,
    );
  });

  it("orders by tier position, then the role's order in its tier", () => {
    expect(
      sortRolesByRank(
        [firstFloor, everyone, recruitment, treasurer, president],
        positions,
      ).map((role) => role.id),
    ).toEqual(["pres", "tres", "rec", "every", "floor"]);
  });

  it("ranks the wildcard role above every tier, wherever it sits", () => {
    const loosePresident = { ...president, tier_id: null };
    expect(highestRankedRole([treasurer, loosePresident], positions)).toBe(
      loosePresident,
    );
  });

  it("treats a tier the chapter no longer has as outside the tiers", () => {
    const stale = { ...treasurer, tier_id: "gone" };
    expect(highestRankedRole([stale, everyone], positions)).toBe(everyone);
  });

  it("breaks ties by name, then id, independent of input order", () => {
    const a = { id: "a", name: "Same", display_order: 3, tier_id: null };
    const b = { id: "b", name: "Same", display_order: 3, tier_id: null };
    expect(compareRolesByRank(a, b, positions)).toBeLessThan(0);
    expect(highestRankedRole([b, a], positions)).toBe(a);
  });

  it("ranks a system role above an imported one outside the tiers", () => {
    const alumni = {
      id: "alum",
      name: "Alumni",
      display_order: 7,
      tier_id: null,
      is_system: true,
    };
    const floor = {
      id: "fl",
      name: "First Floor",
      display_order: 0,
      tier_id: null,
    };
    expect(highestRankedRole([floor, alumni], positions)).toBe(alumni);
    // Inside a tier, a system role ranks only by its order.
    const tieredAlumni = { ...alumni, tier_id: "cabinet", display_order: 9 };
    const tieredFloor = { ...floor, tier_id: "cabinet" };
    expect(highestRankedRole([tieredAlumni, tieredFloor], positions)).toBe(
      tieredFloor,
    );
  });

  it("returns null for no roles", () => {
    expect(highestRankedRole([], positions)).toBeNull();
  });
});

describe("the Everyone floor (#5802)", () => {
  const floor = {
    id: "floor-everyone",
    name: "Everyone",
    display_order: 9,
    tier_id: null,
    is_system: true,
    system_key: "EVERYONE",
  };
  const guest = {
    id: "guest",
    name: "Rush Guest",
    display_order: 3,
    tier_id: null,
    is_system: false,
  };

  it("ranks below every other role, a custom role outside the tiers included", () => {
    expect(highestRankedRole([floor, guest], positions)?.id).toBe("guest");
    expect(
      sortRolesByRank([floor, firstFloor, guest], positions).at(-1)?.id,
    ).toBe("floor-everyone");
    expect(highestRankedRole([floor], positions)?.id).toBe("floor-everyone");
  });

  it("is nobody's title, even placed in a tier", () => {
    const tieredFloor = { ...floor, tier_id: "brothers" };
    expect(isOfficeRole(tieredFloor, positions)).toBe(false);
    const roles = [tieredFloor, firstFloor, guest];
    expect(officeTitle(roles, ["floor-everyone"], positions)).toBeNull();
    expect(officeTitle(roles, [], positions)).toBeNull();
    expect(officeTitle(roles, ["gone"], positions)).toBeNull();
  });
});

describe("officeTitle: a title names an office only (#7635)", () => {
  const actives = {
    id: "actives",
    name: "Actives",
    display_order: 1,
    tier_id: "brothers",
    is_system: true,
    system_key: "MEMBER",
  };
  const newMember = {
    id: "nm",
    name: "New Member",
    display_order: 2,
    tier_id: "new",
    is_system: true,
    system_key: "NEW_MEMBER",
  };
  const tag = { id: "tag", name: "21+", display_order: 0, tier_id: null };
  const gym = {
    id: "gym",
    name: "Gym",
    display_order: 3,
    tier_id: null,
    self_assignable: true,
  };
  const withNew = tierPositionsOf([
    { id: "cabinet", position: 1 },
    { id: "chairs", position: 2 },
    { id: "brothers", position: 4 },
    { id: "new", position: 5 },
  ]);
  const roles = [
    president,
    treasurer,
    recruitment,
    actives,
    newMember,
    tag,
    gym,
  ];

  it("gives no title for a tag outside the tiers", () => {
    expect(isOfficeRole(tag, withNew)).toBe(false);
    expect(officeTitle(roles, ["actives", "tag"], withNew)).toBeNull();
  });

  it("gives no title for a role members pick themselves, even one in a tier", () => {
    expect(officeTitle(roles, ["actives", "gym"], withNew)).toBeNull();
    const tieredGym = { ...gym, tier_id: "chairs" };
    expect(isOfficeRole(tieredGym, withNew)).toBe(false);
    expect(officeTitle([tieredGym], ["gym"], withNew)).toBeNull();
  });

  it("gives no title for the Actives base role alone", () => {
    expect(officeTitle(roles, ["actives"], withNew)).toBeNull();
  });

  it("names the office over a tag, however the tag is ordered", () => {
    expect(officeTitle(roles, ["tag", "actives", "rec", "gym"], withNew)).toBe(
      "Recruitment Chair",
    );
  });

  it("names the highest office even when a non-office ranks above it", () => {
    // A pickable role left in the top tier by older data outranks the office.
    const tieredGym = { ...gym, tier_id: "cabinet", display_order: 0 };
    expect(officeTitle([tieredGym, recruitment], ["gym", "rec"], withNew)).toBe(
      "Recruitment Chair",
    );
  });

  it("keeps New Member, in its tier, as a title (R8Dir)", () => {
    expect(officeTitle(roles, ["nm", "tag"], withNew)).toBe("New Member");
  });

  it("names the wildcard role wherever it sits", () => {
    const loosePresident = { ...president, tier_id: null };
    expect(
      officeTitle([loosePresident, treasurer], ["pres", "tres"], withNew),
    ).toBe("President");
  });

  it("names nothing but the wildcard role without the tiers", () => {
    expect(officeTitle(roles, ["tres", "nm"], new Map())).toBeNull();
    expect(officeTitle(roles, ["pres", "tres"], new Map())).toBe("President");
  });

  it("treats a tier the chapter no longer has as a tag", () => {
    const stale = { ...treasurer, tier_id: "gone" };
    expect(officeTitle([stale], ["tres"], withNew)).toBeNull();
  });

  it("matches an uppercase role id", () => {
    expect(officeTitle(roles, ["TRES"], withNew)).toBe("Treasurer");
  });
});

describe("roleListKey (#4596)", () => {
  const tiers = new Set(["t1"]);
  it("files a role under its tier, outside, or the pickable list", () => {
    expect(roleListKey({ tier_id: "t1" }, tiers)).toBe("tier:t1");
    expect(roleListKey({ tier_id: "gone" }, tiers)).toBe("outside");
    expect(roleListKey({ tier_id: null }, tiers)).toBe("outside");
    expect(roleListKey({ tier_id: null, self_assignable: true }, tiers)).toBe(
      "pickable",
    );
  });
});

describe("roleOrderWrites (#4596)", () => {
  it("hands the same numbers round while they all differ, writing only what moved", () => {
    const current = [
      { id: "a", display_order: 1 },
      { id: "b", display_order: 4 },
      { id: "c", display_order: 9 },
    ];
    expect(roleOrderWrites(current, ["a", "c", "b"])).toEqual([
      { id: "c", display_order: 4 },
      { id: "b", display_order: 9 },
    ]);
    expect(roleOrderWrites(current, ["a", "b", "c"])).toEqual([]);
  });

  it("numbers a list with a tie afresh from its lowest order", () => {
    const current = [
      { id: "a", display_order: 0 },
      { id: "b", display_order: 0 },
      { id: "c", display_order: 3 },
    ];
    expect(roleOrderWrites(current, ["b", "a", "c"])).toEqual([
      { id: "a", display_order: 1 },
      { id: "c", display_order: 2 },
    ]);
  });
});

describe("rolesInList, nextRoleDisplayOrder, listStillReads (#4596)", () => {
  const tiers = new Set(["t1"]);
  it("lists one list's roles without the Everyone role", () => {
    const roles = [
      { id: "a", tier_id: "t1" },
      { id: "b", tier_id: null },
      { id: "e", tier_id: null, system_key: "EVERYONE" },
    ];
    expect(rolesInList(roles, tiers, "outside").map((r) => r.id)).toEqual([
      "b",
    ]);
  });

  it("puts a new role one past the chapter's highest order", () => {
    expect(nextRoleDisplayOrder([])).toBe(1);
    expect(
      nextRoleDisplayOrder([{ display_order: 0 }, { display_order: 7 }]),
    ).toBe(8);
  });

  it("accepts the list as it reads, ties either way, and refuses a stale one", () => {
    const current = [
      { id: "a", display_order: 1 },
      { id: "b", display_order: 1 },
      { id: "c", display_order: 2 },
    ];
    expect(listStillReads(current, ["a", "b", "c"])).toBe(true);
    expect(listStillReads(current, ["b", "a", "c"])).toBe(true);
    expect(listStillReads(current, ["c", "a", "b"])).toBe(false);
    expect(listStillReads(current, ["a", "b"])).toBe(false);
    expect(listStillReads(current, ["a", "a", "c"])).toBe(false);
  });
});
