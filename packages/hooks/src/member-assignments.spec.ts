import { describe, expect, it } from "vitest";
import { needsBaseRole } from "@repo/validation";
import {
  CHIP_PREVIEW_COUNT,
  cutChips,
  matchesRoleFilter,
  NO_BASE_ROLE_FILTER,
} from "./member-assignments";
import { callerReach, type TierRow, type TieredRole } from "./role-tiers";

function role(
  id: string,
  name: string,
  tier_id: string | null,
  extra: Partial<TieredRole> = {},
): TieredRole {
  return {
    id,
    name,
    color: null,
    permissions: [],
    is_system: false,
    system_key: null,
    display_order: 1,
    mentionable: true,
    tier_id,
    permission_overrides: {},
    self_assignable: false,
    ...extra,
  };
}

const TIERS: TierRow[] = [
  {
    id: "t-exec",
    name: "Exec board",
    position: 1,
    permissions: [],
    mentionable: true,
  },
  {
    id: "t-chairs",
    name: "Chairs",
    position: 2,
    permissions: [],
    mentionable: true,
  },
];

const ROLES: TieredRole[] = [
  role("r-pres", "President", "t-exec", {
    permissions: ["*"],
    display_order: 0,
  }),
  role("r-vp", "Vice President", "t-exec"),
  role("r-rush", "Rush Chair", "t-chairs"),
  role("r-everyone", "Everyone", "t-chairs", {
    system_key: "EVERYONE",
    is_system: true,
  }),
  role("r-past", "Past Cor Sec", null),
];

describe("base roles", () => {
  const withBase = [
    ...ROLES,
    role("r-alumni", "Grads", null, { system_key: "ALUMNI", is_system: true }),
    role("r-actives", "Actives", "t-chairs", {
      system_key: "MEMBER",
      is_system: true,
    }),
    role("r-new", "New Member", "t-chairs", {
      system_key: "NEW_MEMBER",
      is_system: true,
    }),
  ];

  it("says when a member holds no base role", () => {
    expect(needsBaseRole(withBase, ["r-rush", "r-everyone"])).toBe(true);
    expect(needsBaseRole(withBase, ["r-actives", "r-everyone"])).toBe(false);
    // Compared lower-cased, as the guard and the join notice compare ids.
    expect(needsBaseRole(withBase, ["R-ACTIVES"])).toBe(false);
    // A chapter with no base roles never asks for one.
    expect(needsBaseRole(ROLES, [])).toBe(false);
  });

  it("filters by a role, by no base role, or by none", () => {
    const rush = ["r-rush", "r-everyone"];
    const active = ["r-actives", "r-everyone"];
    expect(matchesRoleFilter(withBase, rush, null)).toBe(true);
    expect(matchesRoleFilter(withBase, rush, "r-rush")).toBe(true);
    expect(matchesRoleFilter(withBase, active, "r-rush")).toBe(false);
    expect(matchesRoleFilter(withBase, rush, NO_BASE_ROLE_FILTER)).toBe(true);
    expect(matchesRoleFilter(withBase, active, NO_BASE_ROLE_FILTER)).toBe(
      false,
    );
  });
});

describe("cutChips", () => {
  const eight = [
    "P",
    "VP",
    "Treasurer",
    "Rush",
    "Social",
    "Floor 2",
    "Tree",
    "Math",
  ];

  it("shows the first three of eight, then +5 more", () => {
    const cut = cutChips(eight, false);
    expect(CHIP_PREVIEW_COUNT).toBe(3);
    expect(cut.shown).toEqual(["P", "VP", "Treasurer"]);
    expect(cut.hidden).toBe(5);
    expect(cut.toggle).toEqual({ label: "+5 more", expands: true });
  });

  it("opens to all of them in order, with Show less", () => {
    const cut = cutChips(eight, true);
    expect(cut.shown).toEqual(eight);
    expect(cut.hidden).toBe(0);
    expect(cut.toggle).toEqual({ label: "Show less", expands: false });
  });

  it("never folds away a single chip, and needs no toggle for a short row", () => {
    for (const n of [0, 1, 3, 4]) {
      const chips = eight.slice(0, n);
      for (const expanded of [false, true]) {
        expect(cutChips(chips, expanded)).toEqual({
          shown: chips,
          hidden: 0,
          toggle: null,
        });
      }
    }
    expect(cutChips(eight.slice(0, 5), false).toggle?.label).toBe("+2 more");
  });
});

describe("callerReach: unknown until both reads land (#5730)", () => {
  it("is unknown before the permissions read, so no row reads as refused", () => {
    expect(callerReach(["r-vp"], null, ROLES, TIERS).known).toBe(false);
    expect(callerReach(null, ["roles:manage"], ROLES, TIERS).known).toBe(false);
    // Even for the President: `*` comes from the permissions read.
    expect(callerReach(["r-pres"], null, ROLES, TIERS).wildcard).toBe(false);
  });

  it("is known once both land, holding what was read", () => {
    const reach = callerReach(["r-vp"], ["roles:manage"], ROLES, TIERS);
    expect(reach.known).toBe(true);
    expect(reach.held.has("roles:manage")).toBe(true);
    expect(callerReach(null, ["*"], ROLES, TIERS).known).toBe(true);
  });
});
